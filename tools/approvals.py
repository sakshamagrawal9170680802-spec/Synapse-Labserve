from decimal import Decimal
import asyncpg

from database import get_db_pool


async def accept_approval(order_id: int, chief_id: int) -> dict:
    """
    Approves a pending purchase order after verifying the Chief identity.
    Updates the budget, inventory, and purchase order automatically.
    """

    if isinstance(order_id, bool) or not isinstance(order_id, int) or order_id <= 0:
        return {
            "status": "INVALID_INPUT",
            "message": "A valid order ID is required.",
        }

    if isinstance(chief_id, bool) or not isinstance(chief_id, int) or chief_id != 1:
        return {
            "status": "INVALID_CHIEF",
            "message": "Invalid Chief identity.",
        }

    pool = await get_db_pool()

    async with pool.acquire() as conn:
        async with conn.transaction():

            # 1. Lock the purchase order.
            order = await conn.fetchrow(
                """
                SELECT order_id, item_id, quantity, total_cost, status, thread_id
                FROM purchase_orders
                WHERE order_id = $1
                FOR UPDATE
                """,
                order_id,
            )

            if order is None:
                return {
                    "status": "ORDER_NOT_FOUND",
                    "message": "Purchase order does not exist.",
                }

            if order["status"] != "AWAITING_CHIEF_APPROVAL":
                return {
                    "status": "INVALID_ORDER_STATUS",
                    "message": "This order is not awaiting Chief approval.",
                    "current_status": order["status"],
                }

            # 2. Lock the inventory item.
            item = await conn.fetchrow(
                """
                SELECT item_id, quantity_available
                FROM inventory
                WHERE item_id = $1
                FOR UPDATE
                """,
                order["item_id"],
            )

            if item is None:
                return {
                    "status": "ITEM_NOT_FOUND",
                    "message": "The inventory item no longer exists.",
                }

            # 3. Lock the centralized budget.
            budget = await conn.fetchrow(
                """
                SELECT budget_id, total_allocated, spent
                FROM budgets
                WHERE budget_id = 1
                FOR UPDATE
                """
            )

            if budget is None:
                return {
                    "status": "BUDGET_NOT_CONFIGURED",
                    "message": "Centralized budget is not configured.",
                }

            total_cost = Decimal(order["total_cost"])
            remaining_budget = (
                Decimal(budget["total_allocated"])
                - Decimal(budget["spent"])
            )

            # 4. Recheck the budget at approval time.
            if total_cost > remaining_budget:
                return {
                    "status": "INSUFFICIENT_BUDGET",
                    "message": "The remaining budget is insufficient to approve this order.",
                    "required_amount": str(total_cost),
                    "remaining_budget": str(remaining_budget),
                }

            # 5. Update the centralized budget.
            await conn.execute(
                """
                UPDATE budgets
                SET spent = spent + $1,
                    updated_at = NOW()
                WHERE budget_id = 1
                """,
                total_cost,
            )

            # 6. Update the inventory quantity.
            await conn.execute(
                """
                UPDATE inventory
                SET quantity_available = quantity_available + $1
                WHERE item_id = $2
                """,
                order["quantity"],
                order["item_id"],
            )

            # 7. Mark the purchase order as approved.
            await conn.execute(
                """
                UPDATE purchase_orders
                SET status = 'APPROVED',
                    approved_by = $1,
                    approved_at = NOW()
                WHERE order_id = $2
                """,
                chief_id,
                order_id,
            )

    return {
        "status": "APPROVED",
        "order_id": order_id,
        "approved_by": chief_id,
        "item_id": order["item_id"],
        "quantity": order["quantity"],
        "total_cost": str(total_cost),
        "message": "Purchase order approved successfully.",
        "thread_id": order["thread_id"]
    }


async def reject_approval(order_id: int,chief_id: int,rejection_reason: str,) -> dict:
    """
    Rejects a pending purchase order.
    Does not modify the inventory or budget.
    """

    if isinstance(order_id, bool) or not isinstance(order_id, int) or order_id <= 0:
        return {
            "status": "INVALID_INPUT",
            "message": "A valid order ID is required.",
        }

    if isinstance(chief_id, bool) or not isinstance(chief_id, int) or chief_id != 1:
        return {
            "status": "INVALID_CHIEF",
            "message": "Invalid Chief identity.",
        }

    if not isinstance(rejection_reason, str) or not rejection_reason.strip():
        return {
            "status": "INVALID_INPUT",
            "message": "A rejection reason is required.",
        }

    rejection_reason = rejection_reason.strip()

    pool = await get_db_pool()

    async with pool.acquire() as conn:
        async with conn.transaction():

            # 1. Lock the purchase order.
            order = await conn.fetchrow(
                """
                SELECT order_id, status, thread_id
                FROM purchase_orders
                WHERE order_id = $1
                FOR UPDATE
                """,
                order_id,
            )

            if order is None:
                return {
                    "status": "ORDER_NOT_FOUND",
                    "message": "Purchase order does not exist.",
                }

            if order["status"] != "AWAITING_CHIEF_APPROVAL":
                return {
                    "status": "INVALID_ORDER_STATUS",
                    "message": "This order is not awaiting Chief approval.",
                    "current_status": order["status"],
                }

            # 2. Mark the order as rejected.
            await conn.execute(
                """
                UPDATE purchase_orders
                SET status = 'REJECTED',
                    rejected_at = NOW(),
                    rejection_reason = $1
                WHERE order_id = $2
                """,
                rejection_reason,
                order_id,
            )

    return {
        "status": "REJECTED",
        "order_id": order_id,
        "rejected_by": chief_id,
        "rejection_reason": rejection_reason,
        "message": "Purchase order rejected successfully.",
        "thread_id":order["thread_id"]
    }