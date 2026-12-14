from __future__ import annotations

from dataclasses import dataclass

from app.db.models import Channel, ChannelSetting
from app.services.ai_provider import AIProvider


@dataclass
class ContentPreset:
    code: str
    label: str
    instruction: str


CONTENT_PRESETS: dict[str, ContentPreset] = {
    "professional": ContentPreset("professional", "💼 Professional post", "Ekspert va ishonchli tahliliy post yoz."),
    "motivational": ContentPreset("motivational", "🔥 Motivatsion post", "Ilhomlantiruvchi, kuchli va hayotiy motivatsion post yoz."),
    "ad": ContentPreset("ad", "📣 Reklama matni", "Sotuvchan (AIDA modeli asosida), aniq CTA tugmali reklama matni yoz."),
    "news": ContentPreset("news", "📰 Yangilik", "Tezkor, xolis va tushunarli yangilik formatida post yoz."),
    "educational": ContentPreset("educational", "🎓 Ta'limiy post", "Qadam-baqadam foydali bilim va amaliy misollar bilan ta'limiy post yoz."),
    "fact": ContentPreset("fact", "💡 Qiziqarli fakt", "Diqqatni tortuvchi sarlavha va hayratlanarli fakt asosida qisqa post yoz."),
}


class ContentGeneratorService:
    """AI Content Generator tailored per channel topic, writing style, and language."""

    def __init__(self, ai: AIProvider) -> None:
        self.ai = ai

    def _channel_context(self, channel: Channel | None, setting: ChannelSetting | None) -> str:
        if channel is None:
            return "Kanal mavzusi: Umumiy professional kanal. Uslub: Aniq, sifatli va tushunarli."
        topic = setting.topic if setting else "Umumiy"
        style = setting.writing_style if setting else "Professional va samimiy"
        lang = setting.language if setting else "uz"
        hashtags = setting.default_hashtags if setting and setting.default_hashtags else ""
        signature = setting.signature if setting and setting.signature else ""
        return (
            f"Kanal nomi: {channel.title}\n"
            f"Kanal mavzusi: {topic}\n"
            f"Yozish uslubi: {style}\n"
            f"Til: {lang}\n"
            f"Doimiy hashtaglar: {hashtags}\n"
            f"Kanal imzosi: {signature}"
        )

    async def generate_post(
        self,
        *,
        preset_code: str,
        topic_prompt: str,
        channel: Channel | None = None,
        setting: ChannelSetting | None = None,
        target_language: str = "uz",
    ) -> str:
        preset = CONTENT_PRESETS.get(preset_code, CONTENT_PRESETS["professional"])
        ctx = self._channel_context(channel, setting)

        system_prompt = (
            "Sen professional Telegram kanal muharririsan. "
            "Har doim Telegram HTML formatlash teglaridan (<b>, <i>) foydalan, "
            "lekin ortiqcha spam belgilaridan saqlan.\n"
            "MUHIM QOIDA: Postni hech qachon 'AI bilan' yoki 'Sun'iy intellekt yordamida' deb boshlama. "
            "Agar foydalanuvchi mavzusi AI haqida bo'lmasa, AI yoki texnologiyani aralashtirma — faqat berilgan mavzuning o'zini yorit. "
            "Matn oxirida mavzuga mos 3-5 ta hashtag qo'sh.\n\n"
            f"{ctx}"
        )
        user_prompt = (
            f"Topshiriq turi: {preset.instruction}\n"
            f"Mavzu: {topic_prompt}\n"
            f"Post tili: {target_language}\n"
            "Tuzilishi:\n"
            "1) Mavzuga mos jozibali sarlavha (qalin shriftda)\n"
            "2) Asosiy mazmunli qism (o'qilishi oson abzaslar)\n"
            "3) Xulosa yoki o'quvchiga savol\n"
            "4) Mavzuga mos hashtaglar"
        )
        return await self.ai.chat_completion(
            [{"role": "user", "content": user_prompt}],
            system_prompt=system_prompt,
        )

    async def generate_headlines(self, topic: str, count: int = 5) -> str:
        prompt = f"'{topic}' mavzusidagi Telegram post uchun {count} ta kuchli, CTR yuqori sarlavha variantini yoz."
        return await self.ai.chat_completion([{"role": "user", "content": prompt}])

    async def suggest_hashtags(self, text: str) -> str:
        prompt = f"Quyidagi Telegram post matni uchun eng mos 8 ta o'zbek va ingliz hashtaglarini tanla:\n\n{text}"
        return await self.ai.chat_completion([{"role": "user", "content": prompt}])

    async def proofread_and_edit(self, text: str) -> str:
        prompt = (
            "Quyidagi matnning imlo, tinish belgilari va uslubini tekshir, tahrirla va "
            "Telegram kanali uchun chiroyli, ravon ko'rinishga keltir:\n\n"
            f"{text}"
        )
        return await self.ai.chat_completion([{"role": "user", "content": prompt}])

    async def translate_post(self, text: str, target_lang: str) -> str:
        lang_names = {"uz": "O'zbek", "ru": "Rus", "en": "Ingliz"}
        lang_label = lang_names.get(target_lang, target_lang)
        prompt = (
            f"Quyidagi Telegram postini tabiiy va professional {lang_label} tiliga tarjima qil. "
            "HTML teglar va tuzilishni saqla:\n\n"
            f"{text}"
        )
        return await self.ai.chat_completion([{"role": "user", "content": prompt}])

    async def generate_weekly_content_plan(
        self,
        channel: Channel,
        setting: ChannelSetting | None,
        focus: str = "",
    ) -> str:
        ctx = self._channel_context(channel, setting)
        prompt = (
            f"{ctx}\n\n"
            f"Qo'shimcha yo'nalish: {focus or 'Kanalning asosiy strategiyasi'}\n"
            "Dushanbadan Yakshanbagacha (7 kunlik) batafsil kontent-reja va har bir kun uchun "
            "1 tadan tayyor qoralama post g'oyasi, sarlavha va tavsiya etilgan e'lon vaqtini tuz."
        )
        return await self.ai.chat_completion([{"role": "user", "content": prompt}], max_tokens=2500)
