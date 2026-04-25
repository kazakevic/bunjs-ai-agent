import type { ServerWebSocket } from "bun";
import {
  runAgent,
  type AgentEvent,
  type Messages,
} from "../../agent/runner";
import { formatNotesForPrompt } from "../../agent/memory";

export type AgentWsData = {
  messages: Messages;
  busy: boolean;
};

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

export function makeAgentWsHandler() {
  return {
    async open(ws: ServerWebSocket<AgentWsData>) {
      ws.data.messages = await buildInitialMessages();
      ws.data.busy = false;
      ws.send(JSON.stringify({ type: "ready" }));
    },

    async message(ws: ServerWebSocket<AgentWsData>, raw: string | Buffer) {
      let parsed: { type: string; content?: string };
      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        ws.send(JSON.stringify({ type: "error", message: "invalid json" }));
        return;
      }

      if (parsed.type === "reset") {
        ws.data.messages = await buildInitialMessages();
        ws.send(JSON.stringify({ type: "reset_ok" }));
        return;
      }

      if (parsed.type !== "user" || !parsed.content) {
        ws.send(JSON.stringify({ type: "error", message: "expected {type:'user',content:string}" }));
        return;
      }

      if (ws.data.busy) {
        ws.send(JSON.stringify({ type: "error", message: "agent is busy" }));
        return;
      }

      ws.data.busy = true;
      const emit = (e: AgentEvent) => {
        try {
          ws.send(JSON.stringify(e));
        } catch {
          // socket closed mid-run
        }
      };

      try {
        await runAgent({
          messages: ws.data.messages,
          userPrompt: parsed.content,
          emit,
        });
        ws.send(JSON.stringify({ type: "done" }));
      } catch (err) {
        ws.send(
          JSON.stringify({
            type: "error",
            message: (err as Error).message,
          }),
        );
      } finally {
        ws.data.busy = false;
      }
    },

    close(_ws: ServerWebSocket<AgentWsData>) {},
  };
}
