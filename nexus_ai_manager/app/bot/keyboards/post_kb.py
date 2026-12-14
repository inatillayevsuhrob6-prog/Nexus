from __future__ import annotations

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

from app.db.models import Channel


def post_approval_keyboard(post_id: int) -> InlineKeyboardMarkup:
    """Exact required 5 approval buttons for every prepared post."""
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="✅ TASDIQLASH", callback_data=f"post:approve:{post_id}"),
                InlineKeyboardButton(text="✏️ TAHRIRLASH", callback_data=f"post:edit:{post_id}"),
            ],
            [
                InlineKeyboardButton(text="⏰ VAQT BELGILASH", callback_data=f"post:schedule:{post_id}"),
                InlineKeyboardButton(text="👁 PREVIEW", callback_data=f"post:preview:{post_id}"),
            ],
            [
                InlineKeyboardButton(text="📑 KO'P KANALGA NUSXA", callback_data=f"post:clone:{post_id}"),
                InlineKeyboardButton(text="❌ BEKOR QILISH", callback_data=f"post:cancel:{post_id}"),
            ],
        ]
    )


def published_post_actions_keyboard(post_id: int, is_pinned: bool) -> InlineKeyboardMarkup:
    pin_text = "📌 Unpin qilish" if is_pinned else "📌 Pin qilish"
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text=pin_text, callback_data=f"post:pin:{post_id}"),
                InlineKeyboardButton(text="✏️ Tahrirlash", callback_data=f"post:edit:{post_id}"),
            ],
            [
                InlineKeyboardButton(text="📑 Boshqa kanalga nusxa", callback_data=f"post:clone:{post_id}"),
                InlineKeyboardButton(text="🗑 O'chirish", callback_data=f"post:delete:{post_id}"),
            ],
        ]
    )


def channel_selector_keyboard(channels: list[Channel], prefix: str) -> InlineKeyboardMarkup:
    rows = [
        [InlineKeyboardButton(text=f"📢 {ch.title}", callback_data=f"{prefix}:{ch.id}")]
        for ch in channels
    ]
    rows.append([InlineKeyboardButton(text="🔙 Bosh menyu", callback_data="menu:home")])
    return InlineKeyboardMarkup(inline_keyboard=rows)


def post_type_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="📝 Matnli post", callback_data="ptype:text"),
                InlineKeyboardButton(text="🖼 Rasmli post", callback_data="ptype:photo"),
            ],
            [
                InlineKeyboardButton(text="🎬 Videoli post", callback_data="ptype:video"),
                InlineKeyboardButton(text="🗂 Album post", callback_data="ptype:album"),
            ],
            [
                InlineKeyboardButton(text="🔘 Tugmali post", callback_data="ptype:button"),
                InlineKeyboardButton(text="🤖 AI Kontent Generator", callback_data="ptype:ai"),
            ],
            [InlineKeyboardButton(text="🔙 Bekor qilish", callback_data="menu:home")],
        ]
    )


def ai_preset_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="💼 Professional", callback_data="aipreset:professional"),
                InlineKeyboardButton(text="🔥 Motivatsion", callback_data="aipreset:motivational"),
            ],
            [
                InlineKeyboardButton(text="📣 Reklama matni", callback_data="aipreset:ad"),
                InlineKeyboardButton(text="📰 Yangilik", callback_data="aipreset:news"),
            ],
            [
                InlineKeyboardButton(text="🎓 Ta'limiy", callback_data="aipreset:educational"),
                InlineKeyboardButton(text="💡 Qiziqarli fakt", callback_data="aipreset:fact"),
            ],
            [
                InlineKeyboardButton(text="📅 1 haftalik kontent reja", callback_data="aipreset:weekly_plan"),
            ],
            [InlineKeyboardButton(text="🔙 Orqaga", callback_data="menu:create_post")],
        ]
    )
