"""FastAPI application for authenticated LabServe operations."""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import logging
import os
import time
import uuid
from contextvars import ContextVar
from contextlib import asynccontextmanager
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from langchain_core.messages import HumanMessage
from pydantic import BaseModel, Field

import agent as agent_module
from agent import build_labserve_graph, resume_after_chief_decision
from checkpoint import get_checkpointer
from database import close_db_pool, create_tables, get_db_pool, seed_database
from tools.approvals import accept_approval, reject_approval


load_dotenv()

logger = logging.getLogger("labserve.api")
security = HTTPBearer(auto_error=False)
TOKEN_EXPIRY_SECONDS = 8 * 60 * 60

_token_secret = os.getenv("LABSERVE_TOKEN_SECRET", "")
if len(_token_secret.encode("utf-8")) < 32:
    raise RuntimeError(
        "LABSERVE_TOKEN_SECRET must be configured with at least 32 bytes."
    )
_TOKEN_SECRET_BYTES = _token_secret.encode("utf-8")

# The planner proposes an operator_id in tool arguments. Bind operator-scoped
# MCP calls to the authenticated API identity so a prompt cannot impersonate
# another operator. ContextVar keeps concurrent requests isolated.
_authenticated_operator_id: ContextVar[str | None] = ContextVar(
    "labserve_authenticated_operator_id", default=None
)
_original_call_mcp_tool = agent_module.call_mcp_tool
_OPERATOR_SCOPED_TOOLS = {
    "operator_clearance_check",
    "borrow_return",
    "bay_booking",
    "ordering",
}


async def _call_mcp_tool_as_authenticated_operator(
    tool_name: str,
    arguments: dict[str, Any],
) -> dict[str, Any]:
    """Enforce the API caller's identity for operator-scoped MCP tools."""
    if tool_name in _OPERATOR_SCOPED_TOOLS:
        operator_id = _authenticated_operator_id.get()
        if operator_id is None:
            return {
                "status": "ERROR",
                "rule_violated": "MISSING_AUTHENTICATED_OPERATOR",
                "reason": "Operator-scoped tools require an authenticated API request.",
            }
        arguments = {**arguments, "operator_id": operator_id}

    return await _original_call_mcp_tool(tool_name, arguments)


# The compiled graph resolves this module global when executor_node runs.
agent_module.call_mcp_tool = _call_mcp_tool_as_authenticated_operator


def hash_password(password: str) -> str:
    """Return a salted scrypt hash in the format used by the login endpoint."""
    if not isinstance(password, str) or len(password) < 8:
        raise ValueError("Password must contain at least 8 characters.")

    salt = os.urandom(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1
    )
    salt_text = base64.urlsafe_b64encode(salt).decode("ascii")
    digest_text = base64.urlsafe_b64encode(digest).decode("ascii")
    return f"scrypt${salt_text}${digest_text}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password without exposing hash-comparison timing information."""
    if not isinstance(password, str) or not isinstance(stored_hash, str):
        return False

    try:
        algorithm, salt_text, digest_text = stored_hash.split("$", 2)
        if algorithm != "scrypt":
            return False
        salt = base64.urlsafe_b64decode(salt_text)
        expected = base64.urlsafe_b64decode(digest_text)
        actual = hashlib.scrypt(
            password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError, binascii.Error):
        return False


def _b64encode_json(value: dict[str, Any]) -> str:
    raw = json.dumps(value, separators=(",", ":")).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def encode_token(payload: dict[str, Any]) -> str:
    """Create a compact HMAC-SHA256 bearer token."""
    header = _b64encode_json({"alg": "HS256", "typ": "JWT"})
    body = _b64encode_json(payload)
    signed = f"{header}.{body}".encode("ascii")
    signature = hmac.new(_TOKEN_SECRET_BYTES, signed, hashlib.sha256).digest()
    signature_text = base64.urlsafe_b64encode(signature).decode("ascii").rstrip("=")
    return f"{header}.{body}.{signature_text}"


def decode_token(token: str) -> dict[str, Any]:
    """Validate a bearer token's signature, type, subject, and expiration."""
    try:
        if not isinstance(token, str) or len(token) > 4096:
            raise ValueError("Invalid token size.")
        encoded_header, encoded_payload, encoded_signature = token.split(".")
        signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
        supplied_signature = base64.urlsafe_b64decode(
            encoded_signature + "=" * (-len(encoded_signature) % 4)
        )
        expected_signature = hmac.new(
            _TOKEN_SECRET_BYTES, signing_input, hashlib.sha256
        ).digest()
        if not hmac.compare_digest(expected_signature, supplied_signature):
            raise ValueError("Invalid signature.")

        header = json.loads(
            base64.urlsafe_b64decode(
                encoded_header + "=" * (-len(encoded_header) % 4)
            )
        )
        payload = json.loads(
            base64.urlsafe_b64decode(
                encoded_payload + "=" * (-len(encoded_payload) % 4)
            )
        )
        if header != {"alg": "HS256", "typ": "JWT"} or not isinstance(payload, dict):
            raise ValueError("Invalid token structure.")

        expiry = payload.get("exp")
        if isinstance(expiry, bool) or not isinstance(expiry, int) or expiry <= int(time.time()):
            raise ValueError("Expired token.")

        if payload.get("account_type") == "operator":
            operator_id = payload.get("operator_id")
            if not isinstance(operator_id, str) or not operator_id.strip() or payload.get("sub") != operator_id:
                raise ValueError("Invalid operator subject.")
        elif payload.get("account_type") == "chief":
            if payload.get("chief_id") != 1 or payload.get("sub") != "1":
                raise ValueError("Invalid Chief subject.")
        else:
            raise ValueError("Invalid account type.")
        return payload
    except (
        ValueError,
        TypeError,
        AttributeError,
        KeyError,
        binascii.Error,
        UnicodeDecodeError,
        json.JSONDecodeError,
    ) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc


class LoginRequest(BaseModel):
    account_type: Literal["operator", "chief"]
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=256)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=10_000)


class RejectApprovalRequest(BaseModel):
    rejection_reason: str = Field(min_length=1, max_length=1000)


async def initialize_chief_account() -> None:
    """Create the initial Chief account; never replace an existing credential."""
    pool = await get_db_pool()
    async with pool.acquire() as conn:
        exists = await conn.fetchval(
            "SELECT 1 FROM chief_account WHERE chief_id = 1"
        )
        if exists:
            return

        username = os.getenv("LABSERVE_CHIEF_USERNAME", "").strip()
        password = os.getenv("LABSERVE_CHIEF_PASSWORD", "")
        if not username or not password:
            raise RuntimeError(
                "Set LABSERVE_CHIEF_USERNAME and LABSERVE_CHIEF_PASSWORD "
                "to create the initial Chief account."
            )

        await conn.execute(
            """
            INSERT INTO chief_account (chief_id, username, password_hash)
            VALUES (1, $1, $2)
            ON CONFLICT (chief_id) DO NOTHING
            """,
            username,
            hash_password(password),
        )
        logger.info("Initial Chief account is configured.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize database/checkpoint resources and release them on shutdown."""
    app.state.graph = None
    try:
        await get_db_pool()
        await create_tables()
        await seed_database()  # Seeds only the initial central budget, idempotently.
        await initialize_chief_account()

        async with get_checkpointer() as checkpointer:
            app.state.graph = build_labserve_graph(checkpointer=checkpointer)
            logger.info("LabServe API started.")
            yield
    finally:
        app.state.graph = None
        await close_db_pool()
        logger.info("LabServe API stopped.")


app = FastAPI(
    title="LabServe API",
    description="AI-powered Foundry Operations Management System",
    version="1.0.0",
    lifespan=lifespan,
)


async def get_current_account(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
) -> dict[str, Any]:
    """Authenticate bearer token and confirm that its account remains active."""
    if credentials is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    account = decode_token(credentials.credentials)
    pool = await get_db_pool()

    async with pool.acquire() as conn:
        if account["account_type"] == "operator":
            row = await conn.fetchrow(
                "SELECT is_active FROM operators WHERE operator_id = $1",
                account["operator_id"],
            )
            if row is None or not row["is_active"]:
                raise HTTPException(status_code=401, detail="Operator account is inactive or unavailable.")
        else:
            row = await conn.fetchrow(
                "SELECT chief_id FROM chief_account WHERE chief_id = 1"
            )
            if row is None:
                raise HTTPException(status_code=401, detail="Chief account is unavailable.")
    return account


async def require_chief(
    account: dict[str, Any] = Depends(get_current_account),
) -> dict[str, Any]:
    if account.get("account_type") != "chief" or account.get("chief_id") != 1:
        raise HTTPException(status_code=403, detail="Chief access required.")
    return account


@app.get("/")
async def root() -> dict[str, str]:
    return {"application": "LabServe", "message": "LabServe API is running."}


@app.get("/api/v1/health")
async def health_check() -> dict[str, str]:
    pool = await get_db_pool()
    async with pool.acquire() as conn:
        await conn.fetchval("SELECT 1")
    return {"status": "HEALTHY", "application": "LabServe", "database": "CONNECTED"}


@app.post("/api/v1/auth/login")
async def login(request: LoginRequest) -> dict[str, Any]:
    pool = await get_db_pool()
    async with pool.acquire() as conn:
        if request.account_type == "operator":
            username = request.username.strip().upper()
            row = await conn.fetchrow(
                """
                SELECT operator_id, name, password_hash, clearance_level, is_active
                FROM operators WHERE operator_id = $1
                """,
                username,
            )
            if (
                row is None
                or not row["is_active"]
                or not verify_password(request.password, row["password_hash"])
            ):
                raise HTTPException(status_code=401, detail="Invalid operator credentials.")
            account = {
                "sub": row["operator_id"],
                "account_type": "operator",
                "operator_id": row["operator_id"],
            }
            token = encode_token({**account, "exp": int(time.time()) + TOKEN_EXPIRY_SECONDS})
            return {
                "access_token": token,
                "token_type": "bearer",
                "account_type": "operator",
                "operator": {
                    "operator_id": row["operator_id"],
                    "name": row["name"],
                    "clearance_level": row["clearance_level"],
                },
            }

        username = request.username.strip()
        row = await conn.fetchrow(
            """
            SELECT chief_id, username, password_hash
            FROM chief_account WHERE chief_id = 1 AND username = $1
            """,
            username,
        )
        if row is None or not verify_password(request.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid Chief credentials.")
        payload = {
            "sub": "1",
            "account_type": "chief",
            "chief_id": 1,
            "exp": int(time.time()) + TOKEN_EXPIRY_SECONDS,
        }
        return {
            "access_token": encode_token(payload),
            "token_type": "bearer",
            "account_type": "chief",
            "chief": {"chief_id": row["chief_id"], "username": row["username"]},
        }


@app.post("/api/v1/chat")
async def chat(
    request: ChatRequest,
    account: dict[str, Any] = Depends(get_current_account),
) -> dict[str, Any]:
    if account["account_type"] != "operator":
        raise HTTPException(status_code=403, detail="Login as an operator to execute lab operations.")
    message = request.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    thread_id = str(uuid.uuid4())
    planner_request = (
        f"Server-verified authenticated operator ID: {account['operator_id']}\n"
        "Use this operator ID in operator-scoped tool arguments.\n"
        f"User request:\n{message}"
    )
    initial_state = {
        # LabServeState and executor_node require this authenticated identity.
        # Do not accept it from the request body or the planner.
        "operator_id": account["operator_id"],
        "thread_id": thread_id,
        "messages": [HumanMessage(content=message)],
        "request_text": planner_request,
        "rulebook_text": "",
        "plan": None,
        "current_step_index": 0,
        "tool_results": [],
        "replan_count": 0,
        "max_replans": 3,
        "pending_order_id": None,
        "approval_decision": None,
        "rejection_reason": None,
        "final_response": None,
    }
    config = {"configurable": {"thread_id": thread_id}}

    identity_token = _authenticated_operator_id.set(account["operator_id"])
    try:
        result = await app.state.graph.ainvoke(initial_state, config=config)
    except Exception as exc:
        logger.exception("LabServe workflow failed; thread_id=%s", thread_id)
        raise HTTPException(status_code=502, detail="The LabServe workflow could not complete.") from exc
    finally:
        _authenticated_operator_id.reset(identity_token)

    return {
        "thread_id": thread_id,
        "response": result.get("final_response"),
        "pending_order_id": result.get("pending_order_id"),
        "approval_pending": result.get("pending_order_id") is not None,
    }


@app.get("/api/v1/chief/approvals")
async def get_pending_approvals(
    chief: dict[str, Any] = Depends(require_chief),
) -> dict[str, Any]:
    del chief  # The dependency enforces Chief access.
    pool = await get_db_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT po.order_id, po.item_id, i.name AS item_name,
                   po.operator_id, o.name AS operator_name, po.quantity,
                   po.total_cost, po.status, po.created_at
            FROM purchase_orders AS po
            JOIN inventory AS i ON i.item_id = po.item_id
            JOIN operators AS o ON o.operator_id = po.operator_id
            WHERE po.status = 'AWAITING_CHIEF_APPROVAL'
            ORDER BY po.created_at ASC, po.order_id ASC
            """
        )
    return {
        "approvals": [
            {
                "order_id": row["order_id"],
                "item_id": row["item_id"],
                "item_name": row["item_name"],
                "operator_id": row["operator_id"],
                "operator_name": row["operator_name"],
                "quantity": row["quantity"],
                "total_cost": str(row["total_cost"]),
                "status": row["status"],
                "created_at": row["created_at"].isoformat(),
            }
            for row in rows
        ]
    }


async def _resume_committed_decision(decision_result: dict[str, Any]) -> dict[str, Any]:
    """Resume only the graph thread and operator associated with this order."""
    thread_id = decision_result.get("thread_id")
    order_id = decision_result.get("order_id")
    if not isinstance(thread_id, str) or not thread_id.strip():
        logger.error("Approval result has no thread ID; order_id=%s", order_id)
        return {"status": "WORKFLOW_NOT_RESUMED", "message": "Order has no workflow thread."}

    pool = await get_db_pool()
    async with pool.acquire() as conn:
        operator_id = await conn.fetchval(
            "SELECT operator_id FROM purchase_orders WHERE order_id = $1 AND thread_id = $2",
            order_id,
            thread_id,
        )
    if not operator_id:
        return {"status": "WORKFLOW_NOT_RESUMED", "message": "Order workflow identity was not found."}

    identity_token = _authenticated_operator_id.set(operator_id)
    try:
        return await resume_after_chief_decision(
            app.state.graph, thread_id, decision_result
        )
    except Exception:
        logger.exception("Decision committed but workflow resume failed; order_id=%s", order_id)
        return {
            "status": "WORKFLOW_RESUME_ERROR",
            "message": "The decision was committed, but its workflow could not resume.",
        }
    finally:
        _authenticated_operator_id.reset(identity_token)


@app.post("/api/v1/chief/approvals/{order_id}/approve")
async def approve_purchase_order(
    order_id: int,
    chief: dict[str, Any] = Depends(require_chief),
) -> dict[str, Any]:
    decision = await accept_approval(order_id=order_id, chief_id=chief["chief_id"])
    if decision.get("status") != "APPROVED":
        raise HTTPException(status_code=409, detail=decision)
    workflow = await _resume_committed_decision(decision)
    if workflow.get("status") != "WORKFLOW_RESUMED":
        return {
            "status": "APPROVED_RESUME_FAILED",
            "decision": decision,
            "workflow": workflow,
        }
    return {"status": "APPROVED", "decision": decision, "workflow": workflow}


@app.post("/api/v1/chief/approvals/{order_id}/reject")
async def reject_purchase_order(
    order_id: int,
    request: RejectApprovalRequest,
    chief: dict[str, Any] = Depends(require_chief),
) -> dict[str, Any]:
    reason = request.rejection_reason.strip()
    if not reason:
        raise HTTPException(status_code=422, detail="Rejection reason cannot be blank.")
    decision = await reject_approval(
        order_id=order_id,
        chief_id=chief["chief_id"],
        rejection_reason=reason,
    )
    if decision.get("status") != "REJECTED":
        raise HTTPException(status_code=409, detail=decision)
    workflow = await _resume_committed_decision(decision)
    if workflow.get("status") != "WORKFLOW_RESUMED":
        return {
            "status": "REJECTED_RESUME_FAILED",
            "decision": decision,
            "workflow": workflow,
        }
    return {"status": "REJECTED", "decision": decision, "workflow": workflow}
