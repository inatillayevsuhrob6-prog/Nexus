from __future__ import annotations

import re
from typing import Any

from aiogram import Bot
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    Channel,
    Comment,
    CommentClassification,
    CommentReplyStatus,
)
from app.security.audit import write_audit_log
from app.services.ai_provider import AIProvider


_SPAM_KEYWORDS = ("http://", "https://t.me/", "pul ishlash", "stavka", "casino", "tez boyish", "kredit")
_ABUSIVE_KEYWORDS = ("ahmoq", "jinni", "iflos", "harom", "so'kish")


class CommentModerationService:
    """
    Monitors discussion groups, classifies comments (spam/abusive/question),
    prepares AI draft replies, and strictly enforces OWNER approval before sending.
    """

    def __init__(self, ai: AIProvider) -> None:
        self.ai = ai

    @staticmethod
    def quick_heuristic_scan(text: str) -> tuple[bool, bool, bool]:
        lower = text.lower()
        is_spam = any(kw in lower for kw in _SPAM_KEYWORDS) or bool(re.search(r"@\w{4,}", text))
        is_abusive = any(kw in lower for kw in _ABUSIVE_KEYWORDS)
        is_question = "?" in text or any(
            q in lower for q in ("qanday", "qachon", "qancha", "narxi", "nima", "how", "why", "что", "как")
        )
        return is_spam, is_abusive, is_question

    async def process_incoming_comment(
        self,
        session: AsyncSession,
        *,
        channel: Channel,
        discussion_chat_id: int,
        telegram_message_id: int,
        reply_to_message_id: int | None,
        author_telegram_id: int,
        author_name: str,
        text: str,
    ) -> Comment:
        is_spam, is_abusive, is_question = self.quick_heuristic_scan(text)

        classification = CommentClassification.NORMAL.value
        draft_reply: str | None = None
        reply_status = CommentReplyStatus.NONE.value

        # AI semantic analysis & draft generation (best-effort with heuristic fallback)
        try:
            ai_res: dict[str, Any] = await self.ai.generate_json(
                f"Kanal: {channel.title}\nIzoh muallifi: {author_name}\nIzoh matni: {text}",
                system_prompt=(
                    "Sen Telegram kanalining izohlar moderatorisan. "
                    "Izohni tahlil qil va faqat JSON qaytar:\n"
                    '{"classification": "normal"|"question"|"spam"|"abusive", '
                    '"is_spam": bool, "is_abusive": bool, "is_question": bool, '
                    '"draft_reply": "agar savol yoki muhim izoh bo\'lsa samimiy o\'zbekcha javob loyihasi, aks holda null"}'
                ),
            )
            classification = str(ai_res.get("classification", classification))
            is_spam = bool(ai_res.get("is_spam", is_spam))
            is_abusive = bool(ai_res.get("is_abusive", is_abusive))
            is_question = bool(ai_res.get("is_question", is_question))
            draft_reply = ai_res.get("draft_reply")
        except Exception:
            if is_abusive:
                classification = CommentClassification.ABUSIVE.value
            elif is_spam:
                classification = CommentClassification.SPAM.value
            elif is_question:
                classification = CommentClassification.QUESTION.value
                draft_reply = (
                    f"Assalomu alaykum, {author_name}! Savolingiz uchun rahmat. "
                    "Tez orada administratorimiz batafsil javob beradi."
                )

        if draft_reply:
            reply_status = CommentReplyStatus.PENDING_APPROVAL.value

        comment = Comment(
            channel_id=channel.id,
            discussion_chat_id=discussion_chat_id,
            telegram_message_id=telegram_message_id,
            reply_to_message_id=reply_to_message_id,
            author_telegram_id=author_telegram_id,
            author_name=author_name,
            text=text,
            classification=classification,
            is_spam=is_spam,
            is_abusive=is_abusive,
            is_question=is_question,
            draft_reply=draft_reply,
            reply_status=reply_status,
        )
        session.add(comment)
        await session.flush()
        return comment

    async def approve_and_send_reply(
        self,
        session: AsyncSession,
        *,
        bot: Bot,
        comment_id: int,
        owner_id: int,
        owner_telegram_id: int,
        custom_reply: str | None = None,
    ) -> Comment:
        comment = await session.get(Comment, comment_id)
        if not comment:
            raise ValueError("Izoh topilmadi.")
        if comment.reply_status == CommentReplyStatus.SENT.value:
            raise ValueError("Ushbu izohga javob allaqachon yuborilgan.")

        reply_text = (custom_reply or comment.draft_reply or "").strip()
        if not reply_text:
            raise ValueError("Tasdiqlanadigan javob matni bo'sh.")

        sent = await bot.send_message(
            chat_id=comment.discussion_chat_id,
            text=reply_text,
            reply_to_message_id=comment.telegram_message_id,
        )
        comment.draft_reply = reply_text
        comment.reply_status = CommentReplyStatus.SENT.value
        comment.approved_by_owner_id = owner_id
        comment.sent_reply_message_id = sent.message_id

        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="comment_reply_approved_and_sent",
            resource_type="comment",
            resource_id=str(comment.id),
        )
        await session.flush()
        return comment

    async def reject_reply_or_delete_spam(
        self,
        session: AsyncSession,
        *,
        bot: Bot,
        comment_id: int,
        owner_id: int,
        owner_telegram_id: int,
        delete_from_group: bool = False,
    ) -> Comment | None:
        comment = await session.get(Comment, comment_id)
        if not comment:
            return None
        comment.reply_status = CommentReplyStatus.REJECTED.value
        if delete_from_group:
            try:
                await bot.delete_message(
                    chat_id=comment.discussion_chat_id,
                    message_id=comment.telegram_message_id,
                )
            except Exception:
                pass
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="comment_moderated",
            resource_type="comment",
            resource_id=str(comment.id),
            details={"deleted_from_group": delete_from_group},
        )
        await session.flush()
        return comment

    async def list_recent_comments(self, session: AsyncSession, limit: int = 15) -> list[Comment]:
        stmt = select(Comment).order_by(desc(Comment.created_at)).limit(limit)
        return list((await session.execute(stmt)).scalars().all())
