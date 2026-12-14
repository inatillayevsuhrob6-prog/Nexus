from __future__ import annotations

import re
from cryptography.fernet import Fernet, InvalidToken


_SENSITIVE_PATTERNS = (
    re.compile(r"\b\d{16}\b"),  # Card numbers
    re.compile(r"\b(?:parol|password|pin|kod|secret|token|passport|seriya)\b", re.IGNORECASE),
    re.compile(r"\bsk-[A-Za-z0-9_-]{12,}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{15,}\b"),
)


def is_owner_id(telegram_id: int | None, owner_ids: tuple[int, int]) -> bool:
    """Strict 2-owner authorization check."""
    if telegram_id is None:
        return False
    return telegram_id in owner_ids


def contains_sensitive_data(text: str) -> bool:
    """Detects potentially sensitive info (passwords, cards, tokens) before memory storage."""
    return any(pattern.search(text) for pattern in _SENSITIVE_PATTERNS)


class SecretCipher:
    """Optional Fernet encryption helper for sensitive user-approved memory items."""

    def __init__(self, key: str | None) -> None:
        self._fernet: Fernet | None = None
        if key:
            self._fernet = Fernet(key.encode("utf-8"))

    def encrypt(self, plaintext: str) -> str:
        if not self._fernet:
            return plaintext
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    def decrypt(self, ciphertext: str) -> str:
        if not self._fernet:
            return ciphertext
        try:
            return self._fernet.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
        except InvalidToken:
            return ciphertext
