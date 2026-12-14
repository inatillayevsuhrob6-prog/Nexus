from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.db.models import AIConversation, AIMemory, Owner
from app.security.auth import SecretCipher, contains_sensitive_data
from app.services.ai_provider import AIProvider


@dataclass
class AssistantReply:
    text: str
    requires_memory_consent: bool = False
    pending_memory_key: str | None = None
    pending_memory_value: str | None = None


class AssistantService:
    """Human-like personal AI assistant with strictly isolated per-owner memory & consent."""

    def __init__(self, settings: Settings, ai: AIProvider) -> None:
        self.settings = settings
        self.ai = ai
        self.cipher = SecretCipher(settings.data_encryption_key)

    async def get_owner_memories(self, session: AsyncSession, owner_id: int) -> list[AIMemory]:
        stmt = (
            select(AIMemory)
            .where(AIMemory.owner_id == owner_id, AIMemory.user_confirmed.is_(True))
            .order_by(desc(AIMemory.updated_at))
            .limit(15)
        )
        return list((await session.execute(stmt)).scalars().all())

    async def get_recent_history(
        self, session: AsyncSession, owner_id: int, limit: int = 16
    ) -> list[dict[str, str]]:
        stmt = (
            select(AIConversation)
            .where(AIConversation.owner_id == owner_id)
            .order_by(desc(AIConversation.created_at))
            .limit(limit)
        )
        rows = list((await session.execute(stmt)).scalars().all())
        rows.reverse()
        return [{"role": r.role, "content": r.content} for r in rows]

    async def save_memory_item(
        self,
        session: AsyncSession,
        *,
        owner_id: int,
        key: str,
        value: str,
        is_sensitive: bool,
        user_confirmed: bool,
    ) -> AIMemory:
        stored_value = self.cipher.encrypt(value) if is_sensitive else value
        stmt = select(AIMemory).where(
            AIMemory.owner_id == owner_id, AIMemory.memory_key == key
        )
        existing = (await session.execute(stmt)).scalar_one_or_none()
        if existing:
            existing.memory_value = stored_value
            existing.is_sensitive = is_sensitive
            existing.user_confirmed = user_confirmed
            await session.flush()
            return existing

        item = AIMemory(
            owner_id=owner_id,
            memory_key=key,
            memory_value=stored_value,
            is_sensitive=is_sensitive,
            user_confirmed=user_confirmed,
        )
        session.add(item)
        await session.flush()
        return item

    async def chat(
        self,
        session: AsyncSession,
        *,
        owner: Owner,
        user_message: str,
        message_type: str = "text",
    ) -> AssistantReply:
        # 1. Check if user message contains sensitive data before considering memory storage
        sensitive_detected = contains_sensitive_data(user_message)

        # 2. Persist incoming user turn (isolated by owner.id)
        session.add(
            AIConversation(
                owner_id=owner.id,
                role="user",
                message_type=message_type,
                content=user_message,
                language=owner.language,
            )
        )
        await session.flush()

        # 3. Build isolated owner context
        memories = await self.get_owner_memories(session, owner.id)
        memory_lines = []
        for m in memories:
            val = self.cipher.decrypt(m.memory_value) if m.is_sensitive else m.memory_value
            memory_lines.append(f"- {m.memory_key}: {val}")

        lang_instruction = {
            "uz": "Tabiiy, samimiy, aqlli va jonli o'zbek tilida javob ber.",
            "ru": "Отвечай естественно, тепло и профессионально на русском языке.",
            "en": "Respond naturally, warmly, and professionally in English.",
        }.get(owner.language, "Tabiiy, samimiy o'zbek tilida javob ber.")

        system_prompt = (
            f"Sen NEXUS AI MANAGER — {owner.full_name} ning shaxsiy AI yordamchisi va do'stona suhbatdoshisan.\n"
            f"Til qoidasi: {lang_instruction}\n"
            "Imkoniyatlaring: salomlashish, hol-ahvol so'rash, samimiy suhbat, hazil-mutoyiba, "
            "kunlik reja tuzish, maslahat berish, savollarga javob berish.\n"
            "Qoidalar:\n"
            "- Har doim kontekstni saqla.\n"
            "- Hech qachon boshqa OWNER ning ma'lumotlarini aralashtirma.\n"
            "- Agar foydalanuvchi maxfiy ma'lumot (parol, karta raqami, shaxsiy kod) aytsa, "
            "uni eslab qolishdan oldin albatta ruxsat so'ra.\n"
        )
        if memory_lines:
            system_prompt += "\nUshbu OWNER uchun tasdiqlangan xotira:\n" + "\n".join(memory_lines)

        history = await self.get_recent_history(session, owner.id, limit=14)
        reply_text = await self.ai.chat_completion(history, system_prompt=system_prompt)

        session.add(
            AIConversation(
                owner_id=owner.id,
                role="assistant",
                message_type="text",
                content=reply_text,
                language=owner.language,
            )
        )
        await session.flush()

        if sensitive_detected:
            return AssistantReply(
                text=reply_text,
                requires_memory_consent=True,
                pending_memory_key=f"note_{owner.id}",
                pending_memory_value=user_message,
            )

        return AssistantReply(text=reply_text)
