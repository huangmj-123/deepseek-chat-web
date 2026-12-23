"""模拟 DeepSeek 服务：与官方同路径、同格式的 ASGI 子应用。"""
import json

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

from ..config import get_settings
from .generator import MODELS, _answer_markdown, _last_user_text, _thinking_text, stream_chunks

mock_app = FastAPI(title="模拟 DeepSeek 服务", docs_url=None, redoc_url=None, openapi_url=None)


def _check_token(authorization: str | None) -> None:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="缺少 Bearer 令牌")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status_code=401, detail="令牌为空")


@mock_app.get("/models")
async def list_models(authorization: str | None = Header(default=None)):
    _check_token(authorization)
    return {"object": "list", "data": MODELS}


@mock_app.post("/chat/completions")
async def chat_completions(request: Request, authorization: str | None = Header(default=None)):
    _check_token(authorization)
    try:
        payload = await request.json()
    except (json.JSONDecodeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="请求体不是合法 JSON") from exc

    messages = payload.get("messages") or []
    if not isinstance(messages, list) or not messages:
        raise HTTPException(status_code=400, detail="messages 不能为空")

    question = _last_user_text(messages)
    if "[mock:500]" in question:
        raise HTTPException(status_code=500, detail="模拟的上游故障")

    declared_tools = payload.get("tools") or []
    if declared_tools and payload.get("web_search_options") is not None:
        raise HTTPException(status_code=400, detail="声明 web 工具时不能带 web_search_options")

    model = payload.get("model") or "deepseek-flash"
    settings = get_settings()

    if payload.get("stream"):
        return StreamingResponse(
            stream_chunks(payload, settings.mock_delay_ms),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    thinking_enabled = ((payload.get("thinking") or {}).get("type")) == "enabled"
    web_search = any(
        isinstance(t, dict) and t.get("type") == "deepseek_web_search" for t in declared_tools
    )
    message: dict = {
        "role": "assistant",
        "content": _answer_markdown(question, model, thinking_enabled, web_search),
    }
    if thinking_enabled:
        message["reasoning_content"] = _thinking_text(question)
    if (payload.get("title") or {}).get("enabled"):
        message["title"] = f"关于「{(question or '新对话').strip()[:12]}」的对话"
    return JSONResponse(
        {
            "id": "chatcmpl-mock",
            "object": "chat.completion",
            "model": model,
            "choices": [{"index": 0, "message": message, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 5, "completion_tokens": 20, "total_tokens": 25},
        }
    )
