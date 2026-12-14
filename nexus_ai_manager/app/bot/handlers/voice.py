from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from aiogram import Bot, F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, FSInputFile, Message

from app.bot.handlers.posts import send_post_for_owner_approval
from app.bot.keyboards.assistant_kb import voice_confirm_keyboard
from app.config import Settings
from app.db.models import Owner, PostType, Reminder
from app.db.session import DatabaseManager
from app.security.audit import set_global_stop_all, write_audit_log
from app.services.assistant import AssistantService
from app.services.channel_service import ChannelService
from app.services.content_generator import ContentGeneratorService
from app.services.post_service import PostService
from app.services.research import InternetResearchService
from app.services.scheduler import NexusScheduler
from app.services.voice import VoiceService

router = Router(name="voice")


@router.message(F.text == "🎙 OVOZLI BOSHQARUV")
async def msg_voice_help(message: Message) -> None:
    await message.answer(
        "🎙 <b>Ovozli Boshqaruv Tizimi</b>\n\n"
        "Menga istalgan payt ovozli xabar yuboring! Masalan:\n"
        "• <i>\"Bugun soat 18:00 ga texnologiya haqida yangi post tayyorla\"</i>\n"
        "• <i>\"Ertaga 09:30 da uchrashuv haqida eslatma qo'y\"</i>\n"
        "• <i>\"AI bo'yicha oxirgi yangiliklarni top\"</i>\n\n"
        "Muhim harakatlardan oldin qo'shimcha tasdiq so'raladi.",
        parse_mode="HTML",
    )


@router.callback_query(F.data == "menu:voice")
async def cb_voice_help(callback: CallbackQuery) -> None:
    if callback.message:
        await msg_voice_help(callback.message)
    await callback.answer()


@router.message(F.voice)
async def handle_voice_message(
    message: Message,
    state: FSMContext,
    bot: Bot,
    settings: Settings,
    db: DatabaseManager,
    voice_service: VoiceService,
    assistant: AssistantService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    assert message.voice is not None
    wait_msg = await message.answer("🎙 Ovozli xabar tahlil qilinmoqda...")

    file = await bot.get_file(message.voice.file_id)
    audio_path = settings.media_dir / f"voice_{message.voice.file_unique_id}.ogg"
    await bot.download_file(file.file_path, destination=audio_path)  # type: ignore[arg-type]

    try:
        transcript = await voice_service.transcribe(audio_path)
    except Exception as exc:
        await wait_msg.edit_text(f"❌ Ovozni matnga aylantirishda xatolik: {exc}")
        return

    tz = ZoneInfo(settings.timezone)
    now_iso = datetime.now(tz).isoformat()
    intent = await voice_service.parse_command_intent(transcript, now_iso)

    async with db.session() as session:
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="voice_command_received",
            details={"transcript": transcript, "intent": intent.intent},
        )

    if intent.requires_confirmation and intent.intent != "chat":
        token = uuid.uuid4().hex[:8]
        await state.update_data(
            pending_voice={
                "token": token,
                "intent": intent.intent,
                "topic": intent.topic or transcript,
                "scheduled_time_iso": intent.scheduled_time_iso,
                "summary": intent.summary,
            }
        )
        await wait_msg.edit_text(
            f"🎙 <b>Tushunilgan matn:</b> <i>\"{transcript}\"</i>\n\n"
            f"⚙️ <b>Bajariladigan amal:</b> {intent.summary}\n"
            f"{'⏰ Vaqt: ' + intent.scheduled_time_iso if intent.scheduled_time_iso else ''}\n\n"
            "Ushbu buyruqni bajarishni tasdiqlaysizmi?",
            parse_mode="HTML",
            reply_markup=voice_confirm_keyboard(token),
        )
        return

    # Conversational voice reply
    async with db.session() as session:
        owner = await session.get(Owner, owner_id)
        if not owner:
            await wait_msg.delete()
            return
        reply = await assistant.chat(session, owner=owner, user_message=transcript, message_type="voice")
        want_voice = owner.voice_reply_enabled

    await wait_msg.edit_text(f"🎙 <i>\"{transcript}\"</i>\n\n{reply.text}", parse_mode="HTML")
    if want_voice:
        try:
            tts_path = await voice_service.text_to_voice(reply.text)
            await message.answer_voice(FSInputFile(tts_path))
        except Exception:
            pass


@router.callback_query(F.data.startswith("voice:cancel:"))
async def cb_voice_cancel(callback: CallbackQuery, state: FSMContext) -> None:
    await state.update_data(pending_voice=None)
    if callback.message:
        await callback.message.answer("❌ Ovozli buyruq bekor qilindi.")
    await callback.answer()


@router.callback_query(F.data.startswith("voice:confirm:"))
async def cb_voice_confirm(
    callback: CallbackQuery,
    state: FSMContext,
    settings: Settings,
    db: DatabaseManager,
    channel_service: ChannelService,
    content_gen: ContentGeneratorService,
    post_service: PostService,
    research_service: InternetResearchService,
    scheduler: NexusScheduler,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    token = callback.data.split(":")[2]  # type: ignore[union-attr]
    data = await state.get_data()
    pv = data.get("pending_voice")
    if not pv or pv.get("token") != token:
        await callback.answer("Buyruq muddati tugagan.", show_alert=True)
        return

    await state.update_data(pending_voice=None)
    intent = pv["intent"]
    topic = pv["topic"]
    sched_iso = pv.get("scheduled_time_iso")

    if intent == "stop_all":
        async with db.session() as session:
            await set_global_stop_all(session, stopped=True, owner_id=owner_id, reason="Voice command STOP ALL")
        if callback.message:
            await callback.message.answer("🛑 Barcha avtomatik jarayonlar ovozli buyruq bilan to'xtatildi!")
        await callback.answer()
        return

    if intent == "create_reminder":
        tz = ZoneInfo(settings.timezone)
        remind_at = datetime.now(tz) + timedelta(hours=1)
        if sched_iso:
            try:
                remind_at = datetime.fromisoformat(sched_iso)
            except ValueError:
                pass
        async with db.session() as session:
            rem = Reminder(owner_id=owner_id, title=topic[:200], remind_at=remind_at)
            session.add(rem)
            await session.flush()
            rem_id = rem.id
        await scheduler.schedule_reminder_job(rem_id, remind_at, owner_id)
        if callback.message:
            await callback.message.answer(
                f"⏰ Eslatma saqlandi: <b>{topic}</b> ({remind_at.strftime('%Y-%m-%d %H:%M')})",
                parse_mode="HTML",
            )
        await callback.answer()
        return

    if intent == "research":
        report = await research_service.research_topic(topic)
        if callback.message:
            await callback.message.answer(f"🌐 <b>Qidiruv natijasi:</b>\n\n{report.summary}", parse_mode="HTML")
        await callback.answer()
        return

    # Default: create_post / schedule_post -> ALWAYS goes to Owner Approval!
    async with db.session() as session:
        channels = await channel_service.list_channels(session, only_connected=True)
        if not channels:
            if callback.message:
                await callback.message.answer("⚠️ Avval kamida bitta kanal ulang.")
            await callback.answer()
            return
        ch = channels[0]
        setting = await channel_service.get_channel_setting(session, ch.id)
        text = await content_gen.generate_post(
            preset_code="professional",
            topic_prompt=topic,
            channel=ch,
            setting=setting,
        )
        post = await post_service.create_draft(
            session,
            channel_id=ch.id,
            owner_id=owner_id,
            post_type=PostType.TEXT.value,
            content=text,
            ai_generated=True,
        )
        await write_audit_log(
            session,
            actor_telegram_id=owner_telegram_id,
            owner_id=owner_id,
            action="voice_post_draft_created",
            resource_type="post",
            resource_id=str(post.id),
            details={"suggested_time": sched_iso},
        )
        ch_title = ch.title

    if callback.message:
        if sched_iso:
            await callback.message.answer(
                f"⏰ Tavsiya etilgan vaqt: <code>{sched_iso}</code>. Tasdiqlash yoki vaqt belgilash uchun tugmadan foydalaning:",
                parse_mode="HTML",
            )
        await send_post_for_owner_approval(callback.message, post, ch_title)
    await callback.answer()
