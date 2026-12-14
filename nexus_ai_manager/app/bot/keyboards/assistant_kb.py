from __future__ import annotations

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup


def morning_greeting_keyboard() -> InlineKeyboardMarkup:
    """Exact 07:00 Morning Greeting buttons requested in Section 7."""
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="😊 Yaxshiman", callback_data="mood:good"),
                InlineKeyboardButton(text="😐 O‘rtacha", callback_data="mood:medium"),
            ],
            [
                InlineKeyboardButton(text="😔 Kayfiyatim yo‘q", callback_data="mood:low"),
            ],
            [
                InlineKeyboardButton(text="📋 Bugungi rejalar", callback_data="mood:plans"),
                InlineKeyboardButton(text="💬 Suhbatlashamiz", callback_data="mood:chat"),
            ],
        ]
    )


def memory_consent_keyboard(owner_id: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="✅ Ha, xavfsiz saqlansin", callback_data=f"mem:confirm:{owner_id}"),
                InlineKeyboardButton(text="❌ Yo'q, saqlama", callback_data=f"mem:deny:{owner_id}"),
            ]
        ]
    )


def comment_moderation_keyboard(comment_id: int) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="✅ Javobni tasdiqlash", callback_data=f"cmt:approve:{comment_id}"),
                InlineKeyboardButton(text="✏️ Javobni tahrirlash", callback_data=f"cmt:edit:{comment_id}"),
            ],
            [
                InlineKeyboardButton(text="❌ Rad etish", callback_data=f"cmt:reject:{comment_id}"),
                InlineKeyboardButton(text="🗑 Spamni o'chirish", callback_data=f"cmt:delete:{comment_id}"),
            ],
        ]
    )


def voice_confirm_keyboard(action_token: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="✅ Tasdiqlayman", callback_data=f"voice:confirm:{action_token}"),
                InlineKeyboardButton(text="❌ Bekor qilish", callback_data=f"voice:cancel:{action_token}"),
            ]
        ]
    )
