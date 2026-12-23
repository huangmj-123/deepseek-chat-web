"""后端内部的流式事件类型：把 DeepSeek 的流式返回翻译成与上游无关的事件。"""
from dataclasses import dataclass, field


@dataclass
class ReasoningDelta:
    text: str


@dataclass
class ContentDelta:
    text: str


@dataclass
class ToolEvent:
    phase: str  # started | completed
    kind: str  # search | read_link
    queries: list[str] | None = None
    url: str | None = None
    title: str | None = None
    sources: list[dict] | None = None


@dataclass
class Citations:
    items: list[dict] = field(default_factory=list)


@dataclass
class Title:
    text: str


@dataclass
class Done:
    finish_reason: str
    usage: dict = field(default_factory=dict)


StreamEvent = ReasoningDelta | ContentDelta | ToolEvent | Citations | Title | Done
