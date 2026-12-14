from __future__ import annotations

from aiogram import Bot
from aiogram.enums import ChatMemberStatus
from aiogram.types import ChatMemberAdministrator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Channel, ChannelSetting


TELEGRAM_CHANNEL_CREATION_GUIDE = (
    "ℹ️ <b>Telegram Bot API cheklovi haqida eslatma:</b>\n"
    "Telegram Bot API qoidalariga ko'ra botlar mustaqil ravishda yangi kanal yarata olmaydi.\n\n"
    "<b>Kanal ulash tartibi:</b>\n"
    "1️⃣ Telegram ilovasida yangi kanal yarating (yoki mavjud kanalni oching).\n"
    "2️⃣ Kanal sozlamalari → <i>Administratorlar</i> → <i>Administrator qo'shish</i> ga kiring.\n"
    "3️⃣ Ushbu botni toping va quyidagi huquqlar bilan admin qiling:\n"
    "   • Xabar joylash (Post messages)\n"
    "   • Xabarlarni tahrirlash (Edit messages)\n"
    "   • Xabarlarni o'chirish (Delete messages)\n"
    "   • Xabarlarni pin qilish (Pin messages)\n"
    "4️⃣ Bot kanalni avtomatik aniqlaydi va boshqaruv paneliga qo'shadi! "
    "Yoki kanal @username / ID sini yuborib qo'lda tekshirishingiz mumkin."
)


class ChannelService:
    """Manages unlimited connected Telegram channels and their admin permissions."""

    async def sync_channel_from_telegram(
        self,
        session: AsyncSession,
        bot: Bot,
        chat_id_or_username: int | str,
        owner_id: int | None = None,
    ) -> Channel:
        chat = await bot.get_chat(chat_id_or_username)
        me = await bot.get_me()
        member = await bot.get_chat_member(chat.id, me.id)

        bot_is_admin = member.status in (ChatMemberStatus.ADMINISTRATOR, ChatMemberStatus.CREATOR)
        can_post = False
        can_edit = False
        can_delete = False
        can_pin = False
        can_manage = False

        if isinstance(member, ChatMemberAdministrator):
            can_post = bool(member.can_post_messages)
            can_edit = bool(member.can_edit_messages)
            can_delete = bool(member.can_delete_messages)
            can_pin = bool(member.can_pin_messages)
            can_manage = bool(member.can_manage_chat)
        elif member.status == ChatMemberStatus.CREATOR:
            can_post = can_edit = can_delete = can_pin = can_manage = True

        try:
            sub_count = await bot.get_chat_member_count(chat.id)
        except Exception:
            sub_count = 0

        stmt = select(Channel).where(Channel.telegram_chat_id == chat.id)
        channel = (await session.execute(stmt)).scalar_one_or_none()
        if channel is None:
            channel = Channel(
                telegram_chat_id=chat.id,
                title=chat.title or str(chat.id),
                username=chat.username,
                invite_link=chat.invite_link,
                is_connected=bot_is_admin,
                bot_is_admin=bot_is_admin,
                can_post_messages=can_post,
                can_edit_messages=can_edit,
                can_delete_messages=can_delete,
                can_pin_messages=can_pin,
                can_manage_chat=can_manage,
                discussion_chat_id=chat.linked_chat_id,
                subscriber_count=sub_count,
                connected_by_owner_id=owner_id,
            )
            session.add(channel)
            await session.flush()

            setting = ChannelSetting(channel_id=channel.id)
            session.add(setting)
            await session.flush()
        else:
            channel.title = chat.title or channel.title
            channel.username = chat.username
            channel.invite_link = chat.invite_link or channel.invite_link
            channel.bot_is_admin = bot_is_admin
            channel.is_connected = bot_is_admin
            channel.can_post_messages = can_post
            channel.can_edit_messages = can_edit
            channel.can_delete_messages = can_delete
            channel.can_pin_messages = can_pin
            channel.can_manage_chat = can_manage
            channel.discussion_chat_id = chat.linked_chat_id
            channel.subscriber_count = sub_count
            await session.flush()

        return channel

    async def list_channels(self, session: AsyncSession, only_connected: bool = False) -> list[Channel]:
        stmt = select(Channel).order_by(Channel.id.asc())
        if only_connected:
            stmt = stmt.where(Channel.is_connected.is_(True))
        return list((await session.execute(stmt)).scalars().all())

    async def get_channel(self, session: AsyncSession, channel_id: int) -> Channel | None:
        return await session.get(Channel, channel_id)

    async def get_channel_setting(self, session: AsyncSession, channel_id: int) -> ChannelSetting | None:
        stmt = select(ChannelSetting).where(ChannelSetting.channel_id == channel_id)
        return (await session.execute(stmt)).scalar_one_or_none()

    async def disconnect_channel(self, session: AsyncSession, channel_id: int) -> Channel | None:
        channel = await session.get(Channel, channel_id)
        if channel:
            channel.is_connected = False
            await session.flush()
        return channel

    async def reconnect_channel(self, session: AsyncSession, bot: Bot, channel_id: int) -> Channel | None:
        channel = await session.get(Channel, channel_id)
        if not channel:
            return None
        return await self.sync_channel_from_telegram(session, bot, channel.telegram_chat_id)

    @staticmethod
    def format_permissions_summary(channel: Channel) -> str:
        def mark(flag: bool) -> str:
            return "✅" if flag else "❌"

        return (
            f"📢 <b>{channel.title}</b>\n"
            f"🆔 Chat ID: <code>{channel.telegram_chat_id}</code>\n"
            f"👥 Obunachilar: <b>{channel.subscriber_count:,}</b>\n"
            f"🔌 Holat: {'🟢 Ulangan' if channel.is_connected else '🔴 Uzilgan'}\n"
            f"💬 Muhokama guruhi: <code>{channel.discussion_chat_id or 'Bog‘lanmagan'}</code>\n\n"
            f"<b>Admin huquqlari:</b>\n"
            f"{mark(channel.bot_is_admin)} Bot administrator\n"
            f"{mark(channel.can_post_messages)} Post joylash\n"
            f"{mark(channel.can_edit_messages)} Tahrirlash\n"
            f"{mark(channel.can_delete_messages)} O'chirish\n"
            f"{mark(channel.can_pin_messages)} Pin qilish"
        )
