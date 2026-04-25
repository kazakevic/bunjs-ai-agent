import type { ServerWebSocket } from "bun";
import {
  runAgent,
  type AgentEvent,
  type Messages,
} from "../../agent/runner";
import { formatNotesForPrompt } from "../../agent/memory";

export type AgentWsData = { id: number };

type ConnState = {
  messages: Messages;
  busy: boolean;
  abort: AbortController | null;
};

let nextId = 1;
const state = new Map<number, ConnState>();

const SYSTEM_PROMPT = (notes: string) => `You are a concise, friendly assistant served over a web UI.
You have tools: think, get_time, calculator, read_file, remember/recall/list_memories/forget, delegate.
Prefer calling tools over guessing.

For multi-step tasks, call \`think\` first with a plan.
Use \`remember\` for user identity / preferences worth persisting across sessions.
Use \`delegate\` for self-contained subtasks that would otherwise blow up your context.

Current long-term memory:
${notes}

When you answer, be brief.`;

export async function buildInitialMessages(): Promise<Messages> {
  const notes = await formatNotesForPrompt();
  return [{ role: "system", content: SYSTEM_PROMPT(notes) }];
}

export const newAgentWsData = (): AgentWsData => ({ id: nextId++ });

export function makeAgentWsHandler() {
  return {
    async open(ws: ServerWebSocket<AgentWsData>) {
      state.set(ws.data.id, {
        messages: await buildInitialMessages(),
        busy: false,
        abort: null,
      });
      ws.send(JSON.stringify({ type: "ready" }));
    },

    async message(ws: ServerWebSocket<AgentWsData>, raw: string | Buffer) {
      const s = state.get(ws.data.id);
      if (!s) return;

      let parsed: { type: string; content?: string };
      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        ws.send(JSON.stringify({ type: "error", message: "invalid json" }));
        return;
      }

      if (parsed.type === "reset") {
        s.abort?.abort();
        s.messages = await buildInitialMessages();
        ws.send(JSON.stringify({ type: "reset_ok" }));
        return;
      }

      if (parsed.type === "cancel") {
        s.abort?.abort();
        return;
      }

      if (parsed.type !== "user" || !parsed.content) {
        ws.send(
          JSON.stringify({
            type: "error",
            message: "expected {type:'user',content:string}",
          }),
        );
        return;
      }

      if (s.busy) {
        ws.send(JSON.stringify({ type: "error", message: "agent is busy" }));
        return;
      }

      s.busy = true;
      s.abort = new AbortController();
      const emit = (e: AgentEvent) => {
        try {
          ws.send(JSON.stringify(e));
        } catch {
          // socket closed mid-run
        }
      };

      // Fire-and-forget: don't block the handler so subsequent messages
      // (e.g. "cancel") are processed in parallel.
      runAgent({
        messages: s.messages,
        userPrompt: parsed.content,
        emit,
        signal: s.abort.signal,
      })
        .then(() => ws.send(JSON.stringify({ type: "done" })))
        .catch((err) =>
          ws.send(
            JSON.stringify({ type: "error", message: (err as Error).message }),
          ),
        )
        .finally(() => {
          s.busy = false;
          s.abort = null;
        });
    },

    close(ws: ServerWebSocket<AgentWsData>) {
      const s = state.get(ws.data.id);
      s?.abort?.abort();
      state.delete(ws.data.id);
    },
  };
}
