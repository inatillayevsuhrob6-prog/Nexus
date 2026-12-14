from __future__ import annotations

import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.config import Settings
from app.services.ai_provider import AIProvider


@dataclass
class VoiceIntent:
    intent: str  # create_post | schedule_post | create_reminder | research | chat | stop_all
    requires_confirmation: bool
    summary: str
    topic: str | None = None
    scheduled_time_iso: str | None = None
    channel_hint: str | None = None
    raw_transcript: str = ""


class VoiceService:
    """Handles STT transcription, intent extraction, confirmation flags, and TTS replies."""

    def __init__(self, settings: Settings, ai: AIProvider) -> None:
        self.settings = settings
        self.ai = ai

    async def transcribe(self, audio_path: Path, language: str | None = None) -> str:
        return await self.ai.transcribe_audio(audio_path, language=language)

    async def text_to_voice(self, text: str) -> Path:
        out_path = self.settings.media_dir / f"tts_{uuid.uuid4().hex[:10]}.ogg"
        return await self.ai.synthesize_speech(text, out_path)

    async def parse_command_intent(
        self, transcript: str, current_time_iso: str
    ) -> VoiceIntent:
        system_prompt = (
            "Sen ovozli buyruqlarni tushunadigan intent-parser san. "
            "Faqat JSON qaytar.\n"
            "Maydonlar:\n"
            '- "intent": "create_post" | "schedule_post" | "create_reminder" | "research" | "stop_all" | "chat"\n'
            '- "requires_confirmation": boolean (rejalashtirilgan post, stop_all yoki kanalga ta\'sir qiluvchi muhim buyruqlarda true)\n'
            '- "summary": o\'zbekcha qisqa izoh\n'
            '- "topic": post yoki eslatma mavzusi (agar bor bo\'lsa)\n'
            '- "scheduled_time_iso": ISO-8601 vaqt (masalan 2026-12-13T18:00:00+05:00) yoki null\n'
            '- "channel_hint": kanal nomi yoki null'
        )
        prompt = f"Joriy Toshkent vaqti: {current_time_iso}\nOvozli buyruq matni: {transcript}"
        try:
            data: dict[str, Any] = await self.ai.generate_json(prompt, system_prompt=system_prompt)
            intent = str(data.get("intent", "chat"))
            requires_conf = bool(data.get("requires_confirmation", intent in {"schedule_post", "stop_all", "create_post"}))
            return VoiceIntent(
                intent=intent,
                requires_confirmation=requires_conf,
                summary=str(data.get("summary") or transcript),
                topic=data.get("topic"),
                scheduled_time_iso=data.get("scheduled_time_iso"),
                channel_hint=data.get("channel_hint"),
                raw_transcript=transcript,
            )
        except Exception:
            return VoiceIntent(
                intent="chat",
                requires_confirmation=False,
                summary=transcript,
                raw_transcript=transcript,
            )
