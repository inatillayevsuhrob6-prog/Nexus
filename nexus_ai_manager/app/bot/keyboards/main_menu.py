from __future__ import annotations

from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    ReplyKeyboardMarkup,
    WebAppInfo,
)


def main_reply_menu(web_app_url: str | None = None) -> ReplyKeyboardMarkup:
    """Exact primary Owner Panel keyboard in Uzbek with Web App launch button."""
    open_app_btn = (
        KeyboardButton(text="🌐 ILOVANI OCHISH", web_app=WebAppInfo(url=web_app_url))
        if web_app_url and web_app_url.startswith("https://")
        else KeyboardButton(text="🌐 ILOVANI OCHISH")
    )

    return ReplyKeyboardMarkup(
        keyboard=[
            [open_app_btn, KeyboardButton(text="💬 SUHBATLASHISH")],
            [KeyboardButton(text="📢 KANALLARIM"), KeyboardButton(text="➕ KANAL ULASH")],
            [KeyboardButton(text="✍️ POST YARATISH"), KeyboardButton(text="📅 POSTLAR JADVALI")],
            [KeyboardButton(text="📊 STATISTIKA"), KeyboardButton(text="💬 IZOHLAR")],
            [KeyboardButton(text="🎨 AI DESIGNER"), KeyboardButton(text="🌐 INTERNET RESEARCH")],
            [KeyboardButton(text="🎙 OVOZLI BOSHQARUV"), KeyboardButton(text="⏰ ESLATMALAR")],
            [KeyboardButton(text="🌅 ERTALABKI XABAR"), KeyboardButton(text="📈 KUNLIK HISOBOT")],
            [KeyboardButton(text="📅 HAFTALIK HISOBOT"), KeyboardButton(text="📜 FAOLIYAT TARIXI")],
            [KeyboardButton(text="👑 OWNER SOZLAMALARI"), KeyboardButton(text="🛑 STOP ALL")],
            [KeyboardButton(text="🏠 BOSH MENYU")],
        ],
        resize_keyboard=True,
        input_field_placeholder="AI bilan gaplashing yoki buyruq tanlang...",
    )


def owner_panel_inline(
    stop_all_active: bool = False,
    web_app_url: str | None = None,
) -> InlineKeyboardMarkup:
    stop_label = "▶️ TIZIMNI QAYTA YOQISH" if stop_all_active else "🛑 STOP ALL"
    stop_cb = "sec:resume_all" if stop_all_active else "sec:stop_all"

    open_app_row: list[InlineKeyboardButton] = []
    if web_app_url and web_app_url.startswith("https://"):
        open_app_row = [
            InlineKeyboardButton(
                text="🌐 ILOVANI OCHISH (Saytdan gaplashish)",
                web_app=WebAppInfo(url=web_app_url),
            )
        ]
    elif web_app_url:
        open_app_row = [
            InlineKeyboardButton(
                text="🌐 ILOVANI OCHISH (Saytdan gaplashish)",
                url=web_app_url,
            )
        ]

    rows = []
    if open_app_row:
        rows.append(open_app_row)

    rows.extend(
        [
            [
                InlineKeyboardButton(text="📢 KANALLARIM", callback_data="menu:channels"),
                InlineKeyboardButton(text="➕ KANAL ULASH", callback_data="menu:connect_channel"),
            ],
            [
                InlineKeyboardButton(text="✍️ POST YARATISH", callback_data="menu:create_post"),
                InlineKeyboardButton(text="📅 POSTLAR JADVALI", callback_data="menu:schedule"),
            ],
            [
                InlineKeyboardButton(text="📊 STATISTIKA", callback_data="menu:stats"),
                InlineKeyboardButton(text="💬 IZOHLAR", callback_data="menu:comments"),
            ],
            [
                InlineKeyboardButton(text="💬 SUHBATLASHISH", callback_data="menu:chat"),
                InlineKeyboardButton(text="🎨 AI DESIGNER", callback_data="menu:designer"),
            ],
            [
                InlineKeyboardButton(text="🌐 INTERNET RESEARCH", callback_data="menu:research"),
                InlineKeyboardButton(text="🎙 OVOZLI BOSHQARUV", callback_data="menu:voice"),
            ],
            [
                InlineKeyboardButton(text="⏰ ESLATMALAR", callback_data="menu:reminders"),
                InlineKeyboardButton(text="🌅 ERTALABKI XABAR", callback_data="menu:morning"),
            ],
            [
                InlineKeyboardButton(text="📈 KUNLIK HISOBOT", callback_data="menu:daily_report"),
                InlineKeyboardButton(text="📅 HAFTALIK HISOBOT", callback_data="menu:weekly_report"),
            ],
            [
                InlineKeyboardButton(text="📜 FAOLIYAT TARIXI", callback_data="menu:audit"),
                InlineKeyboardButton(text="👑 OWNER SOZLAMALARI", callback_data="menu:owner_settings"),
            ],
            [
                InlineKeyboardButton(text="💾 BAZA ZAXIRASI (BACKUP)", callback_data="sec:backup"),
                InlineKeyboardButton(text=stop_label, callback_data=stop_cb),
            ],
        ]
    )
    return InlineKeyboardMarkup(inline_keyboard=rows)
