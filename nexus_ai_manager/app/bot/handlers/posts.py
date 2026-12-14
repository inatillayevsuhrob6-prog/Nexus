from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from aiogram import Bot, F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, FSInputFile, InlineKeyboardButton, InlineKeyboardMarkup, Message

from app.bot.keyboards.post_kb import (
    ai_preset_keyboard,
    channel_selector_keyboard,
    post_approval_keyboard,
    post_type_keyboard,
    published_post_actions_keyboard,
)
from app.bot.states import PostCreateState
from app.config import Settings
from app.db.models import Post, PostStatus, PostType
from app.db.session import DatabaseManager
from app.services.channel_service import ChannelService
from app.services.content_generator import ContentGeneratorService
from app.services.post_service import PostAlreadyProcessedError, PostService
from app.services.scheduler import NexusScheduler

router = Router(name="posts")


async def send_post_for_owner_approval(
    target: Message,
    post: Post,
    channel_title: str,
) -> None:
    header = (
        f"📝 <b>TASDIQLASH KUTILMOQDA (Post #{post.id})</b>\n"
        f"📢 Kanal: <b>{channel_title}</b> | Tur: <code>{post.post_type}</code>\n"
        f"{'🤖 AI tayyorladi — OWNER tasdig‘isiz joylanmaydi!' if post.ai_generated else ''}\n"
        "━━━━━━━━━━━━━━━━━━\n\n"
    )
    body = header + (post.content or "")
    kb = post_approval_keyboard(post.id)

    if post.post_type == PostType.PHOTO.value and post.media_file_ids:
        await target.answer_photo(
            photo=post.media_file_ids[0]["file_id"],
            caption=body[:1024],
            parse_mode="HTML",
            reply_markup=kb,
        )
        return
    if post.post_type == PostType.PHOTO.value and post.media_paths:
        await target.answer_photo(
            photo=FSInputFile(post.media_paths[0]),
            caption=body[:1024],
            parse_mode="HTML",
            reply_markup=kb,
        )
        return
    if post.post_type == PostType.VIDEO.value and post.media_file_ids:
        await target.answer_video(
            video=post.media_file_ids[0]["file_id"],
            caption=body[:1024],
            parse_mode="HTML",
            reply_markup=kb,
        )
        return

    await target.answer(body[:4096], parse_mode="HTML", reply_markup=kb)


@router.message(F.text == "✍️ POST YARATISH")
async def msg_create_post(
    message: Message,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
) -> None:
    await _start_post_creation(message, state, db, channel_service)


@router.callback_query(F.data == "menu:create_post")
async def cb_create_post(
    callback: CallbackQuery,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
) -> None:
    if callback.message:
        await _start_post_creation(callback.message, state, db, channel_service)
    await callback.answer()


async def _start_post_creation(
    target_msg: Message,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
) -> None:
    async with db.session() as session:
        channels = await channel_service.list_channels(session, only_connected=True)
    if not channels:
        await target_msg.answer("⚠️ Avval kamida bitta kanal ulang (➕ KANAL ULASH).")
        return
    await state.set_state(PostCreateState.choosing_channel)
    await target_msg.answer(
        "✍️ <b>Post yaratish</b>\nQaysi kanal uchun post tayyorlaymiz?",
        parse_mode="HTML",
        reply_markup=channel_selector_keyboard(channels, "pchan"),
    )


@router.callback_query(F.data.startswith("pchan:"))
async def cb_choose_channel(callback: CallbackQuery, state: FSMContext) -> None:
    channel_id = int(callback.data.split(":")[1])  # type: ignore[union-attr]
    await state.update_data(channel_id=channel_id, album_items=[])
    await state.set_state(PostCreateState.choosing_type)
    if callback.message:
        await callback.message.answer(
            "📌 Post turini tanlang:",
            reply_markup=post_type_keyboard(),
        )
    await callback.answer()


@router.callback_query(F.data.startswith("ptype:"))
async def cb_choose_post_type(callback: CallbackQuery, state: FSMContext) -> None:
    ptype = callback.data.split(":")[1]  # type: ignore[union-attr]
    await state.update_data(post_type=ptype)

    if ptype == "ai":
        await state.set_state(PostCreateState.choosing_ai_preset)
        if callback.message:
            await callback.message.answer(
                "🤖 <b>AI Kontent Generator</b>\nQanday turdagi kontent yaratamiz?",
                parse_mode="HTML",
                reply_markup=ai_preset_keyboard(),
            )
    elif ptype in ("photo", "video", "album"):
        await state.set_state(PostCreateState.waiting_media)
        hint = (
            "🗂 Album uchun 2–10 ta rasm yoki video yuboring, so'ngra <code>TAYYOR</code> deb yozing."
            if ptype == "album"
            else "🖼 Rasm yoki video yuboring (caption bilan yoki alohida):"
        )
        if callback.message:
            await callback.message.answer(hint, parse_mode="HTML")
    else:
        await state.set_state(PostCreateState.waiting_content)
        if callback.message:
            await callback.message.answer(
                "✍️ Post matnini yuboring (HTML teglar ishlatish mumkin):",
                parse_mode="HTML",
            )
    await callback.answer()


@router.callback_query(F.data.startswith("aipreset:"))
async def cb_choose_ai_preset(callback: CallbackQuery, state: FSMContext) -> None:
    preset = callback.data.split(":")[1]  # type: ignore[union-attr]
    await state.update_data(ai_preset=preset)
    await state.set_state(PostCreateState.waiting_ai_topic)
    if callback.message:
        await callback.message.answer(
            "💡 Mavzu, kalit so'zlar yoki asosiy g'oyani yozing (AI kanal uslubiga moslab tayyorlaydi):"
        )
    await callback.answer()


@router.message(PostCreateState.waiting_ai_topic)
async def process_ai_topic(
    message: Message,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
    content_gen: ContentGeneratorService,
    post_service: PostService,
    owner_id: int,
) -> None:
    data = await state.get_data()
    channel_id = int(data["channel_id"])
    preset = str(data.get("ai_preset", "professional"))
    topic = (message.text or "").strip()

    wait_msg = await message.answer("🧠 AI kontent tayyorlamoqda...")
    async with db.session() as session:
        channel = await channel_service.get_channel(session, channel_id)
        setting = await channel_service.get_channel_setting(session, channel_id)
        if not channel:
            await wait_msg.edit_text("❌ Kanal topilmadi.")
            await state.clear()
            return

        if preset == "weekly_plan":
            plan_text = await content_gen.generate_weekly_content_plan(channel, setting, focus=topic)
            await state.clear()
            await wait_msg.edit_text(plan_text[:4096], parse_mode="HTML")
            return

        generated = await content_gen.generate_post(
            preset_code=preset,
            topic_prompt=topic,
            channel=channel,
            setting=setting,
            target_language=setting.language if setting else "uz",
        )
        post = await post_service.create_draft(
            session,
            channel_id=channel.id,
            owner_id=owner_id,
            post_type=PostType.TEXT.value,
            content=generated,
            ai_generated=True,
        )
        channel_title = channel.title

    await state.clear()
    await wait_msg.delete()
    await send_post_for_owner_approval(message, post, channel_title)


@router.message(PostCreateState.waiting_media)
async def process_post_media(
    message: Message,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
    post_service: PostService,
    owner_id: int,
) -> None:
    data = await state.get_data()
    ptype = data.get("post_type", "photo")
    album_items: list[dict[str, str]] = list(data.get("album_items", []))

    if ptype == "album" and message.text and message.text.strip().upper() == "TAYYOR":
        if not album_items:
            await message.answer("Avval kamida 2 ta media yuboring.")
            return
        await state.update_data(media_file_ids=album_items)
        await state.set_state(PostCreateState.waiting_content)
        await message.answer("✍️ Endi album uchun umumiy matn (caption) yuboring:")
        return

    if message.photo:
        album_items.append({"type": "photo", "file_id": message.photo[-1].file_id})
    elif message.video:
        album_items.append({"type": "video", "file_id": message.video.file_id})
    else:
        await message.answer("Iltimos, rasm yoki video yuboring.")
        return

    if ptype == "album":
        await state.update_data(album_items=album_items)
        await message.answer(f"✅ Qo'shildi ({len(album_items)} ta). Yana yuboring yoki <code>TAYYOR</code> deb yozing.", parse_mode="HTML")
        return

    caption = (message.caption or "").strip()
    if caption:
        async with db.session() as session:
            channel = await channel_service.get_channel(session, int(data["channel_id"]))
            post = await post_service.create_draft(
                session,
                channel_id=int(data["channel_id"]),
                owner_id=owner_id,
                post_type=ptype,
                content=caption,
                media_file_ids=album_items,
            )
            ch_title = channel.title if channel else "Kanal"
        await state.clear()
        await send_post_for_owner_approval(message, post, ch_title)
    else:
        await state.update_data(media_file_ids=album_items)
        await state.set_state(PostCreateState.waiting_content)
        await message.answer("✍️ Endi post matnini (caption) yuboring:")


@router.message(PostCreateState.waiting_content)
async def process_post_content(
    message: Message,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
    post_service: PostService,
    owner_id: int,
) -> None:
    text = (message.text or "").strip()
    data = await state.get_data()
    ptype = data.get("post_type", "text")

    if ptype == "button":
        await state.update_data(content=text)
        await state.set_state(PostCreateState.waiting_button_pair)
        await message.answer(
            "🔘 Tugma ma'lumotini quyidagi formatda yuboring:\n"
            "<code>Tugma matni | https://example.com</code>",
            parse_mode="HTML",
        )
        return

    async with db.session() as session:
        channel = await channel_service.get_channel(session, int(data["channel_id"]))
        post = await post_service.create_draft(
            session,
            channel_id=int(data["channel_id"]),
            owner_id=owner_id,
            post_type=ptype,
            content=text,
            media_file_ids=data.get("media_file_ids"),
        )
        ch_title = channel.title if channel else "Kanal"

    await state.clear()
    await send_post_for_owner_approval(message, post, ch_title)


@router.message(PostCreateState.waiting_button_pair)
async def process_button_pair(
    message: Message,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
    post_service: PostService,
    owner_id: int,
) -> None:
    raw = (message.text or "").strip()
    if "|" not in raw:
        await message.answer("Format: <code>Tugma matni | https://manzil.uz</code>", parse_mode="HTML")
        return
    btn_text, btn_url = [x.strip() for x in raw.split("|", 1)]
    data = await state.get_data()

    async with db.session() as session:
        channel = await channel_service.get_channel(session, int(data["channel_id"]))
        post = await post_service.create_draft(
            session,
            channel_id=int(data["channel_id"]),
            owner_id=owner_id,
            post_type=PostType.BUTTON.value,
            content=str(data.get("content", "")),
            inline_buttons=[{"text": btn_text, "url": btn_url}],
        )
        ch_title = channel.title if channel else "Kanal"

    await state.clear()
    await send_post_for_owner_approval(message, post, ch_title)


@router.callback_query(F.data.startswith("post:approve:"))
async def cb_approve_post(
    callback: CallbackQuery,
    bot: Bot,
    db: DatabaseManager,
    post_service: PostService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    post_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    try:
        async with db.session() as session:
            post = await post_service.approve_and_publish(
                session,
                bot=bot,
                post_id=post_id,
                owner_id=owner_id,
                owner_telegram_id=owner_telegram_id,
            )
        if callback.message:
            await callback.message.answer(
                f"✅ <b>Post #{post.id} tasdiqlandi va kanalga muvaffaqiyatli joylandi!</b>",
                parse_mode="HTML",
                reply_markup=published_post_actions_keyboard(post.id, post.is_pinned),
            )
        await callback.answer("Kanalga joylandi!")
    except PostAlreadyProcessedError as exc:
        await callback.answer(str(exc), show_alert=True)
    except Exception as exc:
        await callback.answer(f"Xatolik: {exc}", show_alert=True)


@router.callback_query(F.data.startswith("post:preview:"))
async def cb_preview_post(
    callback: CallbackQuery,
    db: DatabaseManager,
    post_service: PostService,
) -> None:
    post_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    async with db.session() as session:
        post = await session.get(Post, post_id)
        if not post:
            await callback.answer("Post topilmadi", show_alert=True)
            return
        markup = post_service.build_inline_keyboard(post.inline_buttons)
        if callback.message:
            if post.post_type == PostType.PHOTO.value and post.media_file_ids:
                await callback.message.answer_photo(
                    photo=post.media_file_ids[0]["file_id"],
                    caption=post.content[:1024],
                    parse_mode="HTML",
                    reply_markup=markup,
                )
            elif post.post_type == PostType.PHOTO.value and post.media_paths:
                await callback.message.answer_photo(
                    photo=FSInputFile(post.media_paths[0]),
                    caption=post.content[:1024],
                    parse_mode="HTML",
                    reply_markup=markup,
                )
            else:
                await callback.message.answer(
                    f"👁 <b>TO'LIQ KO'RINISH (PREVIEW):</b>\n\n{post.content}",
                    parse_mode="HTML",
                    reply_markup=markup,
                )
    await callback.answer()


@router.callback_query(F.data.startswith("post:edit:"))
async def cb_edit_post(callback: CallbackQuery, state: FSMContext) -> None:
    post_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    await state.update_data(edit_post_id=post_id)
    await state.set_state(PostCreateState.waiting_edit_text)
    if callback.message:
        await callback.message.answer(f"✏️ Post #{post_id} uchun yangi matnni yuboring:")
    await callback.answer()


@router.message(PostCreateState.waiting_edit_text)
async def process_edit_post_text(
    message: Message,
    state: FSMContext,
    bot: Bot,
    db: DatabaseManager,
    post_service: PostService,
    channel_service: ChannelService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    data = await state.get_data()
    post_id = int(data["edit_post_id"])
    new_text = (message.text or "").strip()

    async with db.session() as session:
        post = await post_service.edit_published_post(
            session,
            bot=bot,
            post_id=post_id,
            new_content=new_text,
            owner_id=owner_id,
            owner_telegram_id=owner_telegram_id,
        )
        ch = await channel_service.get_channel(session, post.channel_id)
        ch_title = ch.title if ch else "Kanal"
    await state.clear()
    if post.status == PostStatus.PUBLISHED.value:
        await message.answer(f"✅ Kanaldagi Post #{post.id} tahrirlandi!")
    else:
        await send_post_for_owner_approval(message, post, ch_title)


@router.callback_query(F.data.startswith("post:cancel:"))
async def cb_cancel_post(
    callback: CallbackQuery,
    db: DatabaseManager,
    post_service: PostService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    post_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    async with db.session() as session:
        post = await post_service.cancel_post(
            session,
            post_id=post_id,
            owner_id=owner_id,
            owner_telegram_id=owner_telegram_id,
        )
    if callback.message:
        await callback.message.answer(
            f"❌ Post #{post_id} bekor qilindi." if post else "Allaqachon joylangan postni bekor qilib bo'lmaydi."
        )
    await callback.answer()


@router.callback_query(F.data.startswith("post:schedule:"))
async def cb_schedule_post(callback: CallbackQuery, state: FSMContext) -> None:
    post_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    await state.update_data(schedule_post_id=post_id)
    await state.set_state(PostCreateState.waiting_schedule_time)
    if callback.message:
        await callback.message.answer(
            "⏰ <b>Vaqtni belgilash (Toshkent vaqti)</b>\n"
            "Format: <code>YYYY-MM-DD HH:MM</code> (masalan: <code>2026-12-13 18:00</code>) "
            "yoki faqat bugun uchun <code>18:00</code>:",
            parse_mode="HTML",
        )
    await callback.answer()


@router.message(PostCreateState.waiting_schedule_time)
async def process_schedule_time(
    message: Message,
    state: FSMContext,
    db: DatabaseManager,
    post_service: PostService,
    scheduler: NexusScheduler,
    settings: Settings,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    raw = (message.text or "").strip()
    tz = ZoneInfo(settings.timezone)
    now = datetime.now(tz)
    try:
        if len(raw) <= 5 and ":" in raw:
            hh, mm = [int(x) for x in raw.split(":")]
            target_dt = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
        else:
            target_dt = datetime.strptime(raw, "%Y-%m-%d %H:%M").replace(tzinfo=tz)
    except ValueError:
        await message.answer("⚠️ Noto'g'ri vaqt formati. Misol: <code>2026-12-13 18:00</code>", parse_mode="HTML")
        return

    data = await state.get_data()
    post_id = int(data["schedule_post_id"])
    try:
        async with db.session() as session:
            post = await post_service.approve_for_schedule(
                session,
                post_id=post_id,
                owner_id=owner_id,
                owner_telegram_id=owner_telegram_id,
                scheduled_for=target_dt,
            )
        await scheduler.schedule_post_job(post.id, target_dt, owner_id, post.channel_id)
        await state.clear()
        await message.answer(
            f"✅ Post #{post.id} tasdiqlandi va <b>{target_dt.strftime('%Y-%m-%d %H:%M')}</b> ga rejalashtirildi!",
            parse_mode="HTML",
        )
    except PostAlreadyProcessedError as exc:
        await state.clear()
        await message.answer(f"⚠️ {exc}")


@router.callback_query(F.data.startswith("post:pin:"))
async def cb_pin_post(
    callback: CallbackQuery,
    bot: Bot,
    db: DatabaseManager,
    post_service: PostService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    post_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    async with db.session() as session:
        pinned = await post_service.toggle_pin_post(
            session, bot=bot, post_id=post_id, owner_id=owner_id, owner_telegram_id=owner_telegram_id
        )
    await callback.answer("📌 Pin qilindi" if pinned else "📌 Unpin qilindi", show_alert=True)


@router.callback_query(F.data.startswith("post:delete:"))
async def cb_delete_post(
    callback: CallbackQuery,
    bot: Bot,
    db: DatabaseManager,
    post_service: PostService,
    owner_id: int,
    owner_telegram_id: int,
) -> None:
    post_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    async with db.session() as session:
        await post_service.delete_published_post(
            session, bot=bot, post_id=post_id, owner_id=owner_id, owner_telegram_id=owner_telegram_id
        )
    if callback.message:
        await callback.message.answer(f"🗑 Post #{post_id} kanaldan o'chirildi.")
    await callback.answer()


@router.callback_query(F.data.startswith("post:clone:"))
async def cb_clone_post(
    callback: CallbackQuery,
    db: DatabaseManager,
    channel_service: ChannelService,
    post_service: PostService,
    owner_id: int,
) -> None:
    post_id = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    async with db.session() as session:
        src = await session.get(Post, post_id)
        channels = await channel_service.list_channels(session, only_connected=True)
        targets = [c.id for c in channels if src and c.id != src.channel_id]
        if not targets:
            await callback.answer("Nusxa olish uchun boshqa ulangan kanal yo'q.", show_alert=True)
            return
        clones = await post_service.clone_to_channels(
            session, source_post_id=post_id, target_channel_ids=targets, owner_id=owner_id
        )
        ch_map = {c.id: c.title for c in channels}

    if callback.message:
        for clone in clones:
            await send_post_for_owner_approval(
                callback.message, clone, ch_map.get(clone.channel_id, "Kanal")
            )
    await callback.answer(f"{len(clones)} ta kanalga nusxa tayyorlandi")


@router.message(F.text == "📅 POSTLAR JADVALI")
async def msg_post_schedule(message: Message, db: DatabaseManager, post_service: PostService) -> None:
    await _show_post_schedule(message, db, post_service)


@router.callback_query(F.data == "menu:schedule")
async def cb_post_schedule(callback: CallbackQuery, db: DatabaseManager, post_service: PostService) -> None:
    if callback.message:
        await _show_post_schedule(callback.message, db, post_service)
    await callback.answer()


async def _show_post_schedule(target_msg: Message, db: DatabaseManager, post_service: PostService) -> None:
    async with db.session() as session:
        scheduled = await post_service.list_posts(session, status=PostStatus.SCHEDULED.value, limit=10)
        history = await post_service.list_posts(session, status=PostStatus.PUBLISHED.value, limit=8)

    lines = ["📅 <b>Rejalashtirilgan va Tarixiy Postlar</b>\n"]
    lines.append("<b>⏰ Navbatdagi postlar:</b>")
    if scheduled:
        for p in scheduled:
            dt = p.scheduled_for.strftime("%Y-%m-%d %H:%M") if p.scheduled_for else "-"
            lines.append(f"• #{p.id} | {dt} | {p.content[:45]}...")
    else:
        lines.append("• Rejalashtirilgan postlar yo'q.")

    lines.append("\n<b>✅ So'nggi joylangan postlar:</b>")
    if history:
        for p in history:
            dt = p.published_at.strftime("%Y-%m-%d %H:%M") if p.published_at else "-"
            lines.append(f"• #{p.id} | {dt} | {p.content[:45]}...")
    else:
        lines.append("• Hozircha joylangan postlar yo'q.")

    kb = None
    if history:
        kb = InlineKeyboardMarkup(
            inline_keyboard=[
                [InlineKeyboardButton(text=f"⚙️ Post #{p.id} boshqarish", callback_data=f"post:preview:{p.id}")]
                for p in history[:4]
            ]
        )
    await target_msg.answer("\n".join(lines), parse_mode="HTML", reply_markup=kb)
