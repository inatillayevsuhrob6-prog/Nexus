from __future__ import annotations

from pathlib import Path
from typing import AsyncIterator

import pytest
import pytest_asyncio

from app.config import Settings
from app.db.session import DatabaseManager


@pytest.fixture
def test_settings(tmp_path: Path) -> Settings:
    return Settings(
        bot_token="1234567890:TEST_TOKEN_ABCDEFGHIJKLMNOPQRSTUVWX",
        owner_id_1=100001,
        owner_id_2=100002,
        database_url=f"sqlite+aiosqlite:///{tmp_path / 'test.db'}",
        sync_database_url=f"sqlite:///{tmp_path / 'test.db'}",
        redis_url="redis://localhost:6379/15",
        ai_provider="groq",
        groq_api_key="gsk-test-placeholder",
        backup_dir=tmp_path / "backups",
        log_dir=tmp_path / "logs",
        media_dir=tmp_path / "media",
    )


@pytest_asyncio.fixture
async def db(test_settings: Settings) -> AsyncIterator[DatabaseManager]:
    manager = DatabaseManager(test_settings.database_url)
    await manager.create_all_tables()
    try:
        yield manager
    finally:
        await manager.dispose()
