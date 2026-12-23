"""流式对话接口：调用 DeepSeek（或内置模拟服务），把流式返回翻译成自有 SSE 事件并落库。"""
import asyncio
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import SessionLocal, get_db
from ..deepseek.client import DeepSeekClient, UpstreamError
from ..deepseek.events import (
    Citations,
    ContentDelta,
    Done,
    ReasoningDelta,
    StreamEvent,
    Title,
    ToolEvent,
)
from ..deps import get_current_user
from ..models import DEFAULT_CONVERSATION_TITLE, Conversation, Message, User
from ..schemas import ChatIn
from ..sse import sse_event
from .models import DEFAULT_MODELS

router = APIRouter(tags=["chat"])

NOT_FOUND = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在")
UPSTREAM_UNAVAILABLE = HTTPException(
    status_code=status.HTTP_502_BAD_GATEWAY, detail="模型服务暂时不可用"
)


async def _available_model_ids() -> set[str]:
    settings = get_settings()
    client = DeepSeekClient(settings.effective_deepseek_base_url, settings.deepseek_api_key)
    try:
        models = await client.list_models()
    except UpstreamError:
        models = []
    if not models:
        models = DEFAULT_MODELS
    return {m["id"] for m in models}


def _history_for_upstream(conversation: Conversation, db: Session) -> list[dict]:
    statement = (
        select(Message)
        .where(Message.conversation_id == conversation.id)
        .order_by(Message.created_at.asc(), Message.id.asc())
    )
    return [{"role": m.role, "content": m.content} for m in db.scalars(statement) if m.content]


def _derive_title(upstream_title: str | None, first_user_text: str) -> str | None:
    if upstream_title and upstream_title.strip():
        return upstream_title.strip()[:200]
    text = " ".join((first_user_text or "").split())
    if text:
        return text[:20]
    return None


@router.post("/conversations/{conversation_id}/chat")
async def chat(
    conversation_id: str,
    payload: ChatIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    import uuid

    try:
        uuid.UUID(conversation_id)
    except (ValueError, TypeError):
        raise NOT_FOUND from None
    conversation = db.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != current_user.id:
        raise NOT_FOUND

    model_ids = await _available_model_ids()
    if payload.model not in model_ids:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="不支持的模型"
        )

    history = _history_for_upstream(conversation, db)
    is_first_message = not history

    # 同一轮的两条消息可能落在同一秒，因此给会话内每条消息一个递增序号，
    # 历史查询按 (created_at, seq, id) 排序时才能保证用户消息始终在助手回复之前。
    max_seq = db.scalar(
        select(func.max(Message.seq)).where(Message.conversation_id == conversation.id)
    )
    next_seq = (max_seq or 0) + 1

    user_message = Message(
        conversation_id=conversation.id,
        role="user",
        content=payload.content,
        model=payload.model,
        seq=next_seq,
    )
    assistant_message = Message(
        conversation_id=conversation.id,
        role="assistant",
        content="",
        model=payload.model,
        seq=next_seq + 1,
    )
    db.add(user_message)
    db.add(assistant_message)
    conversation.model = payload.model
    db.commit()
    db.refresh(user_message)
    db.refresh(assistant_message)

    upstream_messages = history + [{"role": "user", "content": payload.content}]

    settings = get_settings()
    client = DeepSeekClient(settings.effective_deepseek_base_url, settings.deepseek_api_key)
    upstream = client.stream_chat(
        messages=upstream_messages,
        model=payload.model,
        thinking=payload.thinking,
        web_search=payload.web_search,
        want_title=is_first_message,
    )

    state = {
        "content": [],
        "reasoning": [],
        "citations": [],
        "tool_calls": [],
        "title": None,
        "saved": False,
    }
    assistant_id = assistant_message.id
    user_message_id = user_message.id
    conversation_pk = conversation.id

    def persist() -> None:
        """把已生成的内容写回数据库。可重复调用，只生效一次。"""
        if state["saved"]:
            return
        state["saved"] = True
        session = SessionLocal()
        try:
            message = session.get(Message, assistant_id)
            conv = session.get(Conversation, conversation_pk)
            if message is not None:
                message.content = "".join(state["content"])
                message.reasoning_content = "".join(state["reasoning"]) or None
                message.citations = state["citations"] or None
                message.tool_calls = state["tool_calls"] or None
                message.model = payload.model
            if conv is not None:
                conv.model = payload.model
                if conv.title == DEFAULT_CONVERSATION_TITLE and is_first_message:
                    new_title = _derive_title(state["title"], payload.content)
                    if new_title:
                        conv.title = new_title
                from datetime import datetime, timezone

                conv.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)
            session.commit()
        finally:
            session.close()

    def translate(event: StreamEvent) -> list[str]:
        if isinstance(event, ReasoningDelta):
            state["reasoning"].append(event.text)
            return [sse_event("reasoning", {"delta": event.text})]
        if isinstance(event, ContentDelta):
            state["content"].append(event.text)
            return [sse_event("delta", {"content": event.text})]
        if isinstance(event, ToolEvent):
            entry = {
                "phase": event.phase,
                "kind": event.kind,
                "queries": event.queries,
                "url": event.url,
                "title": event.title,
                "sources": event.sources,
            }
            state["tool_calls"].append(entry)
            return [sse_event("tool", {k: v for k, v in entry.items() if v is not None})]
        if isinstance(event, Citations):
            state["citations"] = event.items
            return [sse_event("citations", {"items": event.items})]
        if isinstance(event, Title):
            state["title"] = event.text
            return [sse_event("title", {"title": event.text})]
        if isinstance(event, Done):
            return [
                sse_event(
                    "done",
                    {
                        "finish_reason": event.finish_reason,
                        "usage": event.usage,
                        "model": payload.model,
                    },
                )
            ]
        return []

    async def event_stream() -> AsyncIterator[str]:
        yield sse_event(
            "meta",
            {
                "conversation_id": conversation_pk,
                "user_message_id": user_message_id,
                "assistant_message_id": assistant_id,
                "model": payload.model,
            },
        )
        try:
            if first_event is not None:
                if isinstance(first_event, Done):
                    # 必须在把 done 发给前端之前完成落库，
                    # 否则前端收到 done 后立刻刷新会话列表，可能读到还没提交的标题，
                    # 把刚自动生成的标题覆盖回「新对话」
                    persist()
                for chunk in translate(first_event):
                    yield chunk
            async for event in upstream:
                if isinstance(event, Done):
                    persist()
                for chunk in translate(event):
                    yield chunk
        except UpstreamError as exc:
            detail = str(exc).strip() or "模型服务中断，请稍后重试"
            yield sse_event("error", {"message": detail})
        except asyncio.CancelledError:
            # 客户端断开（点击“停止”或关闭页面）：保存已生成内容后结束
            persist()
            raise
        finally:
            persist()

    # 在返回流式响应之前先取第一个上游事件：如果上游一开始就失败，直接回 502
    first_event: StreamEvent | None = None
    try:
        first_event = await upstream.__anext__()
    except StopAsyncIteration:
        first_event = None
    except UpstreamError as exc:
        persist()
        detail = str(exc).strip() or "模型服务暂时不可用"
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=detail
        ) from exc

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
