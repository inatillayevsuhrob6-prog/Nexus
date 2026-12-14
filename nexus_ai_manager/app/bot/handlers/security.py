from __future__ import annotations

from aiogram import F, Router
from aiogram.types import CallbackQuery, FSInputFile, InlineKeyboardButton, InlineKeyboardMarkup, Message

from app.db.models import Owner
from app.db.session import DatabaseManager
from app.security.audit import (
    get_recent_audit_logs,
    is_global_stop_all,
    set_global_stop_all,
    write_audit_log,
)
from app.services.backup_service import BackupService

router = Router(name="security")


@router.message(F.text == "📜 FAOLIYAT TARIXI")
async def msg_audit_logs(message: Message, db: DatabaseManager) -> None:
    await _send_audit_logs(message, db)


@router.callback_query(F.data == "menu:audit")
async def cb_audit_logs(callback: CallbackQuery, db: DatabaseManager) -> None:
    if callback.message:
        await _send_audit_logs(callback.message, db)
    await callback.answer()


async def _send_audit_logs(target: Message, db: DatabaseManager) -> None:
    async with db.session() as session:
        logs = await get_recent_audit_logs(session, limit=15)
    if not logs:
        await target.answer("📜 Audit loglar hozircha bo'sh.")
        return
    lines = ["📜 <b>Oxirgi 15 ta xavfsizlik va faoliyat yozuvi:</b>\n"]
    for log in logs:
        ts = log.created_at.strftime("%m-%d %H:%M")
        icon = "✅" if log.status == "success" else "⛔"
        lines.append(f"{icon} <code>{ts}</code> | ID:<code>{log.actor_telegram_id}</code> | <b>{log.action}</b>")
    await target.answer("\n".join(lines), parse_mode="HTML")


@router.message(F.text == "👑 OWNER SOZLAMALARI")
async def msg_owner_settings(message: Message, db: DatabaseManager, owner_id: int) -> None:
    await _show_owner_settings(message, db, owner_id)


@router.callback_query(F.data == "menu:owner_settings")
async def cb_owner_settings(callback: CallbackQuery, db: DatabaseManager, owner_id: int) -> None:
    if callback.message:
        await _show_owner_settings(callback.message, db, owner_id)
    await callback.answer()


async def _show_owner_settings(target: Message, db: DatabaseManager, owner_id: int) -> None:
    async with db.session() as session:
        owner = await session.get(Owner, owner_id)
        if not owner:
            return
        text = (
            f"👑 <b>OWNER SOZLAMALARI ({owner.full_name})</b>\n\n"
            f"🆔 Telegram ID: <code>{owner.telegram_id}</code>\n"
            f"🌐 Til: <b>{owner.language.upper()}</b>\n"
            f"🌅 07:00 Ertalabki xabar: {'🟢' if owner.morning_greeting_enabled else '🔴'}\n"
            f"📈 21:00 Kunlik hisobot: {'🟢' if owner.daily_report_enabled else '🔴'}\n"
            f"📅 Yakshanba haftalik hisobot: {'🟢' if owner.weekly_report_enabled else '🔴'}\n"
            f"🎙 Ovozli (TTS) javoblar: {'🟢' if owner.voice_reply_enabled else '🔴'}"
        )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="📈 Kunlik hisobot ON/OFF", callback_data="own:toggle_daily"),
                InlineKeyboardButton(text="📅 Haftalik hisobot ON/OFF", callback_data="own:toggle_weekly"),
            ],
            [
                InlineKeyboardButton(text="🎙 Ovozli javob ON/OFF", callback_data="own:toggle_voice"),
                InlineKeyboardButton(text="💾 Backup yaratish", callback_data="sec:backup"),
            ],
        ]
    )
    await target.answer(text, parse_mode="HTML", reply_markup=kb)


@router.callback_query(F.data.startswith("own:toggle_"))
async def cb_toggle_owner_pref(callback: CallbackQuery, db: DatabaseManager, owner_id: int) -> None:
    pref = callback.data.split("_")[1]  # type: ignore[union-attr]
    async with db.session() as session:
        owner = await session.get(Owner, owner_id)
        if not owner:
            await callback.answer()
            return
        if pref == "daily":
            owner.daily_report_enabled = not owner.daily_report_enabled
        elif pref == "weekly":
            owner.weekly_report_enabled = not owner.weekly_report_enabled
        elif pref == "voice":
            owner.voice_reply_enabled = not owner.voice_reply_enabled
    await callback.answer("Sozlama saqlandi!", show_alert=True)
    if callback.message:
        await _show_owner_settings(callback.message, db, owner_id)


@router.callback_query(F.data == "sec:backup")
async def cb_backup(
    callback: CallbackQuery,
    db: DatabaseManager,
    backup_service: BackupService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    async with db.session() as session:
        json_path = await backup_service.create_json_backup(session)
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="database_backup_created",
            details={"file": str(json_path)},
        )
    if callback.message:
        await callback.message.answer_document(
            document=FSInputFile(json_path),
            caption="💾 <b>NEXUS AI MANAGER zaxira nusxasi (JSON)</b>",
            parse_mode="HTML",
        )
    await callback.answer("Backup tayyor!")


@router.message(F.text == "🛑 STOP ALL")
async def msg_stop_all(
    message: Message, db: DatabaseManager, owner_id: int, owner_telegram_id: int
) -> None:
    async with db.session() as session:
        currently_stopped = await is_global_stop_all(session)
        new_state = not currently_stopped
        await set_global_stop_all(
            session,
            stopped=new_state,
            owner_id=owner_id,
            reason="Owner toggled STOP ALL from panel",
        )
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="stop_all_activated" if new_state else "system_resumed",
        )
    if new_state:
        await message.answer(
            "🛑 <b>STOP ALL FAOLLASHTIRILDI!</b>\n"
            "Barcha avtomatik postlar, eslatmalar va rejalashtirilgan tashqi harakatlar to'xtatildi.\n"
            "Qayta yoqish uchun yana 🛑 STOP ALL tugmasini bosing.",
            parse_mode="HTML",
        )
    else:
        await message.answer("▶️ <b>Tizim qayta faollashtirildi!</b>", parse_mode="HTML")


@router.callback_query(F.data.in_({"sec:stop_all", "sec:resume_all"}))
async def cb_stop_resume(
    callback: CallbackQuery, db: DatabaseManager, owner_id: int, owner_telegram_id: int
) -> None:
    stop = callback.data == "sec:stop_all"
    async with db.session() as session:
        await set_global_stop_all(session, stopped=stop, owner_id=owner_id)
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="stop_all_activated" if stop else "system_resumed",
        )
    if callback.message:
        await callback.message.answer(
            "🛑 STOP ALL yoqildi — barcha rejalashtirilgan postlar va tashqi harakatlar to'xtatildi."
            if stop
            else "▶️ Tizim qayta yoqildi!"
        )
    await callback.answer()
