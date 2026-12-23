"""会话管理：列表、新建、重命名、删除、历史消息。所有操作都限定在当前用户自己的会话。"""
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..models import DEFAULT_CONVERSATION_TITLE, Conversation, Message, User
from ..schemas import (
    ConversationCreate,
    ConversationOut,
    ConversationUpdate,
    MessageOut,
)
from .models import DEFAULT_MODELS

router = APIRouter(prefix="/conversations", tags=["conversations"])

NOT_FOUND = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在")


def _owned_conversation(db: Session, user: User, conversation_id: str) -> Conversation:
    conversation = db.get(Conversation, conversation_id) if _looks_like_uuid(conversation_id) else None
    if conversation is None or conversation.user_id != user.id:
        # 他人会话、不存在的会话、非法 id 都返回相同的 404，不泄露是否存在
        raise NOT_FOUND
    return conversation


def _looks_like_uuid(value: str) -> bool:
    import uuid

    try:
        uuid.UUID(value)
    except (ValueError, AttributeError, TypeError):
        return False
    return True


@router.get("", response_model=list[ConversationOut])
def list_conversations(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[Conversation]:
    statement = (
        select(Conversation)
        .where(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc(), Conversation.created_at.desc())
    )
    return list(db.scalars(statement))


@router.post("", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Conversation:
    model = payload.model or DEFAULT_MODELS[0]["id"]
    conversation = Conversation(
        user_id=current_user.id, title=DEFAULT_CONVERSATION_TITLE, model=model
    )
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return conversation


@router.patch("/{conversation_id}", response_model=ConversationOut)
def rename_conversation(
    conversation_id: str,
    payload: ConversationUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Conversation:
    conversation = _owned_conversation(db, current_user, conversation_id)
    conversation.title = payload.title
    db.commit()
    db.refresh(conversation)
    return conversation


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    conversation = _owned_conversation(db, current_user, conversation_id)
    db.delete(conversation)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{conversation_id}/messages", response_model=list[MessageOut])
def list_messages(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Message]:
    conversation = _owned_conversation(db, current_user, conversation_id)
    # 排序键依次为：创建时间、会话内序号、消息 id。
    # 只按 created_at 排序时，同一秒创建的用户消息与助手消息顺序不确定，
    # 会导致打开历史会话时助手回复显示在提问之前，故引入 seq 保证稳定顺序。
    statement = (
        select(Message)
        .where(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc(), Message.seq.asc(), Message.id.asc())
    )
    return list(db.scalars(statement))
