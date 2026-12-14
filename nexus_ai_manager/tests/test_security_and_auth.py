from __future__ import annotations

import pytest

from app.db.models import Owner
from app.db.session import DatabaseManager
from app.security.audit import get_recent_audit_logs, is_global_stop_all, set_global_stop_all, write_audit_log
from app.security.auth import contains_sensitive_data, is_owner_id


def test_only_two_owners_allowed() -> None:
    owners = (100001, 100002)
    assert is_owner_id(100001, owners) is True
    assert is_owner_id(100002, owners) is True
    assert is_owner_id(999999, owners) is False
    assert is_owner_id(None, owners) is False


def test_sensitive_data_detector() -> None:
    assert contains_sensitive_data("Mening parolim: qwerty123") is True
    assert contains_sensitive_data("Karta raqamim 8600123456789012") is True
    assert contains_sensitive_data("Bugun havo juda yaxshi") is False


@pytest.mark.asyncio
async def test_audit_log_and_stop_all(db: DatabaseManager) -> None:
    async with db.session() as session:
        owner = Owner(telegram_id=100001, full_name="Owner One")
        session.add(owner)
        await session.flush()

        assert await is_global_stop_all(session) is False
        await set_global_stop_all(session, stopped=True, owner_id=owner.id, reason="Emergency")
        assert await is_global_stop_all(session) is True

        await write_audit_log(
            session,
            actor_telegram_id=999999,
            action="unauthorized_access_attempt",
            status="denied",
        )
        logs = await get_recent_audit_logs(session, limit=5)
        assert len(logs) == 1
        assert logs[0].status == "denied"
