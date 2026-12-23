"""模拟 DeepSeek 的内容生成：按官方接口格式产出可预期的流式数据块。

这里的回复内容、思考过程、搜索步骤与来源都是**模拟数据**，不来自真实模型，也不访问
真实互联网。它严格按 DeepSeek 官方的流式格式输出，因此后端的解析、持久化与前端渲染
走的是与真实 API 完全相同的代码路径。
"""
import asyncio
import json
import time
import uuid

MODELS = [
    {
        "id": "deepseek-flash",
        "object": "model",
        "owned_by": "deepseek",
        "name": "DeepSeek-V4.1-Flash",
        "context_window": 1048576,
        "max_output_tokens": 393216,
    },
    {
        "id": "deepseek-v4-pro",
        "object": "model",
        "owned_by": "deepseek",
        "name": "DeepSeek-V4-Pro",
        "context_window": 1048576,
        "max_output_tokens": 393216,
    },
]

SOURCES = [
    {
        "type": "url",
        "url": "https://example.com/deepseek-model-guide",
        "title": "DeepSeek 模型与参数说明（模拟来源）",
        "snippet": "这是用于演示联网搜索结果展示的模拟条目，内容不来自真实互联网。",
        "site_name": "example.com",
    },
    {
        "type": "url",
        "url": "https://example.org/streaming-markdown",
        "title": "流式 Markdown 渲染要点（模拟来源）",
        "snippet": "演示用的第二条模拟来源，用于验证来源列表与正文引用的展示。",
        "site_name": "example.org",
    },
]


def _chunk(model: str, delta: dict, finish_reason: str | None = None, usage: dict | None = None,
           server_tool_event: dict | None = None) -> str:
    choice: dict = {"index": 0, "delta": delta, "logprobs": None, "finish_reason": finish_reason}
    if server_tool_event is not None:
        choice["server_tool_event"] = server_tool_event
    payload = {
        "id": f"chatcmpl-{uuid.uuid4().hex[:16]}",
        "object": "chat.completion.chunk",
        "created": int(time.time()),
        "model": model,
        "choices": [choice],
    }
    if usage is not None:
        payload["usage"] = usage
    return "data: " + json.dumps(payload, ensure_ascii=False) + "\n\n"


def _piece(text: str, size: int = 6) -> list[str]:
    return [text[i : i + size] for i in range(0, len(text), size)]


def _last_user_text(messages: list[dict]) -> str:
    for message in reversed(messages):
        if message.get("role") == "user":
            return str(message.get("content") or "")
    return ""


def _answer_markdown(question: str, model: str, thinking: bool, web_search: bool) -> str:
    thinking_line = "本次回复**开启了深度思考**。\n\n" if thinking else ""
    search_line = (
        "本次回复**开启了联网搜索**，文末列出了模拟来源。\n\n" if web_search else ""
    )
    return (
        f"## 模拟回复（{model}）\n\n"
        f"{thinking_line}{search_line}"
        f"你刚才说的是：**{question[:60] or '（空消息）'}**\n\n"
        "下面是用于验证 Markdown 渲染的示例内容：\n\n"
        "- 无序列表第一项\n"
        "- 无序列表第二项\n\n"
        "1. 有序列表第一项\n"
        "2. 有序列表第二项\n\n"
        "| 功能 | 状态 |\n"
        "| --- | --- |\n"
        "| 流式输出 | 正常 |\n"
        "| Markdown 渲染 | 正常 |\n\n"
        "```python\n"
        "def hello(name: str) -> str:\n"
        '    return f"你好，{name}"\n'
        "```\n\n"
        "行内代码 `stream=True` 与等宽文本也能正常显示。\n"
    )


def _thinking_text(question: str) -> str:
    return (
        f"用户的问题是「{question[:40] or '（空）'}」。\n"
        "先确认问题的范围，再组织回答结构：先直接回应问题，"
        "然后给出示例内容以验证 Markdown 渲染，最后说明这是模拟数据。\n"
        "因为当前没有配置真实的 API key，本次回复由内置的模拟服务按官方格式生成。"
    )


def _title_for(question: str) -> str:
    short = (question or "").strip().replace("\n", " ")[:12]
    return f"关于「{short or '新对话'}」的对话"


async def stream_chunks(payload: dict, delay_ms: int):
    """异步产出 SSE 数据块，格式与 DeepSeek 官方一致。"""
    model = payload.get("model") or "deepseek-flash"
    messages = payload.get("messages") or []
    question = _last_user_text(messages)
    thinking_enabled = ((payload.get("thinking") or {}).get("type")) == "enabled"
    tools = payload.get("tools") or []
    web_search = any(t.get("type") == "deepseek_web_search" for t in tools if isinstance(t, dict))
    want_title = bool((payload.get("title") or {}).get("enabled"))
    delay = max(delay_ms, 0) / 1000.0

    yield _chunk(model, {"role": "assistant", "content": ""})

    if thinking_enabled:
        for piece in _piece(_thinking_text(question), 8):
            yield _chunk(model, {"reasoning_content": piece})
            if delay:
                await asyncio.sleep(delay)

    server_tool_calls: list[dict] = []
    annotations: list[dict] = []
    if web_search:
        query = (question or "示例查询")[:24]
        yield _chunk(model, {"content": ""}, server_tool_event={"type": "step_reasoning_done", "step": 0})
        search_call = {
            "index": 0,
            "id": f"srvtoolu_{uuid.uuid4().hex[:10]}",
            "type": "deepseek_web_search",
            "kind": "search",
            "action": {"type": "search", "queries": [query]},
            "status": "completed",
            "sources": SOURCES,
        }
        yield _chunk(
            model,
            {"content": ""},
            server_tool_event={"type": "call_started", "step": 0, "call": search_call},
        )
        if delay:
            await asyncio.sleep(delay * 4)
        completed = dict(search_call)
        completed.pop("signature", None)
        yield _chunk(
            model,
            {"content": ""},
            server_tool_event={"type": "call_completed", "step": 0, "call": completed},
        )
        server_tool_calls.append({"index": 0, "reasoning_content": "", "calls": [search_call]})

        read_call = {
            "index": 0,
            "id": f"srvtoolu_{uuid.uuid4().hex[:10]}",
            "type": "deepseek_read_url",
            "kind": "read_link",
            "action": {"type": "read_link", "url": SOURCES[0]["url"]},
            "status": "completed",
            "page": {
                "url": SOURCES[0]["url"],
                "title": SOURCES[0]["title"],
                "published_at": "2026-01-02",
            },
        }
        yield _chunk(
            model,
            {"content": ""},
            server_tool_event={"type": "call_started", "step": 1, "call": read_call},
        )
        if delay:
            await asyncio.sleep(delay * 3)
        yield _chunk(
            model,
            {"content": ""},
            server_tool_event={"type": "call_completed", "step": 1, "call": read_call},
        )
        server_tool_calls.append({"index": 1, "reasoning_content": "", "calls": [read_call]})

    body = _answer_markdown(question, model, thinking_enabled, web_search)
    for piece in _piece(body, 6):
        yield _chunk(model, {"content": piece})
        if delay:
            await asyncio.sleep(delay)

    final_delta: dict = {"content": ""}
    if web_search:
        final_delta["server_tool_calls"] = server_tool_calls
        final_delta["annotations"] = [
            {
                "type": "url_citation",
                "url_citation": {
                    "url": SOURCES[0]["url"],
                    "title": SOURCES[0]["title"],
                    "start_index": 0,
                    "end_index": 8,
                },
            },
            {
                "type": "url_citation",
                "url_citation": {
                    "url": SOURCES[1]["url"],
                    "title": SOURCES[1]["title"],
                    "start_index": 9,
                    "end_index": 16,
                },
            },
        ]
    if want_title:
        final_delta["title"] = _title_for(question)

    yield _chunk(
        model,
        final_delta,
        finish_reason="stop",
        usage={
            "prompt_tokens": max(len(question) // 2, 1),
            "completion_tokens": max(len(body) // 2, 1),
            "total_tokens": max((len(question) + len(body)) // 2, 2),
        },
    )
    yield "data: [DONE]\n\n"
