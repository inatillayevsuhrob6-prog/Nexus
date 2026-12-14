from __future__ import annotations

import logging
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from aiogram import Bot
from aiogram.types import FSInputFile
from apscheduler.jobstores.sqlalchemy import SQLAlchemyJobStore
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.date import DateTrigger
from sqlalchemy import select

from app.bot.keyboards.assistant_kb import morning_greeting_keyboard
from app.config import Settings
from app.db.models import Owner, Post, PostStatus, Reminder, ScheduledTask, TaskStatus
from app.db.session import DatabaseManager
from app.security.audit import is_global_stop_all
from app.services.analytics import AnalyticsService
from app.services.channel_service import ChannelService
from app.services.post_service import PostService

logger = logging.getLogger(__name__)


class NexusScheduler:
    """
    Persistent APScheduler engine (SQLAlchemyJobStore + Asia/Tashkent timezone).
    Survives container restarts and respects global STOP ALL emergency halt.
    """

    def __init__(
        self,
        settings: Settings,
        db: DatabaseManager,
        bot: Bot,
        post_service: PostService,
        channel_service: ChannelService,
        analytics_service: AnalyticsService,
    ) -> None:
        self.settings = settings
        self.db = db
        self.bot = bot
        self.post_service = post_service
        self.channel_service = channel_service
        self.analytics_service = analytics_service
        self.tz = ZoneInfo(settings.timezone)

        jobstores = {"default": SQLAlchemyJobStore(url=settings.sync_database_url)}
        self.scheduler = AsyncIOScheduler(jobstores=jobstores, timezone=self.tz)

    def start(self) -> None:
        self._register_recurring_jobs()
        self.scheduler.start()
        logger.info("NexusScheduler started (timezone=%s)", self.settings.timezone)

    def shutdown(self) -> None:
        if self.scheduler.running:
            self.scheduler.shutdown(wait=False)

    def _register_recurring_jobs(self) -> None:
        self.scheduler.add_job(
            self.job_morning_greeting,
            trigger=CronTrigger(
                hour=self.settings.morning_greeting_hour,
                minute=self.settings.morning_greeting_minute,
                timezone=self.tz,
            ),
            id="daily_morning_greeting",
            replace_existing=True,
        )
        self.scheduler.add_job(
            self.job_daily_statistics,
            trigger=CronTrigger(
                hour=self.settings.daily_report_hour,
                minute=self.settings.daily_report_minute,
                timezone=self.tz,
            ),
            id="daily_statistics_report",
            replace_existing=True,
        )
        self.scheduler.add_job(
            self.job_weekly_statistics,
            trigger=CronTrigger(
                day_of_week=self.settings.weekly_report_day,
                hour=self.settings.weekly_report_hour,
                minute=self.settings.weekly_report_minute,
                timezone=self.tz,
            ),
            id="weekly_statistics_report",
            replace_existing=True,
        )

    async def schedule_post_job(self, post_id: int, run_at: datetime, owner_id: int, channel_id: int) -> str:
        job_id = f"publish_post_{post_id}"
        self.scheduler.add_job(
            self.job_publish_post,
            trigger=DateTrigger(run_date=run_at),
            args=[post_id],
            id=job_id,
            replace_existing=True,
        )
        async with self.db.session() as session:
            stmt = select(ScheduledTask).where(ScheduledTask.job_id == job_id)
            task = (await session.execute(stmt)).scalar_one_or_none()
            if task is None:
                session.add(
                    ScheduledTask(
                        job_id=job_id,
                        task_type="publish_post",
                        owner_id=owner_id,
                        channel_id=channel_id,
                        post_id=post_id,
                        run_at=run_at,
                        status=TaskStatus.PENDING.value,
                    )
                )
            else:
                task.run_at = run_at
                task.status = TaskStatus.PENDING.value
        return job_id

    async def schedule_reminder_job(self, reminder_id: int, run_at: datetime, owner_id: int) -> str:
        job_id = f"reminder_{reminder_id}"
        self.scheduler.add_job(
            self.job_send_reminder,
            trigger=DateTrigger(run_date=run_at),
            args=[reminder_id],
            id=job_id,
            replace_existing=True,
        )
        async with self.db.session() as session:
            session.add(
                ScheduledTask(
                    job_id=job_id,
                    task_type="reminder",
                    owner_id=owner_id,
                    run_at=run_at,
                    payload={"reminder_id": reminder_id},
                    status=TaskStatus.PENDING.value,
                )
            )
        return job_id

    async def recover_pending_jobs(self) -> None:
        """Re-enqueues any DB scheduled posts or reminders missed during downtime."""
        now = datetime.now(timezone.utc)
        async with self.db.session() as session:
            posts = (
                await session.execute(
                    select(Post).where(Post.status == PostStatus.SCHEDULED.value, Post.scheduled_for.is_not(None))
                )
            ).scalars().all()
            for p in posts:
                if p.scheduled_for:
                    target_dt = p.scheduled_for if p.scheduled_for > now else now
                    self.scheduler.add_job(
                        self.job_publish_post,
                        trigger=DateTrigger(run_date=target_dt),
                        args=[p.id],
                        id=f"publish_post_{p.id}",
                        replace_existing=True,
                    )

            reminders = (
                await session.execute(
                    select(Reminder).where(
                        Reminder.is_completed.is_(False), Reminder.is_cancelled.is_(False)
                    )
                )
            ).scalars().all()
            for r in reminders:
                target_dt = r.remind_at if r.remind_at > now else now
                self.scheduler.add_job(
                    self.job_send_reminder,
                    trigger=DateTrigger(run_date=target_dt),
                    args=[r.id],
                    id=f"reminder_{r.id}",
                    replace_existing=True,
                )

    async def job_morning_greeting(self) -> None:
        async with self.db.session() as session:
            if await is_global_stop_all(session):
                return
            owners = (
                await session.execute(
                    select(Owner).where(Owner.is_active.is_(True), Owner.morning_greeting_enabled.is_(True))
                )
            ).scalars().all()

        text = (
            "☀️ <b>XAYRLI TONG!</b>\n\n"
            "Bugungi kuningiz omadli va barakali o'tsin!\n\n"
            "😊 Kayfiyatingiz qanday?\n\n"
            "📋 Bugungi rejalaringiz bormi?\n\n"
            "🤖 Men bugungi vazifalaringizda yordam berishga tayyorman."
        )
        for owner in owners:
            try:
                await self.bot.send_message(
                    chat_id=owner.telegram_id,
                    text=text,
                    parse_mode="HTML",
                    reply_markup=morning_greeting_keyboard(),
                )
            except Exception as exc:
                logger.warning("Morning greeting failed for %s: %s", owner.telegram_id, exc)

        await self._send_statistics_to_owners(period_label="Tonggi kunlik", weekly=False)

    async def job_daily_statistics(self) -> None:
        await self._send_statistics_to_owners(period_label="Kunlik", weekly=False)

    async def job_weekly_statistics(self) -> None:
        await self._send_statistics_to_owners(period_label="Haftalik", weekly=True)

    async def _send_statistics_to_owners(self, period_label: str, weekly: bool) -> None:
        async with self.db.session() as session:
            if await is_global_stop_all(session):
                return
            channels = await self.channel_service.list_channels(session, only_connected=True)
            if not channels:
                return
            owners = (await session.execute(select(Owner).where(Owner.is_active.is_(True)))).scalars().all()
            target_owners = [
                o for o in owners
                if (o.weekly_report_enabled if weekly else o.daily_report_enabled)
            ]

            for ch in channels:
                summary = await self.analytics_service.build_channel_summary(session, self.bot, ch)
                caption = self.analytics_service.format_summary_text(summary, period_label=period_label)
                for owner in target_owners:
                    try:
                        if summary.chart_path and summary.chart_path.exists():
                            await self.bot.send_photo(
                                chat_id=owner.telegram_id,
                                photo=FSInputFile(summary.chart_path),
                                caption=caption[:1024],
                                parse_mode="HTML",
                            )
                        else:
                            await self.bot.send_message(
                                chat_id=owner.telegram_id,
                                text=caption,
                                parse_mode="HTML",
                            )
                    except Exception as exc:
                        logger.warning("Stats report failed for %s: %s", owner.telegram_id, exc)

    async def job_publish_post(self, post_id: int) -> None:
        async with self.db.session() as session:
            post = await self.post_service.publish_scheduled_post(session, self.bot, post_id)
            task = (
                await session.execute(
                    select(ScheduledTask).where(ScheduledTask.job_id == f"publish_post_{post_id}")
                )
            ).scalar_one_or_none()
            if task:
                task.status = TaskStatus.COMPLETED.value if post else TaskStatus.FAILED.value

    async def job_send_reminder(self, reminder_id: int) -> None:
        async with self.db.session() as session:
            if await is_global_stop_all(session):
                return
            reminder = await session.get(Reminder, reminder_id)
            if not reminder or reminder.is_completed or reminder.is_cancelled:
                return
            owner = await session.get(Owner, reminder.owner_id)
            if not owner:
                return
            await self.bot.send_message(
                chat_id=owner.telegram_id,
                text=(
                    f"⏰ <b>ESLATMA!</b>\n\n"
                    f"📌 <b>{reminder.title}</b>\n"
                    f"{reminder.description or ''}"
                ),
                parse_mode="HTML",
            )
            reminder.is_completed = True
            task = (
                await session.execute(
                    select(ScheduledTask).where(ScheduledTask.job_id == f"reminder_{reminder_id}")
                )
            ).scalar_one_or_none()
            if task:
                task.status = TaskStatus.COMPLETED.value
