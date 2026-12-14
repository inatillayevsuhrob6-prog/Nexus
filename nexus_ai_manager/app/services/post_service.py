from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from aiogram import Bot
from aiogram.types import FSInputFile, InlineKeyboardButton, InlineKeyboardMarkup
from aiogram.utils.media_group import MediaGroupBuilder
from sqlalchemy import desc, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    ApprovalDecision,
    Channel,
    Post,
    PostApproval,
    PostStatus,
    PostType,
)
from app.security.audit import is_global_stop_all, write_audit_log
from app.security.locks import LockManager
from app.security.rate_limit import RateLimiter


class PostAlreadyProcessedError(Exception):
    """Raised when a post was already approved/published/cancelled by another owner."""


class PostService:
    """
    Full post management lifecycle with strict human-in-the-loop approval and
    atomic dual-owner race-condition protection.
    """

    def __init__(self, locks: LockManager, rate_limiter: RateLimiter) -> None:
        self.locks = locks
        self.rate_limiter = rate_limiter

    @staticmethod
    def build_inline_keyboard(buttons: list[dict[str, str]] | None) -> InlineKeyboardMarkup | None:
        if not buttons:
            return None
        rows: list[list[InlineKeyboardButton]] = []
        for btn in buttons:
            text = btn.get("text", "").strip()
            url = btn.get("url", "").strip()
            if text and url.startswith(("http://", "https://", "tg://")):
                rows.append([InlineKeyboardButton(text=text, url=url)])
        return InlineKeyboardMarkup(inline_keyboard=rows) if rows else None

    async def create_draft(
        self,
        session: AsyncSession,
        *,
        channel_id: int,
        owner_id: int,
        post_type: str = PostType.TEXT.value,
        content: str = "",
        title: str | None = None,
        media_file_ids: list[dict[str, Any]] | None = None,
        media_paths: list[str] | None = None,
        inline_buttons: list[dict[str, str]] | None = None,
        ai_generated: bool = False,
        source_post_id: int | None = None,
    ) -> Post:
        post = Post(
            channel_id=channel_id,
            created_by_owner_id=owner_id,
            post_type=post_type,
            title=title,
            content=content,
            media_file_ids=media_file_ids,
            media_paths=media_paths,
            inline_buttons=inline_buttons,
            status=PostStatus.PENDING_APPROVAL.value,
            ai_generated=ai_generated,
            source_post_id=source_post_id,
        )
        session.add(post)
        await session.flush()
        return post

    async def clone_to_channels(
        self,
        session: AsyncSession,
        *,
        source_post_id: int,
        target_channel_ids: list[int],
        owner_id: int,
    ) -> list[Post]:
        src = await session.get(Post, source_post_id)
        if not src:
            return []
        clones: list[Post] = []
        for cid in target_channel_ids:
            clone = await self.create_draft(
                session,
                channel_id=cid,
                owner_id=owner_id,
                post_type=src.post_type,
                content=src.content,
                title=src.title,
                media_file_ids=src.media_file_ids,
                media_paths=src.media_paths,
                inline_buttons=src.inline_buttons,
                ai_generated=src.ai_generated,
                source_post_id=src.id,
            )
            clones.append(clone)
        return clones

    async def approve_and_publish(
        self,
        session: AsyncSession,
        *,
        bot: Bot,
        post_id: int,
        owner_id: int,
        owner_telegram_id: int,
    ) -> Post:
        """
        Atomically approves and publishes a post to Telegram.
        Protected against dual-owner simultaneous clicks via:
        1) Redis distributed lock
        2) PostgreSQL row-level `SELECT ... FOR UPDATE`
        3) Unique constraint `(post_id, decision)` on `post_approvals`
        """
        if await is_global_stop_all(session):
            raise PostAlreadyProcessedError("🛑 STOP ALL faol! Avval tizimni qayta yoqing.")

        async with self.locks.acquire(f"post_approve:{post_id}", ttl_seconds=20) as acquired:
            if not acquired:
                raise PostAlreadyProcessedError(
                    "⏳ Boshqa OWNER hozirgina ushbu postni tasdiqlamoqda."
                )

            stmt = select(Post).where(Post.id == post_id).with_for_update()
            post = (await session.execute(stmt)).scalar_one_or_none()
            if post is None:
                raise PostAlreadyProcessedError("Post topilmadi.")

            if post.status in (PostStatus.PUBLISHED.value, PostStatus.CANCELLED.value):
                raise PostAlreadyProcessedError(
                    f"Ushbu post allaqachon '{post.status}' holatida. Qayta joylanmadi."
                )

            channel = await session.get(Channel, post.channel_id)
            if channel is None or not channel.is_connected or not channel.can_post_messages:
                raise PostAlreadyProcessedError(
                    "Kanal ulanmagan yoki botda post joylash huquqi yo'q."
                )

            try:
                approval = PostApproval(
                    post_id=post.id,
                    owner_id=owner_id,
                    decision=ApprovalDecision.APPROVED.value,
                    comment="Approved for immediate publication",
                )
                session.add(approval)
                await session.flush()
            except IntegrityError:
                raise PostAlreadyProcessedError(
                    "Bu post allaqachon boshqa OWNER tomonidan tasdiqlangan!"
                )

            sent_message_id = await self._send_to_telegram(bot, channel.telegram_chat_id, post)
            post.status = PostStatus.PUBLISHED.value
            post.published_at = datetime.now(timezone.utc)
            post.telegram_message_id = sent_message_id
            post.version += 1

            await write_audit_log(
                session,
                actor_telegram_id=owner_telegram_id,
                owner_id=owner_id,
                action="post_approved_and_published",
                resource_type="post",
                resource_id=str(post.id),
                details={"channel_id": channel.id, "telegram_message_id": sent_message_id},
            )
            await session.flush()
            return post

    async def approve_for_schedule(
        self,
        session: AsyncSession,
        *,
        post_id: int,
        owner_id: int,
        owner_telegram_id: int,
        scheduled_for: datetime,
    ) -> Post:
        async with self.locks.acquire(f"post_approve:{post_id}", ttl_seconds=15) as acquired:
            if not acquired:
                raise PostAlreadyProcessedError("Post boshqa OWNER tomonidan qayta ishlanmoqda.")

            stmt = select(Post).where(Post.id == post_id).with_for_update()
            post = (await session.execute(stmt)).scalar_one_or_none()
            if post is None:
                raise PostAlreadyProcessedError("Post topilmadi.")
            if post.status in (PostStatus.PUBLISHED.value, PostStatus.CANCELLED.value):
                raise PostAlreadyProcessedError("Allaqachon yakunlangan postni rejalashtirib bo'lmaydi.")

            post.status = PostStatus.SCHEDULED.value
            post.scheduled_for = scheduled_for
            post.version += 1

            session.add(
                PostApproval(
                    post_id=post.id,
                    owner_id=owner_id,
                    decision=ApprovalDecision.APPROVED.value,
                    comment=f"Scheduled for {scheduled_for.isoformat()}",
                )
            )
            await write_audit_log(
                session,
                actor_telegram_id=owner_telegram_id,
                owner_id=owner_id,
                action="post_scheduled",
                resource_type="post",
                resource_id=str(post.id),
                details={"scheduled_for": scheduled_for.isoformat()},
            )
            await session.flush()
            return post

    async def publish_scheduled_post(self, session: AsyncSession, bot: Bot, post_id: int) -> Post | None:
        if await is_global_stop_all(session):
            return None

        async with self.locks.acquire(f"post_publish_sched:{post_id}", ttl_seconds=25) as acquired:
            if not acquired:
                return None

            stmt = select(Post).where(Post.id == post_id).with_for_update()
            post = (await session.execute(stmt)).scalar_one_or_none()
            if not post or post.status != PostStatus.SCHEDULED.value:
                return None

            # Mandatory verification: scheduled post MUST have an approval record!
            appr_stmt = select(PostApproval).where(
                PostApproval.post_id == post.id,
                PostApproval.decision == ApprovalDecision.APPROVED.value,
            )
            approval = (await session.execute(appr_stmt)).scalar_one_or_none()
            if approval is None:
                post.status = PostStatus.FAILED.value
                await session.flush()
                return None

            channel = await session.get(Channel, post.channel_id)
            if not channel or not channel.is_connected:
                post.status = PostStatus.FAILED.value
                await session.flush()
                return None

            msg_id = await self._send_to_telegram(bot, channel.telegram_chat_id, post)
            post.status = PostStatus.PUBLISHED.value
            post.published_at = datetime.now(timezone.utc)
            post.telegram_message_id = msg_id
            await session.flush()
            return post

    async def _send_to_telegram(self, bot: Bot, chat_id: int, post: Post) -> int:
        await self.rate_limiter.throttle_telegram_api()
        markup = self.build_inline_keyboard(post.inline_buttons)
        caption = post.content[:1024] if post.content else None

        if post.post_type == PostType.ALBUM.value and post.media_file_ids:
            builder = MediaGroupBuilder(caption=caption)
            for item in post.media_file_ids[:10]:
                mtype = item.get("type", "photo")
                file_id = item["file_id"]
                if mtype == "video":
                    builder.add_video(media=file_id)
                else:
                    builder.add_photo(media=file_id)
            messages = await bot.send_media_group(chat_id=chat_id, media=builder.build())
            return messages[0].message_id

        if post.post_type == PostType.PHOTO.value:
            if post.media_file_ids:
                msg = await bot.send_photo(
                    chat_id=chat_id,
                    photo=post.media_file_ids[0]["file_id"],
                    caption=caption,
                    parse_mode="HTML",
                    reply_markup=markup,
                )
                return msg.message_id
            if post.media_paths:
                msg = await bot.send_photo(
                    chat_id=chat_id,
                    photo=FSInputFile(post.media_paths[0]),
                    caption=caption,
                    parse_mode="HTML",
                    reply_markup=markup,
                )
                return msg.message_id

        if post.post_type == PostType.VIDEO.value and post.media_file_ids:
            msg = await bot.send_video(
                chat_id=chat_id,
                video=post.media_file_ids[0]["file_id"],
                caption=caption,
                parse_mode="HTML",
                reply_markup=markup,
            )
            return msg.message_id

        msg = await bot.send_message(
            chat_id=chat_id,
            text=post.content,
            parse_mode="HTML",
            reply_markup=markup,
            disable_web_page_preview=False,
        )
        return msg.message_id

    async def edit_published_post(
        self,
        session: AsyncSession,
        *,
        bot: Bot,
        post_id: int,
        new_content: str,
        owner_id: int,
        owner_telegram_id: int,
    ) -> Post:
        post = await session.get(Post, post_id)
        if not post:
            raise PostAlreadyProcessedError("Post topilmadi.")
        channel = await session.get(Channel, post.channel_id)
        if post.status == PostStatus.PUBLISHED.value and post.telegram_message_id and channel:
            markup = self.build_inline_keyboard(post.inline_buttons)
            if post.post_type in (PostType.PHOTO.value, PostType.VIDEO.value):
                await bot.edit_message_caption(
                    chat_id=channel.telegram_chat_id,
                    message_id=post.telegram_message_id,
                    caption=new_content[:1024],
                    parse_mode="HTML",
                    reply_markup=markup,
                )
            else:
                await bot.edit_message_text(
                    chat_id=channel.telegram_chat_id,
                    message_id=post.telegram_message_id,
                    text=new_content,
                    parse_mode="HTML",
                    reply_markup=markup,
                )
        post.content = new_content
        post.version += 1
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="post_edited",
            resource_type="post",
            resource_id=str(post.id),
        )
        await session.flush()
        return post

    async def delete_published_post(
        self,
        session: AsyncSession,
        *,
        bot: Bot,
        post_id: int,
        owner_id: int,
        owner_telegram_id: int,
    ) -> None:
        post = await session.get(Post, post_id)
        if not post:
            return
        channel = await session.get(Channel, post.channel_id)
        if post.status == PostStatus.PUBLISHED.value and post.telegram_message_id and channel:
            await bot.delete_message(chat_id=channel.telegram_chat_id, message_id=post.telegram_message_id)
        post.status = PostStatus.CANCELLED.value
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="post_deleted",
            resource_type="post",
            resource_id=str(post.id),
        )
        await session.flush()

    async def toggle_pin_post(
        self,
        session: AsyncSession,
        *,
        bot: Bot,
        post_id: int,
        owner_id: int,
        owner_telegram_id: int,
    ) -> bool:
        post = await session.get(Post, post_id)
        if not post or not post.telegram_message_id:
            return False
        channel = await session.get(Channel, post.channel_id)
        if not channel:
            return False
        if post.is_pinned:
            await bot.unpin_chat_message(chat_id=channel.telegram_chat_id, message_id=post.telegram_message_id)
            post.is_pinned = False
        else:
            await bot.pin_chat_message(
                chat_id=channel.telegram_chat_id,
                message_id=post.telegram_message_id,
                disable_notification=True,
            )
            post.is_pinned = True
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="post_pin_toggled",
            resource_type="post",
            resource_id=str(post.id),
            details={"is_pinned": post.is_pinned},
        )
        await session.flush()
        return post.is_pinned

    async def cancel_post(
        self,
        session: AsyncSession,
        *,
        post_id: int,
        owner_id: int,
        owner_telegram_id: int,
    ) -> Post | None:
        post = await session.get(Post, post_id)
        if not post or post.status == PostStatus.PUBLISHED.value:
            return None
        post.status = PostStatus.CANCELLED.value
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="post_cancelled",
            resource_type="post",
            resource_id=str(post.id),
        )
        await session.flush()
        return post

    async def list_posts(
        self, session: AsyncSession, *, status: str | None = None, limit: int = 15
    ) -> list[Post]:
        stmt = select(Post).order_by(desc(Post.created_at)).limit(limit)
        if status:
            stmt = select(Post).where(Post.status == status).order_by(desc(Post.created_at)).limit(limit)
        return list((await session.execute(stmt)).scalars().all())
