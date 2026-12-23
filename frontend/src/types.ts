export type Model = { id: string; name: string };

export type User = { id: number; username: string };

export type Conversation = {
  id: string;
  title: string;
  model: string;
  created_at: string;
  updated_at: string;
};

export type Citation = {
  url: string;
  title: string;
  start_index?: number | null;
  end_index?: number | null;
};

export type Source = {
  url: string;
  title: string;
  snippet?: string;
  site_name?: string;
};

export type ToolStep = {
  phase: "started" | "completed";
  kind: "search" | "read_link" | string;
  queries?: string[];
  url?: string;
  title?: string;
  sources?: Source[];
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning_content?: string | null;
  citations?: Citation[] | null;
  tool_calls?: ToolStep[] | null;
  model?: string | null;
  streaming?: boolean;
  error?: string;
};
