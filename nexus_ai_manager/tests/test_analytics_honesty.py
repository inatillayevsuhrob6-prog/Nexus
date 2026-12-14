from __future__ import annotations

import pytest

from app.config import Settings
from app.db.models import Channel
from app.db.session import DatabaseManager
from app.services.analytics import API_LIMITATIONS_NOTE, AnalyticsService


class FakeAnalyticsBot:
    async def get_chat_member_count(self, chat_id: int) -> int:
        return 1420


@pytest.mark.asyncio
async def test_analytics_explicitly_reports_telegram_api_limitations(
    db: DatabaseManager, test_settings: Settings
) -> None:
    analytics = AnalyticsService(test_settings)
    bot = FakeAnalyticsBot()

    async with db.session() as session:
        ch = Channel(telegram_chat_id=-10012345, title="Analytics Test", subscriber_count=1400)
        session.add(ch)
        await session.flush()

        summary = await analytics.build_channel_summary(session, bot, ch)  # type: ignore[arg-type]
        formatted = analytics.format_summary_text(summary)

        assert summary.subscribers_now == 1420
        assert "Telegram Bot API" in summary.views_status
        assert API_LIMITATIONS_NOTE in formatted
        if summary.chart_path:
            assert summary.chart_path.exists()
