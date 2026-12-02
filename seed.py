"""Idempotently seed LabServe's local/demo operators, inventory, and bays.

Run with ``python seed.py`` after configuring the database and seed credentials
in the environment (or in the project .env file). Existing operational data is
never truncated or overwritten.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import os
from datetime import datetime, timezone

from dotenv import load_dotenv

from database import close_db_pool, create_tables, get_db_pool, seed_database


def _hash_password(password: str, variable_name: str) -> str:
    """Hash a seed password using the same scrypt format as main.py."""
    if len(password) < 8:
        raise ValueError(f"{variable_name} must contain at least 8 characters.")

    salt = os.urandom(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1
    )
    salt_text = base64.urlsafe_b64encode(salt).decode("ascii")
    digest_text = base64.urlsafe_b64encode(digest).decode("ascii")
    return f"scrypt${salt_text}${digest_text}"


def _required_seed_password(variable_name: str) -> str:
    value = os.getenv(variable_name)
    if value is None:
        raise RuntimeError(f"Set {variable_name} before running seed.py.")
    return value


async def seed_demo_data() -> None:
    """Create deterministic demo records without destructive resets."""
    load_dotenv()

    # Read and validate credentials before opening the database or writing data.
    operator_passwords = {
        operator_id: _hash_password(
            _required_seed_password(env_name), env_name
        )
        for operator_id, env_name in (
            ("OP-101", "LABSERVE_OP_101_PASSWORD"),
            ("OP-202", "LABSERVE_OP_202_PASSWORD"),
            ("OP-900", "LABSERVE_OP_900_PASSWORD"),
        )
    }
    chief_username = os.getenv("LABSERVE_CHIEF_USERNAME", "").strip()
    chief_password = _required_seed_password("LABSERVE_CHIEF_PASSWORD")
    if not chief_username:
        raise RuntimeError("LABSERVE_CHIEF_USERNAME must not be empty.")
    chief_password_hash = _hash_password(
        chief_password, "LABSERVE_CHIEF_PASSWORD"
    )

    try:
        await create_tables()
        # This project-level initializer inserts only the initial central budget
        # and deliberately leaves existing allocated/spent amounts unchanged.
        await seed_database()
        pool = await get_db_pool()

        async with pool.acquire() as conn:
            async with conn.transaction():
                operators = [
                    ("OP-101", operator_passwords["OP-101"], "Rohan Verma", 1, True),
                    ("OP-202", operator_passwords["OP-202"], "Meera Nair", 3, True),
                    (
                        "OP-900",
                        operator_passwords["OP-900"],
                        "Chief Viktor Vance",
                        5,
                        True,
                    ),
                    ("OP-404", None, "Karan Roy", 2, False),
                ]
                await conn.executemany(
                    """
                    INSERT INTO operators (
                        operator_id, password_hash, name, clearance_level, is_active
                    ) VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (operator_id) DO UPDATE
                    SET password_hash = COALESCE(
                        operators.password_hash,
                        EXCLUDED.password_hash
                    )
                    """,
                    operators,
                )

                inventory_items = [
                    ("PART-01", "Neural Interface Cable", "Electronics", 15, 450.00, 1, True),
                    ("PART-02", "Titanium Chassis Frame", "Structural", 4, 1800.00, 2, True),
                    ("PART-03", "Quantum Optical Core", "Photonics", 0, 4500.00, 3, False),
                    ("PART-04", "Standard Optical Sensor", "Photonics", 8, 950.00, 1, True),
                    ("PART-05", "Bio-Synthetic Plasma Gel", "Bio-Chem", 2, 1200.00, 4, False),
                ]
                await conn.executemany(
                    """
                    INSERT INTO inventory (
                        item_id, name, category, quantity_available, unit_cost,
                        min_clearance, is_borrowable
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7)
                    ON CONFLICT (item_id) DO NOTHING
                    """,
                    inventory_items,
                )

                bays = [
                    ("BAY-A", "Alpha Assembly Bay", "General", "AVAILABLE", 1),
                    ("BAY-B", "Beta Photonics Cleanroom", "Photonics", "AVAILABLE", 3),
                    ("BAY-C", "Gamma Bio-Synthesis Chamber", "Bio-Chem", "MAINTENANCE", 4),
                ]
                await conn.executemany(
                    """
                    INSERT INTO fabrication_bays (
                        bay_id, name, bay_type, status, min_clearance
                    ) VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (bay_id) DO NOTHING
                    """,
                    bays,
                )

                # Create the single Chief login if it is not already provisioned.
                await conn.execute(
                    """
                    INSERT INTO chief_account (chief_id, username, password_hash)
                    VALUES (1, $1, $2)
                    ON CONFLICT (chief_id) DO NOTHING
                    """,
                    chief_username,
                    chief_password_hash,
                )

                # A stable, future booking makes overlap behavior easy to demo.
                start_time = datetime(2049, 11, 18, 10, 0, tzinfo=timezone.utc)
                end_time = datetime(2049, 11, 18, 11, 0, tzinfo=timezone.utc)
                await conn.execute(
                    """
                    INSERT INTO bay_bookings (
                        bay_id, operator_id, start_time, end_time, purpose, status
                    )
                    SELECT
                        $1::VARCHAR(20),
                        $2::VARCHAR(20),
                        $3::TIMESTAMPTZ,
                        $4::TIMESTAMPTZ,
                        $5::TEXT,
                        'CONFIRMED'
                    WHERE NOT EXISTS (
                        SELECT 1 FROM bay_bookings
                        WHERE bay_id = $1::VARCHAR(20)
                          AND start_time = $3::TIMESTAMPTZ
                          AND end_time = $4::TIMESTAMPTZ
                          AND status = 'CONFIRMED'
                    )
                    ON CONFLICT DO NOTHING
                    """,
                    "BAY-A",
                    "OP-202",
                    start_time,
                    end_time,
                    "Routine Actuator Calibration",
                )

        print("LabServe demo data seeded successfully (existing records preserved).")
    finally:
        await close_db_pool()


if __name__ == "__main__":
    asyncio.run(seed_demo_data())
