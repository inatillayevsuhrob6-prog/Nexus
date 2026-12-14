from __future__ import annotations

import logging

from aiogram import Bot, F, Router
from aiogram.enums import ChatMemberStatus, ChatType
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, ChatMemberUpdated, InlineKeyboardButton, InlineKeyboardMarkup, Message

from app.bot.states import ChannelConnectState
from app.config import Settings
from app.db.session import DatabaseManager
from app.security.audit import write_audit_log
from app.services.channel_service import TELEGRAM_CHANNEL_CREATION_GUIDE, ChannelService

logger = logging.getLogger(__name__)
router = Router(name="channels")


def _channel_manage_keyboard(channel_id: int, is_connected: bool) -> InlineKeyboardMarkup:
    toggle_btn = (
        InlineKeyboardButton(text="🔌 Kanalni uzish", callback_data=f"ch:disconnect:{channel_id}")
        if is_connected
        else InlineKeyboardButton(text="🔄 Qayta ulash", callback_data=f"ch:reconnect:{channel_id}")
    )
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="⚙️ Mavzu va uslub", callback_data=f"ch:settings:{channel_id}"),
                InlineKeyboardButton(text="🔄 Huquqlarni tekshirish", callback_data=f"ch:refresh:{channel_id}"),
            ],
            [toggle_btn],
            [InlineKeyboardButton(text="🔙 Kanallar ro'yxati", callback_data="menu:channels")],
        ]
    )


@router.my_chat_member()
async def on_bot_chat_member_updated(
    event: ChatMemberUpdated,
    bot: Bot,
    db: DatabaseManager,
    channel_service: ChannelService,
    settings: Settings,
) -> None:
    """Automatically detects when the bot is promoted/demoted in a Telegram channel."""
    if event.chat.type != ChatType.CHANNEL:
        return

    new_status = event.new_chat_member.status
    is_admin = new_status in (ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR)

    async with db.session() as session:
        if is_admin:
            channel = await channel_service.sync_channel_from_telegram(
                session, bot, event.chat.id
            )
            summary = channel_service.format_permissions_summary(channel)
            notify_text = (
                "🎉 <b>Yangi kanal avtomatik aniqlandi va ulandi!</b>\n\n"
                f"{summary}"
            )
        else:
            existing = None
            for ch in await channel_service.list_channels(session):
                if ch.telegram_chat_id == event.chat.id:
                    existing = ch
                    break
            if existing:
                await channel_service.disconnect_channel(session, existing.id)
            notify_text = (
                f"⚠️ Bot <b>{event.chat.title or event.chat.id}</b> kanalidan "
                "administratorlikdan olindi va kanal uzildi."
            )

    for owner_tg_id in settings.owner_ids:
        try:
            await bot.send_message(chat_id=owner_tg_id, text=notify_text, parse_mode="HTML")
        except Exception as exc:
            logger.debug("Could not notify owner %s: %s", owner_tg_id, exc)


@router.message(F.text == "📢 KANALLARIM")
async def msg_my_channels(
    message: Message,
    db: DatabaseManager,
    channel_service: ChannelService,
) -> None:
    await _send_channels_list(message, db, channel_service)


@router.callback_query(F.data == "menu:channels")
async def cb_my_channels(
    callback: CallbackQuery,
    db: DatabaseManager,
    channel_service: ChannelService,
) -> None:
    if callback.message:
        await _send_channels_list(callback.message, db, channel_service)
    await callback.answer()


async def _send_channels_list(
    target_msg: Message,
    db: DatabaseManager,
    channel_service: ChannelService,
) -> None:
    async with db.session() as session:
        channels = await channel_service.list_channels(session)

    if not channels:
        await target_msg.answer(
            "📢 Hozircha ulangan kanallar yo'q.\n\n" + TELEGRAM_CHANNEL_CREATION_GUIDE,
            parse_mode="HTML",
        )
        return

    rows = []
    for ch in channels:
        badge = "🟢" if ch.is_connected else "🔴"
        rows.append(
            [
                InlineKeyboardButton(
                    text=f"{badge} {ch.title} ({ch.subscriber_count:,})",
                    callback_data=f"ch:detail:{ch.id}",
                )
            ]
        )
    rows.append([InlineKeyboardButton(text="➕ KANAL ULASH", callback_data="menu:connect_channel")])
    await target_msg.answer(
        f"📢 <b>Ulangan kanallar ({len(channels)} ta):</b>\nBoshqarish uchun kanalni tanlang:",
        parse_mode="HTML",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=rows),
    )


@router.message(F.text == "➕ KANAL ULASH")
async def msg_connect_channel(message: Message, state: FSMContext) -> None:
    await state.set_state(ChannelConnectState.waiting_channel_identifier)
    await message.answer(
        "➕ <b>Kanal ulash</b>\n\n"
        f"{TELEGRAM_CHANNEL_CREATION_GUIDE}\n\n"
        "👉 Botni kanalga admin qilganingizdan so'ng kanalning <code>@username</code> yoki "
        "Chat ID sini (masalan <code>-1001234567890</code>) yuboring:",
        parse_mode="HTML",
    )


@router.callback_query(F.data == "menu:connect_channel")
async def cb_connect_channel(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(ChannelConnectState.waiting_channel_identifier)
    if callback.message:
        await callback.message.answer(
            "➕ <b>Kanal ulash</b>\n\n"
            f"{TELEGRAM_CHANNEL_CREATION_GUIDE}\n\n"
            "👉 Kanal <code>@username</code> yoki Chat ID sini yuboring:",
            parse_mode="HTML",
        )
    await callback.answer()


@router.message(ChannelConnectState.waiting_channel_identifier)
async def process_channel_identifier(
    message: Message,
    state: FSMContext,
    bot: Bot,
    db: DatabaseManager,
    channel_service: ChannelService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    raw = (message.text or "").strip()
    identifier: int | str = int(raw) if raw.lstrip("-").isdigit() else raw

    try:
        async with db.session() as session:
            channel = await channel_service.sync_channel_from_telegram(
                session, bot, identifier, owner_id=owner_id
            )
            await write_audit_log(
                session,
                actor_telegram_id=owner_telegram_id,
                owner_id=owner_id,
                action="channel_connected",
                resource_type="channel",
                resource_id=str(channel.id),
                details={"title": channel.title, "chat_id": channel.telegram_chat_id},
            )
            summary = channel_service.format_permissions_summary(channel)
            cid = channel.id
            connected = channel.is_connected
    except Exception as exc:
        await message.answer(
            f"❌ Kanalni ulab bo'lmadi: <code>{exc}</code>\n"
            "Bot kanalga admin qilinganiga ishonch hosil qiling va qayta urinib ko'ring.",
            parse_mode="HTML",
        )
        return

    await state.clear()
    await message.answer(
        f"✅ <b>Kanal saqlandi!</b>\n\n{summary}",
        parse_mode="HTML",
        reply_markup=_channel_manage_keyboard(cid, connected),
    )


@router.callback_query(F.data.startswith("ch:detail:"))
async def cb_channel_detail(
    callback: CallbackQuery,
    db: DatabaseManager,
    channel_service: ChannelService,
) -> None:
    channel_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    async with db.session() as session:
        channel = await channel_service.get_channel(session, channel_id)
        if not channel:
            await callback.answer("Kanal topilmadi.", show_alert=True)
            return
        setting = await channel_service.get_channel_setting(session, channel_id)
        summary = channel_service.format_permissions_summary(channel)
        topic_info = f"\n\n🎯 Mavzu: <b>{setting.topic}</b>\n✍️ Uslub: <i>{setting.writing_style}</i>" if setting else ""

    if callback.message:
        await callback.message.answer(
            summary + topic_info,
            parse_mode="HTML",
            reply_markup=_channel_manage_keyboard(channel.id, channel.is_connected),
        )
    await callback.answer()


@router.callback_query(F.data.startswith("ch:disconnect:"))
async def cb_channel_disconnect(
    callback: CallbackQuery,
    db: DatabaseManager,
    channel_service: ChannelService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    channel_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    async with db.session() as session:
        ch = await channel_service.disconnect_channel(session, channel_id)
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="channel_disconnected",
            resource_type="channel",
            resource_id=str(channel_id),
        )
    if callback.message and ch:
        await callback.message.answer(
            f"🔌 <b>{ch.title}</b> kanali uzildi.",
            parse_mode="HTML",
            reply_markup=_channel_manage_keyboard(ch.id, False),
        )
    await callback.answer("Kanal uzildi")


@router.callback_query(F.data.startswith("ch:reconnect:"))
@router.callback_query(F.data.startswith("ch:refresh:"))
async def cb_channel_reconnect(
    callback: CallbackQuery,
    bot: Bot,
    db: DatabaseManager,
    channel_service: ChannelService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    channel_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    try:
        async with db.session() as session:
            ch = await channel_service.reconnect_channel(session, bot, channel_id)
            if not ch:
                await callback.answer("Kanal topilmadi.", show_alert=True)
                return
            await write_audit_log(
                session,
                actor_telegram_id=owner_telegram_id,
                owner_id=owner_id,
                action="channel_reconnected",
                resource_type="channel",
                resource_id=str(channel_id),
            )
            summary = channel_service.format_permissions_summary(ch)
        if callback.message:
            await callback.message.answer(
                f"🔄 <b>Kanal yangilandi:</b>\n\n{summary}",
                parse_mode="HTML",
                reply_markup=_channel_manage_keyboard(ch.id, ch.is_connected),
            )
        await callback.answer("Yangilandi")
    except Exception as exc:
        await callback.answer(f"Xatolik: {exc}", show_alert=True)


@router.callback_query(F.data.startswith("ch:settings:"))
async def cb_channel_settings(callback: CallbackQuery, state: FSMContext) -> None:
    channel_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    await state.update_data(edit_channel_id=channel_id)
    await state.set_state(ChannelConnectState.waiting_topic)
    if callback.message:
        await callback.message.answer(
            "⚙️ <b>Kanal mavzusi va uslubini sozlash</b>\n\n"
            "1️⃣ Kanalning asosiy mavzusini yozing (masalan: <i>Sun'iy intellekt, startaplar va texnologiya</i>):",
            parse_mode="HTML",
        )
    await callback.answer()


@router.message(ChannelConnectState.waiting_topic)
async def process_channel_topic(message: Message, state: FSMContext) -> None:
    await state.update_data(topic=(message.text or "Umumiy").strip())
    await state.set_state(ChannelConnectState.waiting_style)
    await message.answer(
        "2️⃣ Yozish uslubini kiriting (masalan: <i>Qisqa, dalilli, professional va zamonaviy</i>):",
        parse_mode="HTML",
    )


@router.message(ChannelConnectState.waiting_style)
async def process_channel_style(
    message: Message,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    data = await state.get_data()
    channel_id = int(data["edit_channel_id"])
    topic = str(data["topic"])
    style = (message.text or "Professional").strip()

    async with db.session() as session:
        setting = await channel_service.get_channel_setting(session, channel_id)
        if setting:
            setting.topic = topic
            setting.writing_style = style
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="channel_settings_updated",
            resource_type="channel",
            resource_id=str(channel_id),
            details={"topic": topic, "writing_style": style},
        )
    await state.clear()
    await message.answer(
        f"✅ Kanal sozlamalari yangilandi!\n🎯 Mavzu: <b>{topic}</b>\n✍️ Uslub: <i>{style}</i>",
        parse_mode="HTML",
    )
