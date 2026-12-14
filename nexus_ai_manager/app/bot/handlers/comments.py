from __future__ import annotations

from aiogram import Bot, F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message
from sqlalchemy import select

from app.bot.keyboards.assistant_kb import comment_moderation_keyboard
from app.bot.states import CommentEditState
from app.config import Settings
from app.db.models import Channel
from app.db.session import DatabaseManager
from app.services.comment_service import CommentModerationService

router = Router(name="comments")


@router.message(F.chat.type.in_({"group", "supergroup"}))
async def monitor_discussion_comment(
    message: Message,
    bot: Bot,
    db: DatabaseManager,
    comment_service: CommentModerationService,
    settings: Settings,
    linked_channel_id: int | None = None,
) -> None:
    """Listens to connected discussion groups; NEVER sends unapproved replies."""
    if not linked_channel_id or not message.from_user or message.from_user.is_bot:
        return
    if not message.text:
        return

    async with db.session() as session:
        channel = await session.get(Channel, linked_channel_id)
        if not channel:
            return
        comment = await comment_service.process_incoming_comment(
            session,
            channel=channel,
            discussion_chat_id=message.chat.id,
            telegram_message_id=message.message_id,
            reply_to_message_id=message.reply_to_message.message_id if message.reply_to_message else None,
            author_telegram_id=message.from_user.id,
            author_name=message.from_user.full_name,
            text=message.text,
        )
        ch_title = channel.title

    if comment.is_spam or comment.is_abusive or comment.draft_reply:
        alert = (
            f"💬 <b>Yangi muhokama izohi — {ch_title}</b>\n"
            f"👤 Muallif: <b>{comment.author_name}</b>\n"
            f"🏷 Tur: <code>{comment.classification}</code>\n"
            f"📝 Matn: <i>{comment.text[:400]}</i>\n\n"
            f"🤖 <b>Tayyorlangan javob loyihasi:</b>\n{comment.draft_reply or 'Javob loyihasi yo‘q'}\n\n"
            "⚠️ <i>Bot OWNER tasdig'isiz javob yubormaydi.</i>"
        )
        for owner_tg_id in settings.owner_ids:
            try:
                await bot.send_message(
                    chat_id=owner_tg_id,
                    text=alert,
                    parse_mode="HTML",
                    reply_markup=comment_moderation_keyboard(comment.id),
                )
            except Exception:
                pass


@router.message(F.text == "💬 IZOHLAR")
async def msg_comments_list(
    message: Message, db: DatabaseManager, comment_service: CommentModerationService
) -> None:
    await _show_comments(message, db, comment_service)


@router.callback_query(F.data == "menu:comments")
async def cb_comments_list(
    callback: CallbackQuery, db: DatabaseManager, comment_service: CommentModerationService
) -> None:
    if callback.message:
        await _show_comments(callback.message, db, comment_service)
    await callback.answer()


async def _show_comments(
    target: Message, db: DatabaseManager, comment_service: CommentModerationService
) -> None:
    async with db.session() as session:
        comments = await comment_service.list_recent_comments(session, limit=8)
    if not comments:
        await target.answer(
            "💬 Hozircha muhokama guruhlaridan izohlar qayd etilmagan.\n"
            "Kanalga bog'langan muhokama guruhiga botni admin qiling — barcha izohlar shu yerda nazorat qilinadi."
        )
        return
    for c in comments[:4]:
        await target.answer(
            f"💬 <b>{c.author_name}</b> (<code>{c.classification}</code> | holat: {c.reply_status})\n"
            f"Matn: {c.text[:300]}\n"
            f"Javob loyihasi: {c.draft_reply or 'Yo‘q'}",
            parse_mode="HTML",
            reply_markup=comment_moderation_keyboard(c.id),
        )


@router.callback_query(F.data.startswith("cmt:approve:"))
async def cb_approve_comment_reply(
    callback: CallbackQuery,
    bot: Bot,
    db: DatabaseManager,
    comment_service: CommentModerationService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    cid = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    try:
        async with db.session() as session:
            await comment_service.approve_and_send_reply(
                session,
                bot=bot,
                comment_id=cid,
                owner_id=owner_id,
                owner_telegram_id=owner_telegram_id,
            )
        if callback.message:
            await callback.message.answer("✅ Tasdiqlangan javob muhokama guruhiga yuborildi!")
        await callback.answer("Yuborildi")
    except Exception as exc:
        await callback.answer(str(exc), show_alert=True)


@router.callback_query(F.data.startswith("cmt:edit:"))
async def cb_edit_comment_reply(callback: CallbackQuery, state: FSMContext) -> None:
    cid = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    await state.update_data(edit_comment_id=cid)
    await state.set_state(CommentEditState.waiting_custom_reply)
    if callback.message:
        await callback.message.answer(f"✏️ Izoh #{cid} uchun tasdiqlanadigan javob matnini yuboring:")
    await callback.answer()


@router.message(CommentEditState.waiting_custom_reply)
async def process_custom_comment_reply(
    message: Message,
    state: FSMContext,
    bot: Bot,
    db: DatabaseManager,
    comment_service: CommentModerationService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    data = await state.get_data()
    cid = int(data["edit_comment_id"])
    custom_text = (message.text or "").strip()
    async with db.session() as session:
        await comment_service.approve_and_send_reply(
            session,
            bot=bot,
            comment_id=cid,
            owner_id=owner_id,
            owner_telegram_id=owner_telegram_id,
            custom_reply=custom_text,
        )
    await state.clear()
    await message.answer("✅ Tahrirlangan javob muhokama guruhiga yuborildi!")


@router.callback_query(F.data.startswith("cmt:reject:"))
@router.callback_query(F.data.startswith("cmt:delete:"))
async def cb_reject_or_delete_comment(
    callback: CallbackQuery,
    bot: Bot,
    db: DatabaseManager,
    comment_service: CommentModerationService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    parts = callback.data.split(":")  # type: ignore[union-attr]
    action, cid = parts[1], int(parts[2])
    async with db.session() as session:
        await comment_service.reject_reply_or_delete_spam(
            session,
            bot=bot,
            comment_id=cid,
            owner_id=owner_id,
            owner_telegram_id=owner_telegram_id,
            delete_from_group=(action == "delete"),
        )
    if callback.message:
        await callback.message.answer(
            "🗑 Spam xabar guruhdan o'chirildi." if action == "delete" else "❌ Javob loyihasi rad etildi."
        )
    await callback.answer()
