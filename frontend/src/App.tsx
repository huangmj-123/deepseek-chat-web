import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  api,
  clearToken,
  getToken,
  setUnauthorizedHandler,
  streamChat,
} from "./api";
import type { Conversation, Message, Model, ToolStep, User } from "./types";
import { DEFAULT_CONVERSATION_TITLE } from "./types";
import { Markdown } from "./components/Markdown";

export function App(): React.JSX.Element {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearToken();
      setUser(null);
    });
    if (!getToken()) {
      setChecking(false);
      return;
    }
    api
      .me()
      .then(setUser)
      .catch(() => clearToken())
      .finally(() => setChecking(false));
  }, []);

  if (checking) return <div className="page-center">正在加载…</div>;
  if (!user) return <LoginView onLogin={setUser} />;
  return <ChatView user={user} onLogout={() => setUser(null)} />;
}

/* ------------------------------ 登录 / 注册 ------------------------------ */

function LoginView({ onLogin }: { onLogin: (user: User) => void }): React.JSX.Element {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setError("");
    if (!username.trim() || !password) {
      setError("请输入用户名和密码");
      return;
    }
    setBusy(true);
    try {
      if (mode === "register") {
        await api.register(username.trim(), password);
      }
      await api.login(username.trim(), password);
      const me = await api.me();
      onLogin(me);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "操作失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-center">
      <form className="card login-card" onSubmit={submit}>
        <h1>DeepSeek 聊天</h1>
        <div className="tabs">
          <button
            type="button"
            className={mode === "login" ? "tab active" : "tab"}
            onClick={() => {
              setMode("login");
              setError("");
            }}
          >
            登录
          </button>
          <button
            type="button"
            className={mode === "register" ? "tab active" : "tab"}
            onClick={() => {
              setMode("register");
              setError("");
            }}
          >
            注册
          </button>
        </div>
        <label className="field">
          <span>用户名</span>
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="3-32 位字母、数字或下划线"
            autoComplete="username"
          />
        </label>
        <label className="field">
          <span>密码</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="至少 8 位"
            autoComplete="current-password"
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? "请稍候…" : mode === "login" ? "登录" : "注册并登录"}
        </button>
        <p className="hint">后端接口：{window.location.protocol}//127.0.0.1:8000/api</p>
      </form>
    </div>
  );
}

/* -------------------------------- 聊天界面 -------------------------------- */

function ChatView({
  user,
  onLogout,
}: {
  user: User;
  onLogout: () => void;
}): React.JSX.Element {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("deepseek-flash");
  const [thinking, setThinking] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const list = await api.conversations.list();
      // 后端列表可能因事务可见性短暂返回旧的「新对话」，
      // 此时若本地已拿到自动生成的标题，保留本地标题，避免被覆盖
      setConversations((prev) =>
        list.map((item) => {
          const local = prev.find((p) => p.id === item.id);
          if (
            local &&
            local.title !== DEFAULT_CONVERSATION_TITLE &&
            item.title === DEFAULT_CONVERSATION_TITLE
          ) {
            return { ...item, title: local.title };
          }
          return item;
        }),
      );
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : "加载会话列表失败");
    }
  }, []);

  useEffect(() => {
    void loadConversations();
    api
      .models()
      .then((data) => setModels(data.models))
      .catch(() =>
        setModels([
          { id: "deepseek-flash", name: "DeepSeek-V4.1-Flash" },
          { id: "deepseek-v4-pro", name: "DeepSeek-V4-Pro" },
        ]),
      );
  }, [loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function openConversation(id: string): Promise<void> {
    if (busy) return;
    setCurrentId(id);
    setNotice("");
    try {
      const list = await api.conversations.messages(id);
      setMessages(list);
      const found = conversations.find((item) => item.id === id);
      if (found) setModel(found.model);
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : "加载消息失败");
    }
  }

  async function newConversation(): Promise<void> {
    if (busy) return;
    setCurrentId(null);
    setMessages([]);
    setNotice("");
  }

  async function removeConversation(id: string): Promise<void> {
    try {
      await api.conversations.remove(id);
      setConversations((prev) => prev.filter((item) => item.id !== id));
      if (currentId === id) {
        setCurrentId(null);
        setMessages([]);
      }
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : "删除会话失败");
    }
  }

  async function submitRename(id: string): Promise<void> {
    const title = renameText.trim();
    setRenamingId(null);
    if (!title) return;
    try {
      const updated = await api.conversations.rename(id, title);
      setConversations((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : "重命名失败");
    }
  }

  function patchLastAssistant(updater: (message: Message) => Message): void {
    setMessages((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i >= 0; i -= 1) {
        if (next[i].role === "assistant") {
          next[i] = updater(next[i]);
          break;
        }
      }
      return next;
    });
  }

  async function send(): Promise<void> {
    const content = input.trim();
    if (!content || busy) return;
    setNotice("");
    setInput("");

    let conversationId = currentId;
    if (!conversationId) {
      try {
        const created = await api.conversations.create(model);
        conversationId = created.id;
        setCurrentId(created.id);
        setConversations((prev) => [created, ...prev]);
      } catch (err) {
        setNotice(err instanceof ApiError ? err.message : "创建会话失败");
        return;
      }
    }

    const stamp = Date.now();
    setMessages((prev) => [
      ...prev,
      { id: `local-user-${stamp}`, role: "user", content },
      {
        id: `local-assistant-${stamp}`,
        role: "assistant",
        content: "",
        reasoning_content: "",
        citations: [],
        tool_calls: [],
        model,
        streaming: true,
      },
    ]);
    setBusy(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamChat(
        conversationId,
        { content, model, thinking, web_search: webSearch },
        {
          onReasoning: (delta) =>
            patchLastAssistant((message) => ({
              ...message,
              reasoning_content: (message.reasoning_content ?? "") + delta,
            })),
          onTool: (step) =>
            patchLastAssistant((message) => ({
              ...message,
              tool_calls: [...(message.tool_calls ?? []), step as unknown as ToolStep],
            })),
          onDelta: (delta) =>
            patchLastAssistant((message) => ({ ...message, content: message.content + delta })),
          onCitations: (items) =>
            patchLastAssistant((message) => ({
              ...message,
              citations: items as Message["citations"],
            })),
          // 后端会在首条消息后返回自动生成的会话标题，收到后立刻更新侧栏；
          // 空标题不覆盖原有的默认标题
          onTitle: (title) => {
            if (!title || !title.trim()) return;
            setConversations((prev) =>
              prev.map((item) => (item.id === conversationId ? { ...item, title } : item)),
            );
          },
          onDone: () => patchLastAssistant((message) => ({ ...message, streaming: false })),
          onError: (message) =>
            patchLastAssistant((prev) => ({ ...prev, streaming: false, error: message })),
        },
        controller.signal,
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        patchLastAssistant((message) => ({
          ...message,
          streaming: false,
          error: "连接中断，请重试",
        }));
      }
    } finally {
      patchLastAssistant((message) => ({ ...message, streaming: false }));
      setBusy(false);
      abortRef.current = null;
      void loadConversations();
    }
  }

  function stop(): void {
    abortRef.current?.abort();
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar-head">
          <strong>会话</strong>
          <button className="ghost" onClick={() => void newConversation()}>
            新建
          </button>
        </div>
        <div className="conversation-list">
          {conversations.length === 0 && <p className="hint">还没有会话</p>}
          {conversations.map((item) => (
            <div
              key={item.id}
              className={item.id === currentId ? "conversation active" : "conversation"}
            >
              {renamingId === item.id ? (
                <input
                  className="rename-input"
                  value={renameText}
                  autoFocus
                  onChange={(event) => setRenameText(event.target.value)}
                  onBlur={() => void submitRename(item.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void submitRename(item.id);
                    if (event.key === "Escape") setRenamingId(null);
                  }}
                />
              ) : (
                <button
                  className="conversation-title"
                  onClick={() => void openConversation(item.id)}
                  title={item.title}
                >
                  {item.title}
                </button>
              )}
              <span className="conversation-actions">
                <button
                  className="ghost"
                  onClick={() => {
                    setRenamingId(item.id);
                    setRenameText(item.title);
                  }}
                >
                  重命名
                </button>
                <button className="ghost danger" onClick={() => void removeConversation(item.id)}>
                  删除
                </button>
              </span>
            </div>
          ))}
        </div>
        <div className="sidebar-foot">
          <span className="hint">{user.username}</span>
          <button
            className="ghost"
            onClick={() => {
              clearToken();
              onLogout();
            }}
          >
            退出
          </button>
        </div>
      </aside>

      <main className="chat">
        <div className="messages">
          {messages.length === 0 && (
            <div className="empty">
              <h2>开始新的对话</h2>
              <p>支持流式 Markdown 输出、深度思考、联网搜索与模型切换。</p>
            </div>
          )}
          {messages.map((message) => (
            <MessageRow key={message.id} message={message} />
          ))}
          <div ref={bottomRef} />
        </div>

        {notice && <p className="error notice">{notice}</p>}

        <div className="composer">
          <div className="composer-options">
            <label className="option">
              <span>模型</span>
              <select value={model} onChange={(event) => setModel(event.target.value)} disabled={busy}>
                {(models.length ? models : [{ id: "deepseek-flash", name: "DeepSeek-V4.1-Flash" }]).map(
                  (item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="option checkbox">
              <input
                type="checkbox"
                checked={thinking}
                onChange={(event) => setThinking(event.target.checked)}
                disabled={busy}
              />
              <span>深度思考</span>
            </label>
            <label className="option checkbox">
              <input
                type="checkbox"
                checked={webSearch}
                onChange={(event) => setWebSearch(event.target.checked)}
                disabled={busy}
              />
              <span>联网搜索</span>
            </label>
          </div>
          <div className="composer-input">
            <textarea
              value={input}
              placeholder="输入消息，Enter 发送，Shift+Enter 换行"
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              rows={3}
            />
            {busy ? (
              <button className="primary" onClick={stop}>
                停止
              </button>
            ) : (
              <button className="primary" onClick={() => void send()} disabled={!input.trim()}>
                发送
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

/* --------------------------------- 消息渲染 --------------------------------- */

function MessageRow({ message }: { message: Message }): React.JSX.Element {
  const isUser = message.role === "user";
  const [thinkingOpen, setThinkingOpen] = useState(true);

  const steps = message.tool_calls ?? [];
  const citations = message.citations ?? [];

  return (
    <div className={isUser ? "row user" : "row assistant"}>
      <div className="bubble">
        <div className="role">{isUser ? "我" : `助手${message.model ? `（${message.model}）` : ""}`}</div>

        {message.reasoning_content ? (
          <div className="thinking">
            <button className="thinking-head" onClick={() => setThinkingOpen((open) => !open)}>
              {thinkingOpen ? "▾" : "▸"} 思考过程
            </button>
            {thinkingOpen && <pre className="thinking-body">{message.reasoning_content}</pre>}
          </div>
        ) : null}

        {steps.length > 0 && (
          <div className="search">
            <div className="search-title">联网搜索</div>
            <ul>
              {steps.map((step, index) => (
                <li key={`${step.kind}-${index}`}>
                  {step.kind === "search"
                    ? `${step.phase === "started" ? "正在搜索" : "搜索完成"}： ${(step.queries ?? []).join("、")}`
                    : `${step.phase === "started" ? "正在读取" : "读取完成"}： ${step.title ?? step.url ?? ""}`}
                </li>
              ))}
            </ul>
          </div>
        )}

        {isUser ? (
          <div className="user-text">{message.content}</div>
        ) : (
          <>
            {message.content ? (
              <Markdown text={message.content} />
            ) : message.streaming ? (
              <div className="hint">正在生成…</div>
            ) : null}
            {message.error && <p className="error">{message.error}</p>}
            {citations.length > 0 && (
              <div className="citations">
                <div className="search-title">来源</div>
                <ol>
                  {citations.map((item, index) => (
                    <li key={`${item.url}-${index}`}>
                      <a href={item.url} target="_blank" rel="noopener noreferrer">
                        {item.title}
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
