from __future__ import annotations

import asyncio
import time
from redis.asyncio import Redis


class RateLimiter:
    """Sliding-window Redis rate limiter + Telegram Bot API outbound pacing."""

    def __init__(self, redis_client: Redis | None = None, limit_per_minute: int = 30) -> None:
        self.redis = redis_client
        self.limit_per_minute = limit_per_minute
        self._last_telegram_send: float = 0.0
        self._send_lock = asyncio.Lock()

    async def check_owner_rate_limit(self, telegram_id: int) -> bool:
        """Returns True if within limit, False if throttled."""
        if self.redis is None:
            return True
        bucket = int(time.time() // 60)
        key = f"nexus:ratelimit:{telegram_id}:{bucket}"
        count = await self.redis.incr(key)
        if count == 1:
            await self.redis.expire(key, 65)
        return count <= self.limit_per_minute

    async def throttle_telegram_api(self, min_interval_sec: float = 0.05) -> None:
        """Respects Telegram Bot API global rate limits (~20-30 req/s)."""
        async with self._send_lock:
            now = time.monotonic()
            elapsed = now - self._last_telegram_send
            if elapsed < min_interval_sec:
                await asyncio.sleep(min_interval_sec - elapsed)
            self._last_telegram_send = time.monotonic()
