from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from aiogram import Bot
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.db.models import Channel, ChannelStatistic, Post, PostStatus


API_LIMITATIONS_NOTE = (
    "⚠️ Telegram Bot API cheklovi: Telegram Bot API orqali kanaldagi post ko'rishlari (views), "
    "ulashishlar (forwards) va ER ko'rsatkichlarini bevosita olish imkoni mavjud emas. "
    "Bunday ma'lumotlar faqat Telegram Client API (MTProto) yoki qo'lda kiritilgan metrikalar orqali olinadi. "
    "Quyidagi hisobotda faqat haqiqiy olingan obunachilar soni va bot orqali chop etilgan postlar ko'rsatilgan."
)


@dataclass
class ChannelAnalyticsSummary:
    channel_id: int
    channel_title: str
    subscribers_now: int
    daily_delta: int
    weekly_delta: int
    monthly_delta: int
    posts_today: int
    posts_week: int
    posts_month: int
    popular_posts_note: str
    views_status: str
    chart_path: Path | None = None


class AnalyticsService:
    """Collects verified Telegram channel metrics and renders matplotlib charts."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def capture_channel_snapshot(
        self, session: AsyncSession, bot: Bot, channel: Channel
    ) -> ChannelStatistic:
        try:
            sub_count = await bot.get_chat_member_count(channel.telegram_chat_id)
        except Exception:
            sub_count = channel.subscriber_count

        prev_stmt = (
            select(ChannelStatistic)
            .where(ChannelStatistic.channel_id == channel.id)
            .order_by(desc(ChannelStatistic.recorded_at))
            .limit(1)
        )
        prev = (await session.execute(prev_stmt)).scalar_one_or_none()
        delta = sub_count - prev.subscribers_count if prev else 0

        now = datetime.now(timezone.utc)
        day_ago = now - timedelta(days=1)
        posts_today = (
            await session.execute(
                select(func.count(Post.id)).where(
                    Post.channel_id == channel.id,
                    Post.status == PostStatus.PUBLISHED.value,
                    Post.published_at >= day_ago,
                )
            )
        ).scalar_one()

        channel.subscriber_count = sub_count
        stat = ChannelStatistic(
            channel_id=channel.id,
            period_type="daily",
            subscribers_count=sub_count,
            subscribers_delta=delta,
            posts_published=int(posts_today or 0),
            total_views_known=None,
            avg_views_known=None,
            api_limitations_note=API_LIMITATIONS_NOTE,
        )
        session.add(stat)
        await session.flush()
        return stat

    async def _delta_since(self, session: AsyncSession, channel_id: int, current_subs: int, days: int) -> int:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        stmt = (
            select(ChannelStatistic)
            .where(ChannelStatistic.channel_id == channel_id, ChannelStatistic.recorded_at >= since)
            .order_by(ChannelStatistic.recorded_at.asc())
            .limit(1)
        )
        first = (await session.execute(stmt)).scalar_one_or_none()
        return current_subs - first.subscribers_count if first else 0

    async def _count_posts_since(self, session: AsyncSession, channel_id: int, days: int) -> int:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        val = (
            await session.execute(
                select(func.count(Post.id)).where(
                    Post.channel_id == channel_id,
                    Post.status == PostStatus.PUBLISHED.value,
                    Post.published_at >= since,
                )
            )
        ).scalar_one()
        return int(val or 0)

    def _generate_growth_chart(self, channel_title: str, stats: list[ChannelStatistic]) -> Path | None:
        if not stats:
            return None
        dates = [s.recorded_at.strftime("%m-%d") for s in stats]
        counts = [s.subscribers_count for s in stats]

        fig, ax = plt.subplots(figsize=(8, 4), dpi=140)
        ax.plot(dates, counts, marker="o", linewidth=2.4, color="#2563EB")
        ax.fill_between(dates, counts, min(counts), alpha=0.12, color="#2563EB")
        ax.set_title(f"{channel_title} — Obunachilar o'sish dinamikasi", fontsize=12, fontweight="bold")
        ax.set_ylabel("Obunachilar")
        ax.grid(True, linestyle="--", alpha=0.35)
        plt.xticks(rotation=25, fontsize=9)
        plt.tight_layout()

        out_path = self.settings.media_dir / f"chart_{uuid.uuid4().hex[:8]}.png"
        fig.savefig(out_path)
        plt.close(fig)
        return out_path

    async def build_channel_summary(
        self, session: AsyncSession, bot: Bot, channel: Channel
    ) -> ChannelAnalyticsSummary:
        latest = await self.capture_channel_snapshot(session, bot, channel)
        daily_delta = await self._delta_since(session, channel.id, latest.subscribers_count, 1)
        weekly_delta = await self._delta_since(session, channel.id, latest.subscribers_count, 7)
        monthly_delta = await self._delta_since(session, channel.id, latest.subscribers_count, 30)

        posts_today = await self._count_posts_since(session, channel.id, 1)
        posts_week = await self._count_posts_since(session, channel.id, 7)
        posts_month = await self._count_posts_since(session, channel.id, 30)

        history_stmt = (
            select(ChannelStatistic)
            .where(ChannelStatistic.channel_id == channel.id)
            .order_by(ChannelStatistic.recorded_at.asc())
            .limit(30)
        )
        history = list((await session.execute(history_stmt)).scalars().all())
        chart_path = self._generate_growth_chart(channel.title, history)

        return ChannelAnalyticsSummary(
            channel_id=channel.id,
            channel_title=channel.title,
            subscribers_now=latest.subscribers_count,
            daily_delta=daily_delta,
            weekly_delta=weekly_delta,
            monthly_delta=monthly_delta,
            posts_today=posts_today,
            posts_week=posts_week,
            posts_month=posts_month,
            popular_posts_note="Ma'lumot yetarli emas (Bot API post ko'rishlarini taqdim etmaydi)",
            views_status="Telegram Bot API tomonidan berilmaydi",
            chart_path=chart_path,
        )

    @staticmethod
    def format_summary_text(s: ChannelAnalyticsSummary, period_label: str = "Kunlik") -> str:
        def fmt_delta(d: int) -> str:
            return f"+{d}" if d > 0 else str(d)

        return (
            f"📊 <b>{period_label} Statistika — {s.channel_title}</b>\n\n"
            f"👥 Jami obunachilar: <b>{s.subscribers_now:,}</b>\n"
            f"📈 Kunlik o'sish: <b>{fmt_delta(s.daily_delta)}</b>\n"
            f"📅 Haftalik o'sish: <b>{fmt_delta(s.weekly_delta)}</b>\n"
            f"🗓 Oylik o'sish: <b>{fmt_delta(s.monthly_delta)}</b>\n\n"
            f"✍️ Chop etilgan postlar:\n"
            f"   • Bugun: <b>{s.posts_today}</b>\n"
            f"   • Shu hafta: <b>{s.posts_week}</b>\n"
            f"   • Shu oy: <b>{s.posts_month}</b>\n\n"
            f"👁 Post ko'rishlari / Eng mashhur postlar:\n"
            f"   • Holat: <i>{s.views_status}</i>\n"
            f"   • Izoh: <i>{s.popular_posts_note}</i>\n\n"
            f"{API_LIMITATIONS_NOTE}"
        )
