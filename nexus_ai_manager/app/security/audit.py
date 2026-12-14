from __future__ import annotations

from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuditLog, SystemSetting


async def write_audit_log(
    session: AsyncSession,
    *,
    actor_telegram_id: int,
    action: str,
    owner_id: int | None = None,
    resource_type: str | None = None,
    resource_id: str | None = None,
    details: dict[str, Any] | None = None,
    status: str = "success",
) -> AuditLog:
    entry = AuditLog(
        actor_telegram_id=actor_telegram_id,
        owner_id=owner_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details=details or {},
        status=status,
    )
    session.add(entry)
    await session.flush()
    return entry


async def get_recent_audit_logs(session: AsyncSession, limit: int = 20) -> list[AuditLog]:
    stmt = select(AuditLog).order_by(desc(AuditLog.created_at)).limit(limit)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def is_global_stop_all(session: AsyncSession) -> bool:
    stmt = select(SystemSetting).where(SystemSetting.key == "global_stop_all")
    row = (await session.execute(stmt)).scalar_one_or_none()
    if not row:
        return False
    return bool(row.value.get("stopped", False))


async def set_global_stop_all(
    session: AsyncSession,
    *,
    stopped: bool,
    owner_id: int,
    reason: str = "",
) -> None:
    stmt = select(SystemSetting).where(SystemSetting.key == "global_stop_all")
    row = (await session.execute(stmt)).scalar_one_or_none()
    payload = {"stopped": stopped, "reason": reason}
    if row is None:
        row = SystemSetting(
            key="global_stop_all",
            value=payload,
            updated_by_owner_id=owner_id,
        )
        session.add(row)
    else:
        row.value = payload
        row.updated_by_owner_id = owner_id
    await session.flush()
