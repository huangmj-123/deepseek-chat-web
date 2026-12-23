"""Pydantic 请求/响应模型与参数校验。"""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

USERNAME_PATTERN = r"^[A-Za-z0-9_]{3,32}$"


class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("username")
    @classmethod
    def _check_username(cls, value: str) -> str:
        value = value.strip()
        import re

        if not re.match(USERNAME_PATTERN, value):
            raise ValueError("用户名只能包含字母、数字和下划线，长度 3-32 位")
        return value


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=32)
    password: str = Field(min_length=1, max_length=128)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str


class ModelOut(BaseModel):
    id: str
    name: str


class ModelsOut(BaseModel):
    models: list[ModelOut]


class ConversationCreate(BaseModel):
    model: str | None = None


class ConversationUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=200)

    @field_validator("title")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("标题不能为空")
        return value


class ConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    model: str
    created_at: datetime
    updated_at: datetime


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    role: str
    content: str
    reasoning_content: str | None = None
    citations: list | None = None
    tool_calls: list | None = None
    model: str | None = None
    seq: int = 0
    created_at: datetime


class ChatIn(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    model: str = Field(min_length=1, max_length=64)
    thinking: bool = False
    web_search: bool = False

    @field_validator("content")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("消息内容不能为空")
        return value
