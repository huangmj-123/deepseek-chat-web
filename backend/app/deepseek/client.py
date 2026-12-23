"""DeepSeek 客户端：按官方文档的 OpenAI 兼容接口发请求，并把流式返回翻译成内部事件。

官方文档核对（api-docs.deepseek.com，2026-12）：
- POST {base_url}/chat/completions，stream=true 时返回 `data: {json}` 行，以 `data: [DONE]` 结束。
- 思考模式：请求体 {"thinking": {"type": "enabled" | "disabled"}}，思考内容在 delta.reasoning_content。
- 联网搜索：请求体 {"tools": [{"type": "deepseek_web_search"}, {"type": "deepseek_read_url"}]}；
  进度在 choices[0].server_tool_event（step_reasoning_done / call_started / call_completed）；
  完整的 server_tool_calls 与 annotations（url_citation）在最后一个数据块的 delta 中。
- 会话标题：请求体 {"title": {"enabled": true}}，标题在最后一块的 delta.title。
- GET /models 返回可用模型列表。
"""
from collections.abc import AsyncIterator

import httpx

from .events import Citations, ContentDelta, Done, ReasoningDelta, StreamEvent, Title, ToolEvent

MAX_CONTEXT_MESSAGES = 20


class UpstreamError(Exception):
    """上游模型服务不可用或返回了无法解析的内容。

    异常消息优先取上游返回的 error.message，让使用者能看到真实原因
    （例如官方 API 的“deepseek-v4-pro 不支持联网搜索，请改用 deepseek-flash”），
    而不是一句没有信息量的“模型服务暂时不可用”。
    """


def extract_error_message(status_code: int, body: bytes) -> str:
    """从上游错误响应体中提取可读的 error.message，取不到时退回状态码描述。"""
    import json

    try:
        data = json.loads(body.decode("utf-8", errors="replace"))
    except (ValueError, AttributeError):
        return f"模型服务返回 {status_code}"
    error = data.get("error")
    if isinstance(error, dict):
        message = error.get("message")
        if isinstance(message, str) and message.strip():
            return message.strip()
    return f"模型服务返回 {status_code}"


class DeepSeekClient:
    def __init__(self, base_url: str, api_key: str = ""):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key or 'mock-key'}",
            "Content-Type": "application/json",
        }

    async def list_models(self) -> list[dict]:
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(15.0)) as client:
                response = await client.get(f"{self.base_url}/models", headers=self._headers())
        except httpx.HTTPError as exc:
            raise UpstreamError(f"无法连接模型服务：{exc}") from exc
        if response.status_code >= 400:
            raise UpstreamError(extract_error_message(response.status_code, response.content))
        try:
            payload = response.json()
            items = payload.get("data", [])
        except ValueError as exc:
            raise UpstreamError("模型服务返回了无法解析的内容") from exc
        result: list[dict] = []
        for item in items:
            model_id = item.get("id")
            if not model_id:
                continue
            result.append({"id": model_id, "name": item.get("name") or model_id})
        return result

    def build_payload(
        self,
        messages: list[dict],
        model: str,
        thinking: bool,
        web_search: bool,
        want_title: bool,
    ) -> dict:
        trimmed = messages[-MAX_CONTEXT_MESSAGES:]
        payload: dict = {
            "model": model,
            "messages": [{"role": m["role"], "content": m["content"]} for m in trimmed],
            "stream": True,
            "thinking": {"type": "enabled" if thinking else "disabled"},
        }
        if web_search:
            payload["tools"] = [
                {"type": "deepseek_web_search"},
                {"type": "deepseek_read_url"},
            ]
        if want_title:
            payload["title"] = {"enabled": True}
        return payload

    async def stream_chat(
        self,
        messages: list[dict],
        model: str,
        thinking: bool,
        web_search: bool,
        want_title: bool,
    ) -> AsyncIterator[StreamEvent]:
        payload = self.build_payload(messages, model, thinking, web_search, want_title)
        timeout = httpx.Timeout(15.0, read=300.0)
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                async with client.stream(
                    "POST",
                    f"{self.base_url}/chat/completions",
                    headers=self._headers(),
                    json=payload,
                ) as response:
                    if response.status_code >= 400:
                        body = await response.aread()
                        raise UpstreamError(extract_error_message(response.status_code, body))
                    async for event in self._parse_stream(response):
                        yield event
        except UpstreamError:
            raise
        except httpx.HTTPError as exc:
            raise UpstreamError(f"模型服务连接中断：{exc}") from exc

    async def _parse_stream(self, response: httpx.Response) -> AsyncIterator[StreamEvent]:
        async for line in response.aiter_lines():
            if not line or not line.startswith("data:"):
                continue
            raw = line[len("data:") :].strip()
            if raw == "[DONE]":
                return
            try:
                chunk = json_loads(raw)
            except ValueError as exc:
                raise UpstreamError("模型服务返回了无法解析的流式数据") from exc
            for event in parse_chunk(chunk):
                yield event


def json_loads(raw: str) -> dict:
    import json

    return json.loads(raw)


def parse_chunk(chunk: dict) -> list[StreamEvent]:
    """把一个流式数据块翻译成零个或多个内部事件。单独成函数，便于测试。"""
    events: list[StreamEvent] = []
    choices = chunk.get("choices") or []
    if not choices:
        return events
    choice = choices[0]
    delta = choice.get("delta") or {}

    reasoning = delta.get("reasoning_content")
    if reasoning:
        events.append(ReasoningDelta(reasoning))

    content = delta.get("content")
    if content:
        events.append(ContentDelta(content))

    tool_event = choice.get("server_tool_event")
    if isinstance(tool_event, dict):
        parsed = _parse_tool_event(tool_event)
        if parsed is not None:
            events.append(parsed)

    annotations = delta.get("annotations")
    if annotations:
        items = []
        for item in annotations:
            citation = item.get("url_citation") or item
            if not isinstance(citation, dict) or not citation.get("url"):
                continue
            items.append(
                {
                    "url": citation.get("url"),
                    "title": citation.get("title") or citation.get("url"),
                    "start_index": citation.get("start_index"),
                    "end_index": citation.get("end_index"),
                }
            )
        if items:
            events.append(Citations(items))

    title = delta.get("title")
    if title:
        events.append(Title(str(title)))

    finish_reason = choice.get("finish_reason")
    if finish_reason:
        events.append(Done(finish_reason=str(finish_reason), usage=chunk.get("usage") or {}))

    return events


def _parse_tool_event(raw: dict) -> ToolEvent | None:
    event_type = raw.get("type")
    call = raw.get("call") or {}
    kind = call.get("kind") or "search"
    action = call.get("action") or {}
    if event_type == "call_started":
        return ToolEvent(
            phase="started",
            kind=kind,
            queries=action.get("queries"),
            url=action.get("url"),
        )
    if event_type == "call_completed":
        page = call.get("page") or {}
        return ToolEvent(
            phase="completed",
            kind=kind,
            sources=call.get("sources"),
            url=page.get("url") or action.get("url"),
            title=page.get("title"),
        )
    return None
