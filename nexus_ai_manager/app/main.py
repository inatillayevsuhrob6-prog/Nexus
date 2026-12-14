from __future__ import annotations

import asyncio
import logging

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.fsm.storage.memory import MemoryStorage
from aiogram.fsm.storage.redis import RedisStorage
from aiogram.types import BotCommand, ErrorEvent
from redis.asyncio import Redis

from app.bot.handlers import (
    analytics,
    assistant,
    automation,
    channels,
    comments,
    designer,
    posts,
    research,
    security,
    start,
    voice,
)
from app.config import load_settings
from app.db.session import DatabaseManager
from app.logging_config import setup_logging
from app.middlewares.owner_guard import OwnerSecurityMiddleware
from app.security.locks import LockManager
from app.security.rate_limit import RateLimiter
from app.services.ai_provider import AIProvider
from app.services.analytics import AnalyticsService
from app.services.assistant import AssistantService
from app.services.backup_service import BackupService
from app.services.channel_service import ChannelService
from app.services.comment_service import CommentModerationService
from app.services.content_generator import ContentGeneratorService
from app.services.designer import DesignerService
from app.services.post_service import PostService
from app.services.research import InternetResearchService
from app.services.scheduler import NexusScheduler
from app.services.voice import VoiceService

logger = logging.getLogger(__name__)


async def main() -> None:
    settings = load_settings()
    setup_logging(settings.log_dir, settings.log_level)
    logger.info("Starting NEXUS AI MANAGER...")

    db = DatabaseManager(settings.database_url)
    await db.create_all_tables()

    redis_client: Redis | None = None
    storage: RedisStorage | MemoryStorage
    try:
        redis_client = Redis.from_url(settings.redis_url, decode_responses=True)
        await redis_client.ping()
        storage = RedisStorage(redis=redis_client)
        logger.info("Connected to Redis FSM & Lock store.")
    except Exception as exc:
        logger.warning("Redis unavailable (%s), falling back to MemoryStorage.", exc)
        redis_client = None
        storage = MemoryStorage()

    locks = LockManager(redis_client)
    rate_limiter = RateLimiter(redis_client, limit_per_minute=settings.rate_limit_per_minute)

    ai_provider = AIProvider(settings)
    content_gen = ContentGeneratorService(ai_provider)
    designer = DesignerService(settings, ai_provider)
    assistant_service = AssistantService(settings, ai_provider)
    voice_service = VoiceService(settings, ai_provider)
    research_service = InternetResearchService(settings, ai_provider)
    channel_service = ChannelService()
    post_service = PostService(locks, rate_limiter)
    analytics_service = AnalyticsService(settings)
    comment_service = CommentModerationService(ai_provider)
    backup_service = BackupService(settings)

    bot = Bot(
        token=settings.bot_token,
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )

    scheduler = NexusScheduler(
        settings=settings,
        db=db,
        bot=bot,
        post_service=post_service,
        channel_service=channel_service,
        analytics_service=analytics_service,
    )

    dp = Dispatcher(storage=storage)

    # Inject shared services into Aiogram workflow_data
    dp.workflow_data.update(
        {
            "settings": settings,
            "db": db,
            "locks": locks,
            "rate_limiter": rate_limiter,
            "ai_provider": ai_provider,
            "content_gen": content_gen,
            "designer": designer,
            "assistant": assistant_service,
            "voice_service": voice_service,
            "research_service": research_service,
            "channel_service": channel_service,
            "post_service": post_service,
            "analytics_service": analytics_service,
            "comment_service": comment_service,
            "backup_service": backup_service,
            "scheduler": scheduler,
        }
    )

    # Strict 2-Owner Security Middleware
    security_mw = OwnerSecurityMiddleware(settings, db, locks, rate_limiter)
    dp.message.outer_middleware(security_mw)
    dp.callback_query.outer_middleware(security_mw)

    # Register modular routers
    dp.include_routers(
        start.router,
        channels.router,
        posts.router,
        designer.router,
        research.router,
        voice.router,
        analytics.router,
        comments.router,
        automation.router,
        security.router,
        assistant.router,  # Keep assistant last so specific reply buttons match first
    )

    @dp.error()
    async def global_error_handler(event: ErrorEvent) -> None:
        logger.exception("Unhandled error in dispatcher: %s", event.exception)

    from sqlalchemy import select
    from app.db.models import Owner

    async with db.session() as session:
        for oid in settings.owner_ids:
            try:
                chat = await bot.get_chat(oid)
                full_name = " ".join(
                    p for p in (getattr(chat, "first_name", None), getattr(chat, "last_name", None)) if p
                ).strip() or getattr(chat, "full_name", None) or f"Owner {oid}"
                username = getattr(chat, "username", None)
            except Exception:
                full_name = f"Owner {oid}"
                username = None

            stmt = select(Owner).where(Owner.telegram_id == oid)
            existing = (await session.execute(stmt)).scalar_one_or_none()
            if existing is None:
                session.add(Owner(telegram_id=oid, full_name=full_name, username=username))
            else:
                if full_name and not full_name.startswith("Owner "):
                    existing.full_name = full_name
                if username:
                    existing.username = username

    await bot.set_my_commands(
        [
            BotCommand(command="start", description="Asosiy menyu va veb-ilovani ochish"),
            BotCommand(command="help", description="Barcha buyruqlar va namunalar ro'yxati"),
            BotCommand(command="hisobot", description="Kunlik statistika va grafik PNG olish"),
            BotCommand(command="post", description="Mavzu bo'yicha kanal postini yaratish"),
            BotCommand(command="kanal", description="Ulangan Telegram kanallarni ko'rish"),
            BotCommand(command="connect", description="Kanalni ulash (/connect @kanal)"),
            BotCommand(command="reja", description="Bugungi kunlik reja tuzish"),
            BotCommand(command="til", description="Bot va hisobot tilini tanlash (UZ/RU/EN)"),
        ]
    )

    scheduler.start()
    await scheduler.recover_pending_jobs()

    try:
        await dp.start_polling(bot, allowed_updates=dp.resolve_used_update_types())
    finally:
        logger.info("Shutting down NEXUS AI MANAGER...")
        scheduler.shutdown()
        if redis_client:
            await redis_client.aclose()
        await db.dispose()
        await bot.session.close()


if __name__ == "__main__":
    asyncio.run(main())
