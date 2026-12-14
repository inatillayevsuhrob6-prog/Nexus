from __future__ import annotations

import pytest

from app.config import Settings
from app.db.models import Channel, Owner, PostStatus
from app.db.session import DatabaseManager
from app.security.locks import LockManager
from app.security.rate_limit import RateLimiter
from app.services.assistant import AssistantService
from app.services.post_service import PostService


class StubAIProvider:
    async def chat_completion(self, messages, **kwargs) -> str:
        return "Tabiiy o'zbekcha javob!"


@pytest.mark.asyncio
async def test_owner_memory_is_strictly_isolated(db: DatabaseManager, test_settings: Settings) -> None:
    assistant = AssistantService(test_settings, StubAIProvider())  # type: ignore[arg-type]

    async with db.session() as session:
        o1 = Owner(telegram_id=100001, full_name="Owner 1")
        o2 = Owner(telegram_id=100002, full_name="Owner 2")
        session.add_all([o1, o2])
        await session.flush()

        await assistant.save_memory_item(
            session, owner_id=o1.id, key="goal", value="Owner 1 Rejasi", is_sensitive=False, user_confirmed=True
        )
        await assistant.save_memory_item(
            session, owner_id=o2.id, key="goal", value="Owner 2 Rejasi", is_sensitive=False, user_confirmed=True
        )

        m1 = await assistant.get_owner_memories(session, o1.id)
        m2 = await assistant.get_owner_memories(session, o2.id)

        assert len(m1) == 1 and m1[0].memory_value == "Owner 1 Rejasi"
        assert len(m2) == 1 and m2[0].memory_value == "Owner 2 Rejasi"

        # Sensitive info triggers consent check
        reply = await assistant.chat(session, owner=o1, user_message="Mening parol: secret12345")
        assert reply.requires_memory_consent is True


@pytest.mark.asyncio
async def test_ai_draft_is_never_auto_published(db: DatabaseManager) -> None:
    post_service = PostService(LockManager(), RateLimiter())
    async with db.session() as session:
        ch = Channel(telegram_chat_id=-100999, title="Tech Uz", is_connected=True, bot_is_admin=True, can_post_messages=True)
        o1 = Owner(telegram_id=100001, full_name="Owner 1")
        session.add_all([ch, o1])
        await session.flush()

        draft = await post_service.create_draft(
            session,
            channel_id=ch.id,
            owner_id=o1.id,
            content="AI yozgan post",
            ai_generated=True,
        )
        assert draft.status == PostStatus.PENDING_APPROVAL.value
        assert draft.published_at is None
