from __future__ import annotations

from pathlib import Path

from aiogram import Bot, F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, FSInputFile, InlineKeyboardButton, InlineKeyboardMarkup, Message

from app.bot.handlers.posts import send_post_for_owner_approval
from app.bot.states import DesignerState
from app.config import Settings
from app.db.models import PostType
from app.db.session import DatabaseManager
from app.services.channel_service import ChannelService
from app.services.designer import DesignerService
from app.services.post_service import PostService

router = Router(name="designer")


def _designer_menu_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="🖼 AI orqali yangi rasm yaratish", callback_data="design:new_image")],
            [InlineKeyboardButton(text="🔤 Rasmga matn joylashtirish", callback_data="design:overlay")],
            [InlineKeyboardButton(text="🔙 Bosh menyu", callback_data="menu:home")],
        ]
    )


@router.message(F.text == "🎨 AI DESIGNER")
async def msg_designer(message: Message) -> None:
    await message.answer(
        "🎨 <b>AI DESIGNER STUDIYASI</b>\n\n"
        "Reklama bannerlari, motivatsion kartalar va kanalingiz mavzusiga mos professional rasmlar yarating:",
        parse_mode="HTML",
        reply_markup=_designer_menu_keyboard(),
    )


@router.callback_query(F.data == "menu:designer")
async def cb_designer(callback: CallbackQuery) -> None:
    if callback.message:
        await callback.message.answer(
            "🎨 <b>AI DESIGNER STUDIYASI</b>\nKerakli yo'nalishni tanlang:",
            parse_mode="HTML",
            reply_markup=_designer_menu_keyboard(),
        )
    await callback.answer()


@router.callback_query(F.data == "design:new_image")
async def cb_design_new_image(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(DesignerState.waiting_image_prompt)
    if callback.message:
        await callback.message.answer(
            "🎨 Rasm g'oyasini yozing (masalan: <i>Zamonaviy texnologiya va AI mavzusida reklama banneri</i>):",
            parse_mode="HTML",
        )
    await callback.answer()


@router.message(DesignerState.waiting_image_prompt)
async def process_design_prompt(
    message: Message,
    state: FSMContext,
    designer: DesignerService,
) -> None:
    idea = (message.text or "").strip()
    wait_msg = await message.answer("🎨 AI dizayn va rasm yaratmoqda...")
    try:
        img_path = await designer.create_ai_image(idea_prompt=idea)
        await state.update_data(last_image_path=str(img_path))
        await wait_msg.delete()
        await message.answer_photo(
            photo=FSInputFile(img_path),
            caption=f"✅ <b>AI Designer natijasi</b>\nG'oya: <i>{idea}</i>",
            parse_mode="HTML",
            reply_markup=InlineKeyboardMarkup(
                inline_keyboard=[
                    [InlineKeyboardButton(text="🔤 Ustiga matn yozish", callback_data="design:overlay_last")],
                    [InlineKeyboardButton(text="✍️ Postga biriktirish (Tasdiqlashga)", callback_data="design:to_post")],
                ]
            ),
        )
    except Exception as exc:
        await wait_msg.edit_text(f"❌ Rasm yaratishda xatolik: {exc}")
    await state.set_state(None)


@router.callback_query(F.data == "design:overlay")
async def cb_design_overlay(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(DesignerState.waiting_overlay_image)
    if callback.message:
        await callback.message.answer("🖼 Matn joylashtirish uchun tayyor rasm yuboring:")
    await callback.answer()


@router.callback_query(F.data == "design:overlay_last")
async def cb_design_overlay_last(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(DesignerState.waiting_overlay_headline)
    if callback.message:
        await callback.message.answer("🔤 Rasm ustiga yoziladigan sarlavhani kiriting:")
    await callback.answer()


@router.message(DesignerState.waiting_overlay_image, F.photo)
async def process_overlay_image(
    message: Message, state: FSMContext, bot: Bot, settings: Settings
) -> None:
    photo = message.photo[-1]
    file = await bot.get_file(photo.file_id)
    dest = settings.media_dir / f"upload_{photo.file_unique_id}.jpg"
    await bot.download_file(file.file_path, destination=dest)  # type: ignore[arg-type]
    await state.update_data(last_image_path=str(dest))
    await state.set_state(DesignerState.waiting_overlay_headline)
    await message.answer("🔤 Rasm ustiga yoziladigan asosiy sarlavhani kiriting:")


@router.message(DesignerState.waiting_overlay_headline)
async def process_overlay_headline(
    message: Message, state: FSMContext, designer: DesignerService
) -> None:
    data = await state.get_data()
    src_path = Path(str(data["last_image_path"]))
    headline = (message.text or "").strip()
    result_path = designer.overlay_text_on_image(src_path, headline=headline)
    await state.update_data(last_image_path=str(result_path))
    await state.set_state(None)

    await message.answer_photo(
        photo=FSInputFile(result_path),
        caption="✅ Matn joylashtirildi!",
        reply_markup=InlineKeyboardMarkup(
            inline_keyboard=[
                [InlineKeyboardButton(text="✍️ Postga biriktirish (Tasdiqlashga)", callback_data="design:to_post")]
            ]
        ),
    )


@router.callback_query(F.data == "design:to_post")
async def cb_design_to_post(
    callback: CallbackQuery,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
    post_service: PostService,
    owner_id: int,
) -> None:
    data = await state.get_data()
    img_path = data.get("last_image_path")
    if not img_path:
        await callback.answer("Rasm topilmadi.", show_alert=True)
        return
    async with db.session() as session:
        channels = await channel_service.list_channels(session, only_connected=True)
        if not channels:
            await callback.answer("Avval kanal ulang!", show_alert=True)
            return
        ch = channels[0]
        post = await post_service.create_draft(
            session,
            channel_id=ch.id,
            owner_id=owner_id,
            post_type=PostType.PHOTO.value,
            content="🎨 AI Designer tomonidan tayyorlangan vizual post.",
            media_paths=[str(img_path)],
            ai_generated=True,
        )
    if callback.message:
        await send_post_for_owner_approval(callback.message, post, ch.title)
    await callback.answer()
