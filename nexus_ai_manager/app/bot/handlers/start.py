from __future__ import annotations

from aiogram import F, Router
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo

from app.bot.keyboards.main_menu import main_reply_menu, owner_panel_inline
from app.config import Settings
from app.db.session import DatabaseManager
from app.security.audit import is_global_stop_all, write_audit_log

router = Router(name="start")


def _welcome_text(stop_all: bool, profile_line: str = "OWNER PANEL") -> str:
    status_line = "🛑 Tizim holati: <b>STOP ALL (To'xtatilgan)</b>" if stop_all else "🟢 Tizim holati: <b>Faol va tayyor</b>"
    return (
        "🤖 <b>NEXUS AI MANAGER</b>\n\n"
        f"👑 <b>{profile_line}</b>\n"
        f"{status_line}\n\n"
        "💬 Men bilan to'g'ridan-to'g'ri shu yerda gaplashishingiz yoki "
        "<b>🌐 ILOVANI OCHISH</b> tugmasi orqali veb-saytdan suhbatlashishingiz mumkin!"
    )


@router.message(CommandStart())
@router.message(F.text == "🏠 BOSH MENYU")
async def cmd_start(
    message: Message,
    state: FSMContext,
    db: DatabaseManager,
    settings: Settings,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    await state.clear()
    role_tag = "OWNER #1" if owner_telegram_id == settings.owner_id_1 else "OWNER #2"
    user = message.from_user
    profile_name = (user.full_name if user and user.full_name else None) or f"ID {owner_telegram_id}"
    username_part = f" (@{user.username})" if user and user.username else ""
    profile_line = f"{role_tag} · {profile_name}{username_part}"

    async with db.session() as session:
        stopped = await is_global_stop_all(session)
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="opened_owner_panel",
        )
    await message.answer(
        _welcome_text(stopped, profile_line),
        parse_mode="HTML",
        reply_markup=main_reply_menu(settings.web_app_url),
    )
    await message.answer(
        "🧭 <b>Tezkor Boshqaruv Paneli:</b>",
        parse_mode="HTML",
        reply_markup=owner_panel_inline(stop_all_active=stopped, web_app_url=settings.web_app_url),
    )


@router.message(F.text == "🌐 ILOVANI OCHISH")
async def msg_open_web_app(message: Message, settings: Settings) -> None:
    btn = (
        InlineKeyboardButton(text="🌐 ILOVANI OCHISH", web_app=WebAppInfo(url=settings.web_app_url))
        if settings.web_app_url.startswith("https://")
        else InlineKeyboardButton(text="🌐 ILOVANI OCHISH", url=settings.web_app_url)
    )
    await message.answer(
        "🌐 <b>NEXUS AI MANAGER Web Ilovasi</b>\n\n"
        "Quyidagi tugmani bosib veb-ilovada AI bilan suhbatlashing va kanallarni boshqaring:",
        parse_mode="HTML",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=[[btn]]),
    )


@router.callback_query(F.data == "menu:home")
async def cb_menu_home(
    callback: CallbackQuery,
    state: FSMContext,
    db: DatabaseManager,
    settings: Settings,
) -> None:
    await state.clear()
    async with db.session() as session:
        stopped = await is_global_stop_all(session)
    if callback.message:
        await callback.message.answer(
            _welcome_text(stopped),
            parse_mode="HTML",
            reply_markup=owner_panel_inline(stop_all_active=stopped, web_app_url=settings.web_app_url),
        )
    await callback.answer()


@router.message(Command("help"))
async def cmd_help(message: Message) -> None:
    await message.answer(
        "📚 <b>NEXUS AI MANAGER Buyruqlar va Namunalar</b>\n\n"
        "• <code>/start</code> — Bosh menyu va ilovani ochish\n"
        "• <code>/help</code> — Buyruqlar ro'yxati\n"
        "• <code>/hisobot</code> — Kunlik statistika va grafik PNG\n"
        "• <code>/post Shirinliklar haqida</code> — Mavzu bo'yicha post\n"
        "• <code>/kanal</code> — Ulangan kanallar\n"
        "• <code>/connect @kanal</code> — Kanal ulash\n"
        "• <code>/reja</code> — Kunlik reja\n"
        "• <code>/til</code> — Tilni tanlash (UZ / RU / EN)",
        parse_mode="HTML",
    )
