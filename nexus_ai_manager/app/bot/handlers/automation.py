from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from aiogram import F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message
from sqlalchemy import desc, select

from app.bot.keyboards.assistant_kb import morning_greeting_keyboard
from app.bot.states import ReminderState
from app.config import Settings
from app.db.models import Owner, Reminder
from app.db.session import DatabaseManager
from app.security.audit import write_audit_log
from app.services.scheduler import NexusScheduler

router = Router(name="automation")


@router.message(F.text == "⏰ ESLATMALAR")
async def msg_reminders(message: Message, db: DatabaseManager, owner_id: int) -> None:
    await _show_reminders(message, db, owner_id)


@router.callback_query(F.data == "menu:reminders")
async def cb_reminders(callback: CallbackQuery, db: DatabaseManager, owner_id: int) -> None:
    if callback.message:
        await _show_reminders(callback.message, db, owner_id)
    await callback.answer()


async def _show_reminders(target: Message, db: DatabaseManager, owner_id: int) -> None:
    async with db.session() as session:
        rows = (
            await session.execute(
                select(Reminder)
                .where(Reminder.owner_id == owner_id, Reminder.is_cancelled.is_(False))
                .order_by(desc(Reminder.remind_at))
                .limit(10)
            )
        ).scalars().all()

    lines = ["⏰ <b>Shaxsiy Eslatmalar</b>\n"]
    if not rows:
        lines.append("Hozircha faol eslatmalar yo'q.")
    else:
        for r in rows:
            status = "✅" if r.is_completed else "⏳"
            lines.append(f"{status} <b>{r.title}</b> — {r.remind_at.strftime('%Y-%m-%d %H:%M')}")

    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="➕ Yangi eslatma qo'shish", callback_data="rem:new")],
            [InlineKeyboardButton(text="🔙 Bosh menyu", callback_data="menu:home")],
        ]
    )
    await target.answer("\n".join(lines), parse_mode="HTML", reply_markup=kb)


@router.callback_query(F.data == "rem:new")
async def cb_new_reminder(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(ReminderState.waiting_title)
    if callback.message:
        await callback.message.answer("📌 Eslatma matnini yuboring:")
    await callback.answer()


@router.message(ReminderState.waiting_title)
async def process_reminder_title(message: Message, state: FSMContext) -> None:
    await state.update_data(rem_title=(message.text or "Eslatma").strip())
    await state.set_state(ReminderState.waiting_time)
    await message.answer(
        "⏰ Eslatma vaqtini kiriting (Toshkent vaqti):\n"
        "Format: <code>YYYY-MM-DD HH:MM</code> yoki bugun uchun <code>19:30</code>",
        parse_mode="HTML",
    )


@router.message(ReminderState.waiting_time)
async def process_reminder_time(
    message: Message,
    state: FSMContext,
    settings: Settings,
    db: DatabaseManager,
    scheduler: NexusScheduler,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    raw = (message.text or "").strip()
    tz = ZoneInfo(settings.timezone)
    now = datetime.now(tz)
    try:
        if len(raw) <= 5 and ":" in raw:
            hh, mm = [int(x) for x in raw.split(":")]
            remind_at = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
        else:
            remind_at = datetime.strptime(raw, "%Y-%m-%d %H:%M").replace(tzinfo=tz)
    except ValueError:
        await message.answer("⚠️ Noto'g'ri format. Misol: <code>2026-12-13 19:30</code>", parse_mode="HTML")
        return

    data = await state.get_data()
    title = str(data["rem_title"])
    async with db.session() as session:
        rem = Reminder(owner_id=owner_id, title=title, remind_at=remind_at)
        session.add(rem)
        await session.flush()
        rem_id = rem.id
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="reminder_created",
            resource_type="reminder",
            resource_id=str(rem_id),
        )
    await scheduler.schedule_reminder_job(rem_id, remind_at, owner_id)
    await state.clear()
    await message.answer(
        f"✅ Eslatma rejalashtirildi: <b>{title}</b> ({remind_at.strftime('%Y-%m-%d %H:%M')})",
        parse_mode="HTML",
    )


@router.message(F.text == "🌅 ERTALABKI XABAR")
async def msg_morning_settings(message: Message, db: DatabaseManager, owner_id: int) -> None:
    await _show_morning_panel(message, db, owner_id)


@router.callback_query(F.data == "menu:morning")
async def cb_morning_settings(callback: CallbackQuery, db: DatabaseManager, owner_id: int) -> None:
    if callback.message:
        await _show_morning_panel(callback.message, db, owner_id)
    await callback.answer()


async def _show_morning_panel(target: Message, db: DatabaseManager, owner_id: int) -> None:
    async with db.session() as session:
        owner = await session.get(Owner, owner_id)
        enabled = owner.morning_greeting_enabled if owner else True

    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="🔕 O'chirish" if enabled else "🔔 Yoqish",
                    callback_data="auto:toggle_morning",
                ),
                InlineKeyboardButton(text="👁 Namuna ko'rish", callback_data="auto:preview_morning"),
            ]
        ]
    )
    await target.answer(
        f"🌅 <b>Har kungi 07:00 Ertalabki Xabar</b>\n"
        f"Holati: <b>{'🟢 Yoqilgan' if enabled else '🔴 O‘chirilgan'}</b>\n"
        "Vaqt: Har kuni Toshkent vaqti bilan 07:00",
        parse_mode="HTML",
        reply_markup=kb,
    )


@router.callback_query(F.data == "auto:toggle_morning")
async def cb_toggle_morning(callback: CallbackQuery, db: DatabaseManager, owner_id: int) -> None:
    async with db.session() as session:
        owner = await session.get(Owner, owner_id)
        if owner:
            owner.morning_greeting_enabled = not owner.morning_greeting_enabled
            state_str = "yoqildi" if owner.morning_greeting_enabled else "o'chirildi"
        else:
            state_str = "yangilandi"
    await callback.answer(f"07:00 salomlashish {state_str}", show_alert=True)


@router.callback_query(F.data == "auto:preview_morning")
async def cb_preview_morning(callback: CallbackQuery) -> None:
    if callback.message:
        await callback.message.answer(
            "☀️ <b>XAYRLI TONG!</b>\n\n"
            "Bugungi kuningiz omadli va barakali o'tsin!\n\n"
            "😊 Kayfiyatingiz qanday?\n\n"
            "📋 Bugungi rejalaringiz bormi?\n\n"
            "🤖 Men bugungi vazifalaringizda yordam berishga tayyorman.",
            parse_mode="HTML",
            reply_markup=morning_greeting_keyboard(),
        )
    await callback.answer()
