from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

from config import get_settings


def get_checkpoint_connection_string() -> str:
    """Returns the PostgreSQL connection string for LangGraph."""
    settings = get_settings()
    return settings.database_url


@asynccontextmanager
async def get_checkpointer() -> AsyncIterator[AsyncPostgresSaver]:
    """Creates and manages a PostgreSQL checkpointer."""

    connection_string = get_checkpoint_connection_string()

    async with AsyncPostgresSaver.from_conn_string(
        connection_string
    ) as checkpointer:

        # Creates checkpoint tables if they do not exist.
        await checkpointer.setup()

        yield checkpointer