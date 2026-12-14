# NEXUS AI MANAGER

**Professional AI-Powered Telegram Channel Management & Personal Assistant Ecosystem**

NEXUS AI MANAGER — bu faqat ikkita rasmiy OWNER uchun mo'ljallangan, ko'p kanalli Telegram boshqaruvi, AI kontent generatori, AI dizayner, shaxsiy suhbatdosh, ovozli boshqaruv, izohlar moderatsiyasi, internet-tadqiqot agenti va avtomatik hisobotlarni birlashtirgan to'liq production-ready tizim.

---

## Asosiy Arxitektura va Texnologiyalar

- **Python 3.12+** va **Aiogram 3** (async FSM + Router + Middleware)
- **PostgreSQL 16** + **SQLAlchemy 2 (asyncpg)** + **Alembic** migratsiyalari (13 ta jadval)
- **Redis 7** (FSM holatlari, tarqatilgan qulflar `LockManager`, rate limiting, anti-replay)
- **APScheduler** (`SQLAlchemyJobStore`, `Asia/Tashkent` vaqt mintaqasi — server qayta yoqilganda ham vazifalar saqlanadi)
- **AI Provayder**:
  - **Groq** (`llama-3.3-70b-versatile`, `whisper-large-v3-turbo`) — barcha AI funksiyalar uchun yagona `GROQ_API_KEY`
- **Web App Integratsiya**: Botdagi `🌐 ILOVANI OCHISH` tugmasi (`WEB_APP_URL`) orqali saytdan ham to'g'ridan-to'g'ri AI bilan suhbatlashish imkoniyati
- **Internet Research**: `duckduckgo-search` (bepul) yoki `Tavily API` (`.env` orqali)
- **Dizayn & Grafika**: Pillow matn joylashtirish + Matplotlib statistik grafiklar
- **Docker & Docker Compose**

---

## Xavfsizlik Kafolatlari

1. **Qat'iy 2-OWNER nazorati**: Faqat `.env` dagi `OWNER_ID_1` va `OWNER_ID_2` botdan foydalana oladi. Barcha begona urinishlar `audit_logs` ga yoziladi va bloklanadi.
2. **Majburiy tasdiqlash qoidasi**: AI tayyorlagan hech bir post yoki izoh javobi OWNER tasdig'isiz (`[✅ TASDIQLASH]`) kanalga chiqmaydi.
3. **Race condition himoyasi**: Ikkala OWNER bir postni bir vaqtda tasdiqlaganda Redis qulfi + PostgreSQL `SELECT ... FOR UPDATE` + `UniqueConstraint(post_id, decision)` takroriy joylashning oldini oladi.
4. **STOP ALL**: Bir tugma orqali barcha rejalashtirilgan avtomatik postlar va tashqi harakatlarni to'xtatish.
5. **Ajratilgan Xotira**: Har bir OWNER uchun AI suhbat tarixi va xotira alohida saqlanadi; maxfiy ma'lumotlar ruxsatsiz saqlanmaydi.

---

## Telegram Bot API Cheklovlari (Muhim!)

- **Kanal yaratish**: Telegram Bot API orqali bot mustaqil kanal yarata olmaydi. Kanalni Telegram ilovasida ochib, botni administrator qiling — bot `my_chat_member` orqali avtomatik aniqlaydi.
- **Ko'rishlar (Views) statistikasi**: Telegram Bot API post ko'rishlari (`views`) va `forwards` sonini to'g'ridan-to'g'ri bermaydi. Tizim buni soxta raqamlar bilan to'ldirmaydi va hisobotlarda aniq belgilab ko'rsatadi.

---

## O'rnatish va Ishga Tushirish (Docker Compose)

1. Muhit o'zgaruvchilarini sozlang:
   ```bash
   cp .env.example .env
   nano .env
   ```
   `.env` ichida `BOT_TOKEN`, `OWNER_ID_1`, `OWNER_ID_2`, `WEB_APP_URL`, `POSTGRES_PASSWORD` va `GROQ_API_KEY` kalitingizni kiriting.

2. Docker Compose orqali ishga tushiring:
   ```bash
   docker compose up -d --build
   ```

3. Loglarni tekshirish:
   ```bash
   docker compose logs -f bot
   ```

## Lokal (Docker-siz) Ishga Tushirish

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
alembic upgrade head
python -m app.main
```

## Testlarni Ishga Tushirish

```bash
pytest -v
```

## Backup va Restore

```bash
chmod +x scripts/backup.sh scripts/restore.sh
./scripts/backup.sh
./scripts/restore.sh ./backups/nexus_backup_YYYYMMDD_HHMMSS.sql.gz
```
