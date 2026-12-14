from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.db.models import (
    AIConversation,
    AIMemory,
    AuditLog,
    Channel,
    ChannelSetting,
    Owner,
    Post,
    Reminder,
    SystemSetting,
)


class BackupService:
    """Creates PostgreSQL pg_dump backups and portable JSON snapshots."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.settings.backup_dir.mkdir(parents=True, exist_ok=True)

    async def create_json_backup(self, session: AsyncSession) -> Path:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        out_path = self.settings.backup_dir / f"nexus_snapshot_{stamp}.json"

        def _serialize(obj: Any) -> dict[str, Any]:
            data: dict[str, Any] = {}
            for col in obj.__table__.columns:
                val = getattr(obj, col.name)
                if isinstance(val, datetime):
                    val = val.isoformat()
                data[col.name] = val
            return data

        payload = {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "owners": [_serialize(r) for r in (await session.execute(select(Owner))).scalars().all()],
            "channels": [_serialize(r) for r in (await session.execute(select(Channel))).scalars().all()],
            "channel_settings": [_serialize(r) for r in (await session.execute(select(ChannelSetting))).scalars().all()],
            "posts": [_serialize(r) for r in (await session.execute(select(Post))).scalars().all()],
            "reminders": [_serialize(r) for r in (await session.execute(select(Reminder))).scalars().all()],
            "ai_memory": [_serialize(r) for r in (await session.execute(select(AIMemory))).scalars().all()],
            "ai_conversations": [_serialize(r) for r in (await session.execute(select(AIConversation))).scalars().all()],
            "audit_logs": [_serialize(r) for r in (await session.execute(select(AuditLog))).scalars().all()],
            "system_settings": [_serialize(r) for r in (await session.execute(select(SystemSetting))).scalars().all()],
        }
        out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        return out_path

    async def run_pg_dump(self) -> Path | None:
        parsed = urlparse(self.settings.sync_database_url.replace("+psycopg2", ""))
        if not parsed.hostname or not parsed.path:
            return None
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        dump_path = self.settings.backup_dir / f"nexus_pg_{stamp}.sql"
        db_name = parsed.path.lstrip("/")

        env = {"PGPASSWORD": parsed.password or ""}
        proc = await asyncio.create_subprocess_exec(
            "pg_dump",
            "-h",
            parsed.hostname,
            "-p",
            str(parsed.port or 5432),
            "-U",
            parsed.username or "postgres",
            "-d",
            db_name,
            "-f",
            str(dump_path),
            env=env,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        await proc.communicate()
        return dump_path if proc.returncode == 0 and dump_path.exists() else None
