from __future__ import annotations

import pytest

from app.config import Settings
from app.db.models import Channel, CommentReplyStatus, Owner
from app.db.session import DatabaseManager
from app.services.comment_service import CommentModerationService
from app.services.voice import VoiceService


class StubCommentAI:
    async def generate_json(self, prompt: str, system_prompt: str):
        raise RuntimeError("Fallback to heuristic")


class StubVoiceAI:
    async def generate_json(self, prompt: str, system_prompt: str):
        return {
            "intent": "schedule_post",
            "requires_confirmation": True,
            "summary": "Bugun soat 18:00 ga yangi post tayyorlash",
            "topic": "Yangi post",
            "scheduled_time_iso": "2026-12-13T18:00:00+05:00",
        }


@pytest.mark.asyncio
async def test_comment_never_sent_without_owner_approval(db: DatabaseManager) -> None:
    svc = CommentModerationService(StubCommentAI())  # type: ignore[arg-type]
    async with db.session() as session:
        ch = Channel(telegram_chat_id=-100888, title="Biznes Uz")
        o1 = Owner(telegram_id=100001, full_name="Owner 1")
        session.add_all([ch, o1])
        await session.flush()

        comment = await svc.process_incoming_comment(
            session,
            channel=ch,
            discussion_chat_id=-100777,
            telegram_message_id=42,
            reply_to_message_id=10,
            author_telegram_id=55555,
            author_name="Ali",
            text="Bu xizmat narxi qancha?",
        )
        assert comment.is_question is True
        assert comment.draft_reply is not None
        assert comment.reply_status == CommentReplyStatus.PENDING_APPROVAL.value
        assert comment.sent_reply_message_id is None


@pytest.mark.asyncio
async def test_voice_command_intent_requires_confirmation(test_settings: Settings) -> None:
    voice = VoiceService(test_settings, StubVoiceAI())  # type: ignore[arg-type]
    intent = await voice.parse_command_intent(
        "Bugun soat 18:00 ga yangi post tayyorla.",
        "2026-12-13T10:00:00+05:00",
    )
    assert intent.intent == "schedule_post"
    assert intent.requires_confirmation is True
    assert intent.scheduled_time_iso == "2026-12-13T18:00:00+05:00"
