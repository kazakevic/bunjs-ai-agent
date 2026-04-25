import { useEffect, useRef, useState } from "react";
import { Markdown } from "./Markdown";
import {
  Brain,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  GitBranch,
  Hammer,
  RotateCcw,
  Sparkles,
  Square,
  Terminal,
  User,
  Zap,
} from "lucide-react";

type AgentEvent =
  | { type: "ready" }
  | { type: "reset_ok" }
  | { type: "done" }
  | { type: "cancelled"; depth: number }
  | { type: "step_start"; step: number; depth: number; model: string }
  | { type: "delta"; text: string; depth: number }
  | { type: "tool_call"; id: string; name: string; args: string; depth: number }
  | { type: "tool_result"; id: string; result: string; depth: number }
  | { type: "subagent_start"; task: string; depth: number }
  | { type: "subagent_end"; result: string; depth: number }
  | { type: "assistant_done"; content: string; depth: number }
  | {
      type: "usage";
      usage: {
        prompt_tokens: number;
        completion_tokens: number;
        total_tokens: number;
      };
      depth: number;
    }
  | { type: "final"; text: string }
  | { type: "limit"; depth: number }
  | { type: "error"; message: string };

type Entry =
  | { id: string; kind: "user"; text: string }
  | {
      id: string;
      kind: "assistant";
      text: string;
      depth: number;
      streaming: boolean;
    }
  | {
      id: string;
      kind: "tool_call";
      callId: string;
      name: string;
      args: string;
      result?: string;
      depth: number;
    }
  | { id: string; kind: "subagent_start"; task: string; depth: number }
  | { id: string; kind: "subagent_end"; depth: number }
  | { id: string; kind: "step"; step: number; depth: number; model: string }
  | { id: string; kind: "system"; text: string; tone: "info" | "error" };

let _id = 0;
const nextId = () => `e${++_id}`;

export function AgentChat() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState("");
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tokens, setTokens] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const ws = new WebSocket(`ws://${location.host}/ws/agent`);
    wsRef.current = ws;
    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onmessage = (msg) => handleEvent(JSON.parse(msg.data) as AgentEvent);
    return () => ws.close();
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [entries, busy]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
  }, [input]);

  function handleEvent(e: AgentEvent) {
    setEntries((prev) => {
      const next = [...prev];
      switch (e.type) {
        case "ready":
          return [
            ...next,
            { id: nextId(), kind: "system", text: "Connected", tone: "info" },
          ];
        case "reset_ok":
          setTokens(0);
          return [
            { id: nextId(), kind: "system", text: "Session reset", tone: "info" },
          ];
        case "done":
          setBusy(false);
          return next;
        case "cancelled":
          setBusy(false);
          return [
            ...next,
            {
              id: nextId(),
              kind: "system",
              text: "Cancelled",
              tone: "info",
            },
          ];
        case "step_start":
          return [
            ...next,
            {
              id: nextId(),
              kind: "step",
              step: e.step,
              depth: e.depth,
              model: e.model,
            },
          ];
        case "delta": {
          const last = next[next.length - 1];
          if (
            last &&
            last.kind === "assistant" &&
            last.streaming &&
            last.depth === e.depth
          ) {
            next[next.length - 1] = { ...last, text: last.text + e.text };
            return next;
          }
          return [
            ...next,
            {
              id: nextId(),
              kind: "assistant",
              text: e.text,
              depth: e.depth,
              streaming: true,
            },
          ];
        }
        case "assistant_done": {
          const last = next[next.length - 1];
          if (last && last.kind === "assistant" && last.streaming) {
            next[next.length - 1] = { ...last, streaming: false };
          }
          return next;
        }
        case "tool_call":
          return [
            ...next,
            {
              id: nextId(),
              kind: "tool_call",
              callId: e.id,
              name: e.name,
              args: e.args,
              depth: e.depth,
            },
          ];
        case "tool_result": {
          // attach to the matching tool_call
          for (let i = next.length - 1; i >= 0; i--) {
            const ent = next[i];
            if (ent.kind === "tool_call" && ent.callId === e.id) {
              next[i] = { ...ent, result: e.result };
              return next;
            }
          }
          return next;
        }
        case "subagent_start":
          return [
            ...next,
            { id: nextId(), kind: "subagent_start", task: e.task, depth: e.depth },
          ];
        case "subagent_end":
          return [
            ...next,
            { id: nextId(), kind: "subagent_end", depth: e.depth },
          ];
        case "usage":
          setTokens((t) => t + e.usage.total_tokens);
          return next;
        case "final":
          return next;
        case "limit":
          return [
            ...next,
            {
              id: nextId(),
              kind: "system",
              text: "Step limit reached",
              tone: "error",
            },
          ];
        case "error":
          setBusy(false);
          return [
            ...next,
            { id: nextId(), kind: "system", text: e.message, tone: "error" },
          ];
      }
      return next;
    });
  }

  function send() {
    if (!input.trim() || busy || !connected) return;
    const text = input;
    setEntries((p) => [...p, { id: nextId(), kind: "user", text }]);
    wsRef.current?.send(JSON.stringify({ type: "user", content: text }));
    setBusy(true);
    setInput("");
  }

  function reset() {
    wsRef.current?.send(JSON.stringify({ type: "reset" }));
  }

  function cancel() {
    wsRef.current?.send(JSON.stringify({ type: "cancel" }));
  }

  const isEmpty = entries.filter((e) => e.kind !== "system").length === 0;

  return (
    <div className="flex flex-col h-screen text-foreground">
      <Header
        connected={connected}
        busy={busy}
        tokens={tokens}
        onReset={reset}
      />

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto"
      >
        {isEmpty ? (
          <EmptyState
            onPick={(t) => {
              setInput(t);
              taRef.current?.focus();
            }}
          />
        ) : (
          <div className="max-w-4xl mx-auto px-4 py-6 space-y-3">
            {entries.map((e) => (
              <EntryRow key={e.id} entry={e} />
            ))}
            {busy && <TypingIndicator />}
          </div>
        )}
      </div>

      <Composer
        ref={taRef}
        value={input}
        onChange={setInput}
        onSend={send}
        onCancel={cancel}
        connected={connected}
        busy={busy}
      />
    </div>
  );
}

function Header({
  connected,
  busy,
  tokens,
  onReset,
}: {
  connected: boolean;
  busy: boolean;
  tokens: number;
  onReset: () => void;
}) {
  return (
    <header className="sticky top-0 z-10 backdrop-blur-md bg-white/[0.02] border-b border-border">
      <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="font-semibold text-sm leading-none">my-agent</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {busy ? "thinking" : connected ? "ready" : "disconnected"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {tokens > 0 && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground px-2 py-1 rounded-md border border-border bg-muted/30">
              <Zap className="w-3 h-3" />
              {tokens.toLocaleString()}
            </div>
          )}
          <div
            className={`w-2 h-2 rounded-full transition-colors ${
              connected
                ? busy
                  ? "bg-amber-400 animate-pulse"
                  : "bg-emerald-400"
                : "bg-rose-400"
            }`}
          />
          <button
            onClick={onReset}
            className="text-muted-foreground hover:text-foreground p-1.5 rounded-md hover:bg-muted/50 transition-colors"
            title="Reset session"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

function EmptyState({ onPick }: { onPick: (text: string) => void }) {
  const examples = [
    "What time is it in Tokyo?",
    "What's 17 × 23?",
    "Read package.json and tell me the project name",
    "Use a subagent to count runtime dependencies",
  ];
  return (
    <div className="h-full max-w-4xl mx-auto flex flex-col items-center justify-center px-4 text-center">
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center mb-4 shadow-lg shadow-fuchsia-500/20">
        <Sparkles className="w-7 h-7 text-white" />
      </div>
      <h2 className="text-2xl font-semibold tracking-tight">
        How can I help today?
      </h2>
      <p className="text-sm text-muted-foreground mt-2 max-w-md">
        I have tools for time, math, file reading, persistent memory, and can
        delegate to subagents.
      </p>
      <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
        {examples.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => onPick(ex)}
            className="text-left text-sm text-muted-foreground border border-border rounded-lg px-3 py-2.5 hover:bg-muted/40 hover:text-foreground hover:border-foreground/30 transition-colors cursor-pointer"
          >
            {ex}
          </button>
        ))}
      </div>
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-2 px-2 py-1.5">
      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center flex-shrink-0">
        <Sparkles className="w-3.5 h-3.5 text-white" />
      </div>
      <div className="flex gap-1">
        <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce [animation-delay:0ms]" />
        <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce [animation-delay:150ms]" />
        <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce [animation-delay:300ms]" />
      </div>
    </div>
  );
}

function DepthRail({ depth }: { depth: number }) {
  if (depth === 0) return null;
  return (
    <div className="flex flex-shrink-0">
      {Array.from({ length: depth }).map((_, i) => (
        <div
          key={i}
          className="w-3 mr-1 border-l-2 border-fuchsia-500/30"
          aria-hidden
        />
      ))}
    </div>
  );
}

function EntryRow({ entry }: { entry: Entry }) {
  if (entry.kind === "user") {
    return (
      <div className="flex justify-end animate-in fade-in slide-in-from-bottom-1 duration-300">
        <div className="flex items-start gap-2 max-w-[85%]">
          <div className="bg-foreground text-background rounded-2xl rounded-tr-sm px-4 py-2.5 text-sm">
            <p className="whitespace-pre-wrap leading-relaxed">{entry.text}</p>
          </div>
          <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
            <User className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>
    );
  }

  if (entry.kind === "assistant") {
    return (
      <div className="flex animate-in fade-in slide-in-from-bottom-1 duration-300">
        <DepthRail depth={entry.depth} />
        <div className="flex items-start gap-2 flex-1 min-w-0">
          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-white" />
          </div>
          <div className="text-sm leading-relaxed pt-1 min-w-0 flex-1">
            <Markdown>{entry.text}</Markdown>
            {entry.streaming && (
              <span className="inline-block w-1.5 h-4 ml-0.5 align-text-bottom bg-foreground/70 animate-pulse" />
            )}
          </div>
        </div>
      </div>
    );
  }

  if (entry.kind === "tool_call") {
    return <ToolCallRow entry={entry} />;
  }

  if (entry.kind === "step") {
    return (
      <div className="flex items-center gap-2">
        <DepthRail depth={entry.depth} />
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground/80 font-mono">
          <div className="h-px flex-shrink-0 w-4 bg-border" />
          <span>
            step {entry.step}
            {entry.depth > 0 && ` · d${entry.depth}`}
          </span>
          <span className="opacity-50">·</span>
          <span className="opacity-70">{entry.model}</span>
          <div className="h-px flex-1 bg-border" />
        </div>
      </div>
    );
  }

  if (entry.kind === "subagent_start") {
    return (
      <div className="flex animate-in fade-in slide-in-from-bottom-1 duration-300">
        <DepthRail depth={entry.depth - 1} />
        <div className="flex-1 border-l-2 border-fuchsia-500/50 pl-3 py-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-fuchsia-400">
            <GitBranch className="w-3.5 h-3.5" />
            subagent · depth {entry.depth}
          </div>
          <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
            {entry.task}
          </p>
        </div>
      </div>
    );
  }

  if (entry.kind === "subagent_end") {
    return (
      <div className="flex">
        <DepthRail depth={entry.depth - 1} />
        <div className="text-[11px] text-fuchsia-400/60 font-mono flex items-center gap-1.5 pl-1">
          <div className="w-2 h-px bg-fuchsia-500/40" />
          subagent done
        </div>
      </div>
    );
  }

  if (entry.kind === "system") {
    return (
      <div
        className={`text-xs text-center py-1 ${
          entry.tone === "error" ? "text-rose-400" : "text-muted-foreground"
        }`}
      >
        {entry.text}
      </div>
    );
  }

  return null;
}

function ToolCallRow({
  entry,
}: {
  entry: Extract<Entry, { kind: "tool_call" }>;
}) {
  const [open, setOpen] = useState(false);
  const isThink = entry.name === "think";
  const Icon = isThink ? Brain : entry.name === "delegate" ? GitBranch : Hammer;

  let parsedArgs = "";
  try {
    parsedArgs = JSON.stringify(JSON.parse(entry.args), null, 2);
  } catch {
    parsedArgs = entry.args;
  }

  const summary = (() => {
    try {
      const parsed = JSON.parse(entry.args);
      if (isThink) return parsed.thought as string;
      const firstVal = Object.values(parsed)[0];
      return firstVal != null ? String(firstVal) : "";
    } catch {
      return entry.args;
    }
  })();

  return (
    <div className="flex animate-in fade-in slide-in-from-bottom-1 duration-300">
      <DepthRail depth={entry.depth} />
      <div className="flex-1 min-w-0">
        <button
          onClick={() => setOpen((o) => !o)}
          className="w-full text-left group"
        >
          <div className="flex items-center gap-2 text-sm rounded-lg border border-border bg-muted/30 hover:bg-muted/50 px-3 py-2 transition-colors">
            {open ? (
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
            )}
            <Icon className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
            <span className="font-mono text-xs font-medium">{entry.name}</span>
            {summary && !open && (
              <span className="text-xs text-muted-foreground truncate">
                {summary}
              </span>
            )}
            <div className="flex-1" />
            {entry.result === undefined ? (
              <span className="text-[10px] text-amber-400/70 font-mono">…</span>
            ) : (
              <span className="text-[10px] text-emerald-400/70 font-mono">
                ✓
              </span>
            )}
          </div>
        </button>

        {open && (
          <div className="mt-1.5 ml-5 space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1">
                input
              </div>
              <pre className="text-xs bg-muted/40 border border-border rounded-md p-2 overflow-x-auto font-mono whitespace-pre-wrap break-all">
                {parsedArgs}
              </pre>
            </div>
            {entry.result !== undefined && (
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1">
                  output
                </div>
                <pre className="text-xs bg-muted/40 border border-border rounded-md p-2 overflow-x-auto font-mono whitespace-pre-wrap break-all max-h-64 overflow-y-auto">
                  {entry.result}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const Composer = function Composer({
  ref,
  value,
  onChange,
  onSend,
  onCancel,
  connected,
  busy,
}: {
  ref: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onCancel: () => void;
  connected: boolean;
  busy: boolean;
}) {
  const disabled = busy || !connected;
  return (
    <div className="border-t border-border bg-white/[0.02] backdrop-blur-md">
      <div className="max-w-4xl mx-auto px-4 py-4">
        <div className="relative flex items-end rounded-2xl border border-border bg-muted/20 focus-within:border-foreground/30 focus-within:bg-muted/30 transition-colors shadow-sm">
          <Terminal className="w-4 h-4 text-muted-foreground absolute left-3 bottom-3.5 pointer-events-none" />
          <textarea
            ref={ref}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder={
              !connected
                ? "Connecting…"
                : busy
                  ? "Waiting for response…"
                  : "Ask anything (Enter to send, Shift+Enter for newline)"
            }
            disabled={disabled}
            rows={1}
            className="flex-1 bg-transparent resize-none pl-10 pr-12 py-3 text-sm leading-relaxed focus:outline-none placeholder:text-muted-foreground disabled:opacity-50"
          />
          {busy ? (
            <button
              onClick={onCancel}
              className="absolute right-2 bottom-2 w-8 h-8 rounded-lg bg-rose-500 text-white flex items-center justify-center hover:bg-rose-600 transition-colors"
              title="Stop"
            >
              <Square className="w-3 h-3 fill-current" />
            </button>
          ) : (
            <button
              onClick={onSend}
              disabled={disabled || !value.trim()}
              className="absolute right-2 bottom-2 w-8 h-8 rounded-lg bg-foreground text-background flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
              title="Send (Enter)"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <p className="text-[10px] text-muted-foreground/60 text-center mt-2 font-mono">
          streaming via WebSocket · OpenRouter · expand tool calls for details
        </p>
      </div>
    </div>
  );
};
