"""SSE 事件编码：后端与前端之间的约定，事件名见 docs/规格设计.md 8.2。"""
import json


def sse_event(name: str, data: dict | list) -> str:
    """把一个事件编码成 `event: <name>\\ndata: <json>\\n\\n`，中文不做转义。"""
    payload = json.dumps(data, ensure_ascii=False)
    return f"event: {name}\ndata: {payload}\n\n"
