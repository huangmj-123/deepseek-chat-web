import type { Conversation, Message, Model, User } from "./types";

// 开发期直接调用后端 8000 端口；容器化部署时设置 VITE_API_BASE=/api 走 nginx 反代。
export const API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined) ?? "http://127.0.0.1:8000/api";

const TOKEN_KEY = "dschat_token";

export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string): void => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = (): void => localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (response.status === 204) return undefined as T;

  const raw = await response.text();
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = { detail: raw };
  }

  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail;
    const message = typeof detail === "string" ? detail : "请求失败，请稍后重试";
    if (response.status === 401 && !path.startsWith("/auth/login")) {
      clearToken();
      onUnauthorized?.();
    }
    throw new ApiError(response.status, message);
  }
  return data as T;
}

export const api = {
  register: (username: string, password: string) =>
    apiFetch<User>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  login: async (username: string, password: string) => {
    const result = await apiFetch<{ access_token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    setToken(result.access_token);
    return result;
  },
  me: () => apiFetch<User>("/auth/me"),
  models: () => apiFetch<{ models: Model[] }>("/models"),
  conversations: {
    list: () => apiFetch<Conversation[]>("/conversations"),
    create: (model?: string) =>
      apiFetch<Conversation>("/conversations", {
        method: "POST",
        body: JSON.stringify({ model }),
      }),
    rename: (id: string, title: string) =>
      apiFetch<Conversation>(`/conversations/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ title }),
      }),
    remove: (id: string) => apiFetch<void>(`/conversations/${id}`, { method: "DELETE" }),
    messages: (id: string) => apiFetch<Message[]>(`/conversations/${id}/messages`),
  },
};

export type StreamHandlers = {
  onMeta?: (data: { assistant_message_id: string; model: string }) => void;
  onReasoning?: (delta: string) => void;
  onTool?: (step: Record<string, unknown>) => void;
  onDelta?: (content: string) => void;
  onCitations?: (items: unknown[]) => void;
  onTitle?: (title: string) => void;
  onDone?: (data: Record<string, unknown>) => void;
  onError?: (message: string) => void;
};

/** 解析后端返回的 SSE 流。中文可能被网络分片切开，必须用 TextDecoder 的 stream 模式。 */
export async function parseSseStream(
  response: Response,
  onEvent: (name: string, data: Record<string, unknown>) => void,
): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("浏览器不支持流式读取");
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const emitBlock = (block: string): void => {
    let name = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) name = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) return;
    const joined = dataLines.join("\n");
    if (joined === "[DONE]") return;
    try {
      onEvent(name, JSON.parse(joined) as Record<string, unknown>);
    } catch {
      // 忽略无法解析的片段，不中断整条流
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index = buffer.indexOf("\n\n");
    while (index !== -1) {
      emitBlock(buffer.slice(0, index));
      buffer = buffer.slice(index + 2);
      index = buffer.indexOf("\n\n");
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) emitBlock(buffer);
}

export async function streamChat(
  conversationId: string,
  body: { content: string; model: string; thinking: boolean; web_search: boolean },
  handlers: StreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  const token = getToken();
  const response = await fetch(`${API_BASE}/conversations/${conversationId}/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    let message = "发送失败，请稍后重试";
    try {
      const data = (await response.json()) as { detail?: string };
      if (typeof data.detail === "string") message = data.detail;
    } catch {
      // 保留默认提示
    }
    if (response.status === 401) {
      clearToken();
      onUnauthorized?.();
    }
    handlers.onError?.(message);
    return;
  }

  await parseSseStream(response, (name, data) => {
    switch (name) {
      case "meta":
        handlers.onMeta?.(data as { assistant_message_id: string; model: string });
        break;
      case "reasoning":
        handlers.onReasoning?.(String(data.delta ?? ""));
        break;
      case "tool":
        handlers.onTool?.(data);
        break;
      case "delta":
        handlers.onDelta?.(String(data.content ?? ""));
        break;
      case "citations":
        handlers.onCitations?.((data.items as unknown[]) ?? []);
        break;
      case "title": {
        // 只有非空标题才回调，避免空字符串覆盖掉原有的默认标题（DEFAULT_CONVERSATION_TITLE）
        const title = String(data.title ?? "").trim();
        if (title) handlers.onTitle?.(title);
        break;
      }
      case "done":
        handlers.onDone?.(data);
        break;
      case "error":
        handlers.onError?.(String(data.message ?? "生成中断"));
        break;
      default:
        break;
    }
  });
}
