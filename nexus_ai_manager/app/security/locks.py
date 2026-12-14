from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

from redis.asyncio import Redis


class DistributedLockError(Exception):
    """Raised when a critical action lock cannot be acquired."""


class LockManager:
    """Redis-backed distributed locks & idempotency guard for race-condition protection."""

    def __init__(self, redis_client: Redis | None = None) -> None:
        self.redis = redis_client

    @asynccontextmanager
    async def acquire(self, key: str, ttl_seconds: int = 15) -> AsyncIterator[bool]:
        if self.redis is None:
            yield True
            return

        lock_key = f"nexus:lock:{key}"
        acquired = await self.redis.set(lock_key, "1", nx=True, ex=ttl_seconds)
        if not acquired:
            yield False
            return
        try:
            yield True
        finally:
            try:
                await self.redis.delete(lock_key)
            except Exception:
                pass

    async def is_duplicate_command(self, owner_id: int, fingerprint: str, ttl_seconds: int = 3) -> bool:
        """Prevents accidental double-taps or replayed identical commands within TTL."""
        if self.redis is None:
            return False
        dedup_key = f"nexus:dedup:{owner_id}:{fingerprint}"
        was_set = await self.redis.set(dedup_key, "1", nx=True, ex=ttl_seconds)
        return not bool(was_set)
