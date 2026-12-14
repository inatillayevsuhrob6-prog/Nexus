from __future__ import annotations

import asyncio
import json
import logging
import re
import textwrap
from pathlib import Path
from typing import Any

from openai import AsyncOpenAI
from PIL import Image, ImageDraw, ImageFont

from app.config import Settings

logger = logging.getLogger(__name__)

PREFERRED_CHAT_MODELS = [
    "llama-3.3-70b-versatile",
    "meta-llama/llama-4-maverick-17b-128e-instruct",
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "openai/gpt-oss-120b",
    "qwen/qwen3-32b",
    "llama-3.1-8b-instant",
    "openai/gpt-oss-20b",
    "gemma2-9b-it",
]

NON_CHAT_RE = re.compile(r"whisper|guard|tts|orpheus|safeguard|embed|moderation|audio|playai", re.I)


class AIProviderError(Exception):
    """Raised when Groq AI fails or GROQ_API_KEY is not configured."""


class AIProvider:
    """Unified async Groq AI client with automatic model discovery and fallback."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        cleaned_key = (
            settings.groq_api_key.strip().strip("\"'") if settings.groq_api_key else None
        )
        self.groq_client: AsyncOpenAI | None = (
            AsyncOpenAI(
                api_key=cleaned_key,
                base_url=settings.groq_base_url,
            )
            if cleaned_key
            else None
        )
        self._discovered_chat_models: list[str] | None = None
        self._discovered_whisper_models: list[str] | None = None

    def _require_groq(self) -> AsyncOpenAI:
        if not self.groq_client:
            raise AIProviderError("GROQ_API_KEY sozlanmagan. .env faylida GROQ_API_KEY kiriting.")
        return self.groq_client

    async def _discover_models(self, force: bool = False) -> tuple[list[str], list[str]]:
        if not force and self._discovered_chat_models:
            return self._discovered_chat_models, self._discovered_whisper_models or [
                self.settings.groq_transcribe_model
            ]

        client = self._require_groq()
        try:
            models_resp = await client.models.list()
            all_ids = [m.id for m in models_resp.data if getattr(m, "id", None)]
            whisper_ids = [mid for mid in all_ids if "whisper" in mid.lower()]
            chat_raw = [mid for mid in all_ids if not NON_CHAT_RE.search(mid)]

            ordered: list[str] = []
            for pref in [self.settings.groq_chat_model, *PREFERRED_CHAT_MODELS]:
                if pref in chat_raw and pref not in ordered:
                    ordered.append(pref)
            for mid in chat_raw:
                if mid not in ordered:
                    ordered.append(mid)

            if ordered:
                self._discovered_chat_models = ordered
            if whisper_ids:
                self._discovered_whisper_models = whisper_ids
        except Exception as exc:
            logger.warning("Could not list Groq models automatically: %s", exc)

        chat_list = self._discovered_chat_models or [self.settings.groq_chat_model, *PREFERRED_CHAT_MODELS]
        whisper_list = self._discovered_whisper_models or [
            self.settings.groq_transcribe_model,
            "whisper-large-v3-turbo",
            "whisper-large-v3",
        ]
        return chat_list, whisper_list

    async def chat_completion(
        self,
        messages: list[dict[str, str]],
        *,
        system_prompt: str | None = None,
        json_mode: bool = False,
        max_tokens: int = 1800,
    ) -> str:
        client = self._require_groq()
        full_messages: list[dict[str, str]] = []
        if system_prompt:
            full_messages.append({"role": "system", "content": system_prompt})
        full_messages.extend(messages)

        chat_models, _ = await self._discover_models()
        candidates = list(dict.fromkeys([self.settings.groq_chat_model, *chat_models]))[:6]
        last_exc: Exception | None = None

        for model in candidates:
            kwargs: dict[str, Any] = {
                "model": model,
                "messages": full_messages,
                "max_tokens": max_tokens,
            }
            if json_mode:
                kwargs["response_format"] = {"type": "json_object"}

            try:
                resp = await client.chat.completions.create(**kwargs)
                raw = (resp.choices[0].message.content or "").strip()
                return re.sub(r"<think>[\s\S]*?</think>", "", raw, flags=re.I).strip()
            except Exception as exc:
                last_exc = exc
                msg = str(exc).lower()
                if json_mode and "response_format" in msg:
                    kwargs.pop("response_format", None)
                    try:
                        resp = await client.chat.completions.create(**kwargs)
                        raw = (resp.choices[0].message.content or "").strip()
                        return re.sub(r"<think>[\s\S]*?</think>", "", raw, flags=re.I).strip()
                    except Exception as inner_exc:
                        last_exc = inner_exc
                logger.warning("Groq model %s failed: %s", model, exc)
                if "401" in msg or "invalid_api_key" in msg:
                    break

        raise AIProviderError(f"Groq API xatosi: {last_exc}")

    async def generate_json(
        self,
        prompt: str,
        *,
        system_prompt: str,
    ) -> dict[str, Any]:
        raw = await self.chat_completion(
            [{"role": "user", "content": prompt}],
            system_prompt=system_prompt,
            json_mode=True,
        )
        cleaned = raw.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.strip("`")
            if cleaned.startswith("json"):
                cleaned = cleaned[4:].strip()
        return json.loads(cleaned)

    def _render_editorial_card(self, title: str, output_path: Path) -> Path:
        """Creates a crisp 1024x1024 gradient editorial card locally via Pillow."""
        width, height = 1024, 1024
        img = Image.new("RGB", (width, height), (15, 23, 42))
        draw = ImageDraw.Draw(img)

        for y in range(height):
            ratio = y / height
            r = int(15 + (30 - 15) * ratio)
            g = int(23 + (58 - 23) * ratio)
            b = int(42 + (138 - 42) * ratio)
            draw.line([(0, y), (width, y)], fill=(r, g, b))

        font_paths = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        ]
        font_title: ImageFont.FreeTypeFont | ImageFont.ImageFont = ImageFont.load_default()
        font_kicker: ImageFont.FreeTypeFont | ImageFont.ImageFont = ImageFont.load_default()
        for fp in font_paths:
            if Path(fp).exists():
                font_title = ImageFont.truetype(fp, size=48)
                font_kicker = ImageFont.truetype(fp, size=24)
                break

        draw.text((72, 110), "NEXUS AI DESIGNER", font=font_kicker, fill=(147, 197, 253))
        lines = textwrap.wrap(title.strip() or "NEXUS AI MANAGER", width=24)[:6]
        y_curr = 260
        for line in lines:
            draw.text((72, y_curr), line, font=font_title, fill=(255, 255, 255))
            y_curr += 72

        img.save(output_path, format="PNG", quality=95)
        return output_path

    async def generate_image(self, prompt: str, output_path: Path, size: str = "1024x1024") -> Path:
        del size
        output_path.parent.mkdir(parents=True, exist_ok=True)
        return await asyncio.to_thread(self._render_editorial_card, prompt, output_path)

    async def transcribe_audio(self, audio_path: Path, language: str | None = None) -> str:
        client = self._require_groq()
        _, whisper_models = await self._discover_models()
        last_exc: Exception | None = None
        for model in list(dict.fromkeys([self.settings.groq_transcribe_model, *whisper_models])):
            try:
                with audio_path.open("rb") as audio_file:
                    kwargs: dict[str, Any] = {
                        "model": model,
                        "file": audio_file,
                    }
                    if language:
                        kwargs["language"] = language
                    transcript = await client.audio.transcriptions.create(**kwargs)
                    return transcript.text.strip()
            except Exception as exc:
                last_exc = exc
                logger.warning("Groq whisper %s failed: %s", model, exc)
        raise AIProviderError(f"Groq Whisper xatosi: {last_exc}")

    async def synthesize_speech(self, text: str, output_path: Path) -> Path:
        del text, output_path
        raise AIProviderError("Groq yagona API kaliti rejimida matnli javob yuboriladi.")
