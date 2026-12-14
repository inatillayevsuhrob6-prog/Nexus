from __future__ import annotations

import asyncio
from types import SimpleNamespace

import pytest

from app.db.models import Channel, Owner, PostStatus
from app.db.session import DatabaseManager
from app.security.locks import LockManager
from app.security.rate_limit import RateLimiter
from app.services.post_service import PostAlreadyProcessedError, PostService


class FakeBot:
    def __init__(self) -> None:
        self.sent_count = 0

    async def send_message(self, chat_id: int, text: str, **kwargs):
        await asyncio.sleep(0.02)
        self.sent_count += 1
        return SimpleNamespace(message_id=700 + self.sent_count)


@pytest.mark.asyncio
async def test_dual_owner_concurrent_approval_prevents_double_publish(db: DatabaseManager) -> None:
    locks = LockManager(redis_client=None)
    limiter = RateLimiter(redis_client=None)
    post_service = PostService(locks, limiter)
    bot = FakeBot()

    async with db.session() as session:
        o1 = Owner(telegram_id=100001, full_name="Owner 1")
        o2 = Owner(telegram_id=100002, full_name="Owner 2")
        ch = Channel(
            telegram_chat_id=-100555111,
            title="Test Channel",
            is_connected=True,
            bot_is_admin=True,
            can_post_messages=True,
        )
        session.add_all([o1, o2, ch])
        await session.flush()

        draft = await post_service.create_draft(
            session,
            channel_id=ch.id,
            owner_id=o1.id,
            content="AI yaratgan muhim xabar",
            ai_generated=True,
        )
        post_id = draft.id
        o1_id, o2_id = o1.id, o2.id

    async def approve_by(owner_id: int, tg_id: int):
        async with db.session() as s:
            return await post_service.approve_and_publish(
                s, bot=bot, post_id=post_id, owner_id=owner_id, owner_telegram_id=tg_id  # type: ignore[arg-type]
            )

    results = await asyncio.gather(
        approve_by(o1_id, 100001),
        approve_by(o2_id, 100002),
        return_exceptions=True,
    )

    successes = [r for r in results if not isinstance(r, Exception)]
    errors = [r for r in results if isinstance(r, PostAlreadyProcessedError)]

    assert len(successes) == 1
    assert len(errors) == 1
    assert bot.sent_count == 1

    async with db.session() as session:
        refreshed = await session.get(type(draft), post_id)
        assert refreshed is not None
        assert refreshed.status == PostStatus.PUBLISHED.value
