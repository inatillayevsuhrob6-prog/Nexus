from __future__ import annotations

from aiogram import Bot, F, Router
from aiogram.types import CallbackQuery, FSInputFile, Message

from app.db.session import DatabaseManager
from app.services.analytics import AnalyticsService
from app.services.channel_service import ChannelService

router = Router(name="analytics")


@router.message(F.text.in_({"📊 STATISTIKA", "📈 KUNLIK HISOBOT", "📅 HAFTALIK HISOBOT"}))
async def msg_stats(
    message: Message,
    bot: Bot,
    db: DatabaseManager,
    channel_service: ChannelService,
    analytics_service: AnalyticsService,
) -> None:
    period = "Haftalik" if message.text == "📅 HAFTALIK HISOBOT" else "Kunlik"
    await _send_all_channel_stats(message, bot, db, channel_service, analytics_service, period)


@router.callback_query(F.data.in_({"menu:stats", "menu:daily_report", "menu:weekly_report"}))
async def cb_stats(
    callback: CallbackQuery,
    bot: Bot,
    db: DatabaseManager,
    channel_service: ChannelService,
    analytics_service: AnalyticsService,
) -> None:
    period = "Haftalik" if callback.data == "menu:weekly_report" else "Kunlik"
    if callback.message:
        await _send_all_channel_stats(callback.message, bot, db, channel_service, analytics_service, period)
    await callback.answer()


async def _send_all_channel_stats(
    target: Message,
    bot: Bot,
    db: DatabaseManager,
    channel_service: ChannelService,
    analytics_service: AnalyticsService,
    period_label: str,
) -> None:
    async with db.session() as session:
        channels = await channel_service.list_channels(session, only_connected=True)
        if not channels:
            await target.answer("📊 Statistika ko'rish uchun avval kamida bitta kanal ulang.")
            return
        for ch in channels:
            summary = await analytics_service.build_channel_summary(session, bot, ch)
            text = analytics_service.format_summary_text(summary, period_label=period_label)
            if summary.chart_path and summary.chart_path.exists():
                await target.answer_photo(
                    photo=FSInputFile(summary.chart_path),
                    caption=text[:1024],
                    parse_mode="HTML",
                )
            else:
                await target.answer(text, parse_mode="HTML")
