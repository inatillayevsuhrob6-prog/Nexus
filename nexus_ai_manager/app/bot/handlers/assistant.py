from __future__ import annotations

from aiogram import F, Router
from aiogram.filters import StateFilter
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, FSInputFile, InlineKeyboardButton, InlineKeyboardMarkup, Message

from app.bot.keyboards.assistant_kb import memory_consent_keyboard
from app.bot.states import AssistantState
from app.db.models import Owner
from app.db.session import DatabaseManager
from app.services.assistant import AssistantService
from app.services.voice import VoiceService

router = Router(name="assistant")


@router.message(F.text == "💬 SUHBATLASHISH")
async def msg_chat_mode(message: Message, state: FSMContext) -> None:
    await state.set_state(AssistantState.chatting)
    await message.answer(
        "💬 <b>Shaxsiy AI Suhbatdosh faollashdi!</b>\n\n"
        "Salom! Qanday yordam bera olaman? Istagan mavzuda gaplashishimiz, "
        "kunlik reja tuzishimiz yoki savollaringizga javob berishim mumkin.\n"
        "Tilni o'zgartirish uchun: /lang_uz, /lang_ru, /lang_en",
        parse_mode="HTML",
    )


@router.callback_query(F.data == "menu:chat")
async def cb_chat_mode(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(AssistantState.chatting)
    if callback.message:
        await callback.message.answer(
            "💬 Shaxsiy AI suhbatdosh tayyor! Xabaringizni yozing yoki ovozli xabar yuboring."
        )
    await callback.answer()


@router.message(F.text.in_({"/lang_uz", "/lang_ru", "/lang_en"}))
async def cmd_switch_language(message: Message, db: DatabaseManager, owner_id: int) -> None:
    lang = message.text.split("_")[1]  # type: ignore[union-attr]
    async with db.session() as session:
        owner = await session.get(Owner, owner_id)
        if owner:
            owner.language = lang
    labels = {"uz": "O'zbek tili", "ru": "Русский язык", "en": "English"}
    await message.answer(f"🌐 Til o'zgartirildi: <b>{labels.get(lang, lang)}</b>", parse_mode="HTML")


@router.callback_query(F.data.startswith("mood:"))
async def cb_morning_mood(
    callback: CallbackQuery,
    state: FSMContext,
    db: DatabaseManager,
    assistant: AssistantService,
    owner_id: int,
) -> None:
    mood_code = callback.data.split(":")[1]  # type: ignore[union-attr]
    prompts = {
        "good": "Xayrli tong! Bugun kayfiyatim a'lo darajada. Keling, bugungi kunni unumli boshlaymiz!",
        "medium": "Xayrli tong. Kayfiyatim o'rtacha, lekin ishlashga tayyorman.",
        "low": "Xayrli tong. Bugun kayfiyatim biroz pastroq, menga dalda va yengil motivatsiya kerak.",
        "plans": "Bugungi kunlik rejamni tuzishda va ustuvor vazifalarni belgilashda yordam ber.",
        "chat": "Keling, tonggi qahva ustida biroz suhbatlashamiz.",
    }
    user_msg = prompts.get(mood_code, "Salom!")
    await state.set_state(AssistantState.chatting)

    async with db.session() as session:
        owner = await session.get(Owner, owner_id)
        if not owner:
            await callback.answer()
            return
        reply = await assistant.chat(session, owner=owner, user_message=user_msg)

    if callback.message:
        await callback.message.answer(reply.text)
    await callback.answer()


@router.callback_query(F.data.startswith("mem:"))
async def cb_memory_consent(
    callback: CallbackQuery,
    state: FSMContext,
    db: DatabaseManager,
    assistant: AssistantService,
    owner_id: int,
) -> None:
    action = callback.data.split(":")[1]  # type: ignore[union-attr]
    data = await state.get_data()
    if action == "confirm" and data.get("pending_memory_value"):
        async with db.session() as session:
            await assistant.save_memory_item(
                session,
                owner_id=owner_id,
                key=str(data.get("pending_memory_key", "sensitive_note")),
                value=str(data["pending_memory_value"]),
                is_sensitive=True,
                user_confirmed=True,
            )
        if callback.message:
            await callback.message.answer("🔐 Ma'lumot shifrlangan holda faqat sizning xotirangizga saqlandi.")
    else:
        if callback.message:
            await callback.message.answer("🛡 Tushunarli, maxfiy ma'lumot xotiraga saqlanmadi.")

    await state.set_state(AssistantState.chatting)
    await callback.answer()


@router.message(StateFilter(None, AssistantState.chatting), F.text, ~F.text.startswith("/"))
async def handle_assistant_text(
    message: Message,
    state: FSMContext,
    db: DatabaseManager,
    assistant: AssistantService,
    voice_service: VoiceService,
    owner_id: int,
) -> None:
    user_text = (message.text or "").strip()
    if not user_text:
        return

    async with db.session() as session:
        owner = await session.get(Owner, owner_id)
        if not owner:
            return
        reply = await assistant.chat(session, owner=owner, user_message=user_text)
        voice_enabled = owner.voice_reply_enabled

    await message.answer(reply.text)

    if voice_enabled:
        try:
            audio_path = await voice_service.text_to_voice(reply.text)
            await message.answer_voice(FSInputFile(audio_path))
        except Exception:
            pass

    if reply.requires_memory_consent:
        await state.update_data(
            pending_memory_key=reply.pending_memory_key,
            pending_memory_value=reply.pending_memory_value,
        )
        await message.answer(
            "🔐 Xabaringizda maxfiy ma'lumot alomatlari bor. Buni xotirada saqlashga ruxsat berasizmi?",
            reply_markup=memory_consent_keyboard(owner_id),
        )


@router.message(F.text == "❓ YORDAM")
async def msg_help(message: Message) -> None:
    await message.answer(
        "🤖 <b>NEXUS AI MANAGER Qo'llanma</b>\n\n"
        "• /start — Asosiy Owner Panel\n"
        "• /lang_uz, /lang_ru, /lang_en — Suhbat tili\n"
        "• Ovozli xabar yuboring — AI buyruqni tushunib bajaradi\n"
        "• Har qanday AI tayyorlagan post faqat OWNER tasdig'idan keyin kanalga chiqadi.",
        parse_mode="HTML",
        reply_markup=InlineKeyboardMarkup(
            inline_keyboard=[[InlineKeyboardButton(text="🏠 Owner Panel", callback_data="menu:home")]]
        ),
    )
