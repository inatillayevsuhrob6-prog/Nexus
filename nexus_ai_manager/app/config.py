from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded exclusively from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Telegram Bot & 2-Owner Access Control
    bot_token: str = Field(..., min_length=10, description="Telegram Bot API token")
    owner_id_1: int = Field(..., gt=0, description="Primary Owner Telegram User ID")
    owner_id_2: int = Field(..., gt=0, description="Secondary Owner Telegram User ID")
    web_app_url: str = Field(
        default="https://ais-pre-bafw4hdja7hzq4xgrto54i-881705901240.asia-east1.run.app",
        description="HTTPS URL for the 'ILOVANI OCHISH' Web App button",
    )

    # Database
    database_url: str = Field(
        default="postgresql+asyncpg://nexus_user:nexus_pass@localhost:5432/nexus_ai_manager"
    )
    sync_database_url: str = Field(
        default="postgresql+psycopg2://nexus_user:nexus_pass@localhost:5432/nexus_ai_manager"
    )

    # Redis
    redis_url: str = Field(default="redis://localhost:6379/0")

    # Single Groq AI Provider (Chat, Content, Comments, Research, Voice Whisper)
    ai_provider: Literal["groq"] = Field(default="groq")
    groq_api_key: str | None = Field(default=None)
    groq_base_url: str = Field(default="https://api.groq.com/openai/v1")
    groq_chat_model: str = Field(default="llama-3.3-70b-versatile")
    groq_transcribe_model: str = Field(default="whisper-large-v3-turbo")

    # Internet Research
    search_provider: Literal["duckduckgo", "tavily"] = Field(default="duckduckgo")
    tavily_api_key: str | None = Field(default=None)

    # Scheduler & Localization
    timezone: str = Field(default="Asia/Tashkent")
    morning_greeting_hour: int = Field(default=7, ge=0, le=23)
    morning_greeting_minute: int = Field(default=0, ge=0, le=59)
    daily_report_hour: int = Field(default=21, ge=0, le=23)
    daily_report_minute: int = Field(default=0, ge=0, le=59)
    weekly_report_day: str = Field(default="sun")
    weekly_report_hour: int = Field(default=20, ge=0, le=23)
    weekly_report_minute: int = Field(default=0, ge=0, le=59)

    # Security & Storage
    data_encryption_key: str | None = Field(default=None)
    rate_limit_per_minute: int = Field(default=30, ge=5, le=300)
    duplicate_command_ttl_sec: int = Field(default=3, ge=1, le=30)
    backup_dir: Path = Field(default=Path("./backups"))
    log_dir: Path = Field(default=Path("./logs"))
    media_dir: Path = Field(default=Path("./media"))
    log_level: str = Field(default="INFO")
    environment: str = Field(default="production")

    @field_validator("owner_id_2")
    @classmethod
    def owners_must_be_distinct(cls, v: int, info) -> int:
        owner_1 = info.data.get("owner_id_1")
        if owner_1 is not None and v == owner_1:
            raise ValueError("OWNER_ID_1 va OWNER_ID_2 har xil Telegram ID bo'lishi shart.")
        return v

    @property
    def owner_ids(self) -> tuple[int, int]:
        return (self.owner_id_1, self.owner_id_2)

    def ensure_directories(self) -> None:
        self.backup_dir.mkdir(parents=True, exist_ok=True)
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self.media_dir.mkdir(parents=True, exist_ok=True)


def load_settings() -> Settings:
    settings = Settings()  # type: ignore[call-arg]
    settings.ensure_directories()
    return settings
