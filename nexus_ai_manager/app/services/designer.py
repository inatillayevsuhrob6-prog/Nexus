from __future__ import annotations

import textwrap
import uuid
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from app.config import Settings
from app.services.ai_provider import AIProvider


class DesignerService:
    """AI image generation, design ideation, banners, and Pillow text overlay engine."""

    def __init__(self, settings: Settings, ai: AIProvider) -> None:
        self.settings = settings
        self.ai = ai

    async def brainstorm_design_idea(self, post_text: str, channel_topic: str = "General") -> str:
        prompt = (
            f"Kanal mavzusi: {channel_topic}\nPost matni:\n{post_text}\n\n"
            "Ushbu post uchun professional vizual dizayn g'oyasi, rang palitrasi, "
            "kompozitsiya va rasm generatsiya promptini o'zbek tilida taqdim et."
        )
        return await self.ai.chat_completion([{"role": "user", "content": prompt}])

    async def create_ai_image(
        self,
        *,
        idea_prompt: str,
        style: str = "minimalist editorial",
        channel_topic: str = "Technology",
    ) -> Path:
        english_prompt = await self.ai.chat_completion(
            [
                {
                    "role": "user",
                    "content": (
                        "Translate and expand this Telegram channel visual concept into a vivid, "
                        "clean, text-free commercial image generation prompt in English "
                        f"(style: {style}, channel topic: {channel_topic}):\n{idea_prompt}"
                    ),
                }
            ]
        )
        out_path = self.settings.media_dir / f"nexus_design_{uuid.uuid4().hex[:10]}.png"
        return await self.ai.generate_image(english_prompt, out_path)

    def _load_font(self, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
        candidate_paths = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
        ]
        for p in candidate_paths:
            if Path(p).exists():
                return ImageFont.truetype(p, size=size)
        return ImageFont.load_default()

    def overlay_text_on_image(
        self,
        source_path: Path,
        headline: str,
        subtext: str = "",
        brand_label: str = "NEXUS AI",
    ) -> Path:
        """Applies a dark gradient scrim and clean editorial typography onto an image."""
        img = Image.open(source_path).convert("RGBA")
        width, height = img.size

        # Bottom dark scrim for guaranteed WCAG contrast
        overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
        draw_overlay = ImageDraw.Draw(overlay)
        scrim_top = int(height * 0.45)
        for y in range(scrim_top, height):
            alpha = int(215 * ((y - scrim_top) / max(1, height - scrim_top)))
            draw_overlay.line([(0, y), (width, y)], fill=(12, 18, 32, alpha))

        img = Image.alpha_composite(img, overlay)
        draw = ImageDraw.Draw(img)

        pad_x = max(36, int(width * 0.06))
        title_font = self._load_font(max(28, int(width * 0.048)))
        sub_font = self._load_font(max(18, int(width * 0.026)))
        brand_font = self._load_font(max(16, int(width * 0.022)))

        wrapped_lines = textwrap.wrap(headline.strip(), width=26)[:4]
        line_h = max(36, int(width * 0.058))
        total_text_h = len(wrapped_lines) * line_h + (44 if subtext else 0)
        start_y = height - pad_x - total_text_h

        # Brand kicker
        if brand_label:
            draw.text((pad_x, start_y - 34), brand_label.upper(), font=brand_font, fill=(148, 197, 255, 255))

        curr_y = start_y
        for line in wrapped_lines:
            draw.text((pad_x, curr_y), line, font=title_font, fill=(255, 255, 255, 255))
            curr_y += line_h

        if subtext:
            sub_wrapped = textwrap.wrap(subtext.strip(), width=44)[:2]
            for sline in sub_wrapped:
                draw.text((pad_x, curr_y + 8), sline, font=sub_font, fill=(226, 232, 240, 235))
                curr_y += max(24, int(width * 0.032))

        out_path = self.settings.media_dir / f"nexus_card_{uuid.uuid4().hex[:10]}.png"
        img.convert("RGB").save(out_path, format="PNG", quality=95)
        return out_path
