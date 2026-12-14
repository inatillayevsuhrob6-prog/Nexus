from __future__ import annotations

from aiogram import F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

from app.bot.handlers.posts import send_post_for_owner_approval
from app.bot.states import ResearchState
from app.db.models import PostType
from app.db.session import DatabaseManager
from app.services.channel_service import ChannelService
from app.services.content_generator import ContentGeneratorService
from app.services.post_service import PostService
from app.services.research import InternetResearchService

router = Router(name="research")


@router.message(F.text == "🌐 INTERNET RESEARCH")
async def msg_research(message: Message, state: FSMContext) -> None:
    await state.set_state(ResearchState.waiting_query)
    await message.answer(
        "🌐 <b>Internet Research Agent</b>\n\n"
        "Qaysi mavzuda yangiliklar, trendlar yoki materiallarni izlaylik?\n"
        "<i>Eslatma: Boshqa manbalar ko'chirib olinmaydi — faqat tahlil va original post g'oyalari manbalar bilan taqdim etiladi.</i>",
        parse_mode="HTML",
    )


@router.callback_query(F.data == "menu:research")
async def cb_research(callback: CallbackQuery, state: FSMContext) -> None:
    await state.set_state(ResearchState.waiting_query)
    if callback.message:
        await callback.message.answer(
            "🌐 Qidiruv mavzusini yuboring (masalan: <i>2026 AI agent trendlari</i>):",
            parse_mode="HTML",
        )
    await callback.answer()


@router.message(ResearchState.waiting_query)
async def process_research_query(
    message: Message,
    state: FSMContext,
    research_service: InternetResearchService,
) -> None:
    query = (message.text or "").strip()
    wait_msg = await message.answer("🔍 Internetdan ishonchli manbalar izlanmoqda...")
    try:
        report = await research_service.research_topic(query)
        await state.update_data(last_research_query=query, last_research_ideas=report.post_ideas)
        await state.set_state(None)

        sources_md = "\n".join(
            f"{idx + 1}. <a href='{s.url}'>{s.title}</a>"
            for idx, s in enumerate(report.sources)
        )
        ideas_md = "\n".join(f"• {idea}" for idx, idea in enumerate(report.post_ideas))
        text = (
            f"🌐 <b>Tadqiqot natijalari: {query}</b>\n\n"
            f"<b>Tahlil:</b>\n{report.summary}\n\n"
            f"<b>💡 Post g'oyalari:</b>\n{ideas_md or 'G‘oyalar topilmadi'}\n\n"
            f"<b>🔗 Manbalar:</b>\n{sources_md or 'Manba yo‘q'}"
        )
        kb = InlineKeyboardMarkup(
            inline_keyboard=[
                [InlineKeyboardButton(text="✍️ 1-g'oyadan post tayyorlash", callback_data="res:draft:0")],
                [InlineKeyboardButton(text="✍️ 2-g'oyadan post tayyorlash", callback_data="res:draft:1")],
            ]
        )
        await wait_msg.edit_text(text[:4096], parse_mode="HTML", disable_web_page_preview=True, reply_markup=kb)
    except Exception as exc:
        await state.set_state(None)
        await wait_msg.edit_text(f"❌ Qidiruv xatosi: {exc}")


@router.callback_query(F.data.startswith("res:draft:"))
async def cb_research_to_draft(
    callback: CallbackQuery,
    state: FSMContext,
    db: DatabaseManager,
    channel_service: ChannelService,
    content_gen: ContentGeneratorService,
    post_service: PostService,
    owner_id: int,
) -> None:
    idx = int(callback.data.split(":")[2])  # type: ignore[union-attr]
    data = await state.get_data()
    ideas: list[str] = list(data.get("last_research_ideas", []))
    if not ideas or idx >= len(ideas):
        await callback.answer("G'oya topilmadi, avval yangi qidiruv bering.", show_alert=True)
        return

    async with db.session() as session:
        channels = await channel_service.list_channels(session, only_connected=True)
        if not channels:
            await callback.answer("Avval kanal ulang!", show_alert=True)
            return
        ch = channels[0]
        setting = await channel_service.get_channel_setting(session, ch.id)
        generated = await content_gen.generate_post(
            preset_code="news",
            topic_prompt=ideas[idx],
            channel=ch,
            setting=setting,
        )
        post = await post_service.create_draft(
            session,
            channel_id=ch.id,
            owner_id=owner_id,
            post_type=PostType.TEXT.value,
            content=generated,
            ai_generated=True,
        )
    if callback.message:
        await send_post_for_owner_approval(callback.message, post, ch.title)
    await callback.answer()
