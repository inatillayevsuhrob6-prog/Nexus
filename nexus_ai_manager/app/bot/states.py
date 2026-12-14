from __future__ import annotations

from aiogram.fsm.state import State, StatesGroup


class ChannelConnectState(StatesGroup):
    waiting_channel_identifier = State()
    waiting_topic = State()
    waiting_style = State()
    waiting_hashtags = State()


class PostCreateState(StatesGroup):
    choosing_channel = State()
    choosing_type = State()
    choosing_ai_preset = State()
    waiting_ai_topic = State()
    waiting_content = State()
    waiting_media = State()
    waiting_button_pair = State()
    waiting_edit_text = State()
    waiting_schedule_time = State()
    choosing_clone_channels = State()


class AssistantState(StatesGroup):
    chatting = State()
    waiting_memory_consent = State()


class DesignerState(StatesGroup):
    waiting_image_prompt = State()
    waiting_overlay_image = State()
    waiting_overlay_headline = State()
    waiting_overlay_subtext = State()


class ResearchState(StatesGroup):
    waiting_query = State()


class ReminderState(StatesGroup):
    waiting_title = State()
    waiting_time = State()


class CommentEditState(StatesGroup):
    waiting_custom_reply = State()
