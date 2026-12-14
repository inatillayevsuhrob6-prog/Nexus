from __future__ import annotations

import hashlib
import logging
from typing import Any, Awaitable, Callable

from aiogram import BaseMiddleware
from aiogram.types import CallbackQuery, ChatMemberUpdated, Message, TelegramObject
from sqlalchemy import select

from app.config import Settings
from app.db.models import Channel, Owner
from app.db.session import DatabaseManager
from app.security.audit import write_audit_log
from app.security.auth import is_owner_id
from app.security.locks import LockManager
from app.security.rate_limit import RateLimiter

logger = logging.getLogger(__name__)


class OwnerSecurityMiddleware(BaseMiddleware):
    """
    Strictly enforces 2-Owner access control on private chats & callbacks.
    Allows bot channel membership events (`my_chat_member`) and discussion
    group comments (`message` from linked discussion chats) to reach their
    dedicated handlers while blocking any unauthorized private interaction.
    """

    def __init__(
        self,
        settings: Settings,
        db: DatabaseManager,
        locks: LockManager,
        rate_limiter: RateLimiter,
    ) -> None:
        self.settings = settings
        self.db = db
        self.locks = locks
        self.rate_limiter = rate_limiter

    async def __call__(
        self,
        handler: Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]],
        event: TelegramObject,
        data: dict[str, Any],
    ) -> Any:
        # Always allow bot's own chat member updates (channel admin promotion/removal)
        if isinstance(event, ChatMemberUpdated):
            return await handler(event, data)

        # If this is a message in a connected discussion group, pass through to comment monitor
        if isinstance(event, Message) and event.chat.type in ("group", "supergroup"):
            async with self.db.session() as session:
                stmt = select(Channel).where(Channel.discussion_chat_id == event.chat.id)
                linked_channel = (await session.execute(stmt)).scalar_one_or_none()
                if linked_channel is not None:
                    data["linked_channel_id"] = linked_channel.id
                    return await handler(event, data)
            # Unauthorized group not linked to any connected channel -> ignore silently
            return None

        # Channel posts in channels themselves are ignored for bot commands
        if isinstance(event, Message) and event.chat.type == "channel":
            return None

        user = getattr(event, "from_user", None)
        user_id = user.id if user else None

        if not is_owner_id(user_id, self.settings.owner_ids):
            logger.warning("Unauthorized access blocked from telegram_id=%s", user_id)
            if user_id is not None:
                async with self.db.session() as session:
                    await write_audit_log(
                        session,
                        actor_telegram_id=user_id,
                        action="unauthorized_access_attempt",
                        details={
                            "username": getattr(user, "username", None),
                            "event_type": type(event).__name__,
                        },
                        status="denied",
                    )
            if isinstance(event, Message):
                await event.answer(
                    "⛔ <b>Kirish taqiqlangan!</b>\n"
                    "NEXUS AI MANAGER faqat tizimning ikki nafar rasmiy OWNER foydalanuvchisi uchun ishlaydi.",
                    parse_mode="HTML",
                )
            elif isinstance(event, CallbackQuery):
                await event.answer("⛔ Ruxsat berilmagan!", show_alert=True)
            return None

        assert user_id is not None

        # Rate limit check
        allowed = await self.rate_limiter.check_owner_rate_limit(user_id)
        if not allowed:
            if isinstance(event, CallbackQuery):
                await event.answer("⚠️ Juda ko'p so'rov! Biroz kuting.", show_alert=True)
            elif isinstance(event, Message):
                await event.answer("⚠️ Juda ko'p buyruq yuborildi. Iltimos, 1 daqiqa kuting.")
            return None

        # Anti-duplicate command/callback guard
        fingerprint_raw = ""
        if isinstance(event, CallbackQuery) and event.data:
            fingerprint_raw = f"cb:{event.data}"
        elif isinstance(event, Message) and event.text and event.text.startswith("/"):
            fingerprint_raw = f"cmd:{event.text}"

        if fingerprint_raw:
            fp_hash = hashlib.sha256(fingerprint_raw.encode("utf-8")).hexdigest()[:16]
            if await self.locks.is_duplicate_command(
                user_id, fp_hash, ttl_seconds=self.settings.duplicate_command_ttl_sec
            ):
                if isinstance(event, CallbackQuery):
                    await event.answer("⏳ So'rov bajarilmoqda...")
                return None

        # Ensure Owner record exists & inject into handler data
        async with self.db.session() as session:
            stmt = select(Owner).where(Owner.telegram_id == user_id)
            owner = (await session.execute(stmt)).scalar_one_or_none()
            if owner is None:
                owner = Owner(
                    telegram_id=user_id,
                    full_name=getattr(user, "full_name", None) or f"Owner {user_id}",
                    username=getattr(user, "username", None),
                )
                session.add(owner)
                await session.flush()
            else:
                if user and user.full_name and owner.full_name != user.full_name:
                    owner.full_name = user.full_name
                if user and user.username != owner.username:
                    owner.username = user.username

            data["owner_id"] = owner.id
            data["owner_telegram_id"] = owner.telegram_id
            data["owner_language"] = owner.language

        return await handler(event, data)
