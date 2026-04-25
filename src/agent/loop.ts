import type OpenAI from "openai";
import { runAgent, type AgentEvent, type Messages } from "./runner";
import {
  loadSession,
  saveSession,
  clearSession,
  formatNotesForPrompt,
} from "./memory";
import { paint, c } from "./log";

function buildSystemPrompt(notes: string) {
  return `You are a concise, friendly CLI assistant.
You have tools for time, arithmetic, reading project files, and long-term memory.
Prefer calling tools over guessing.

For any task that needs more than one tool call or any planning, FIRST call the
\`think\` tool with your plan: what you know, what you need, which tools you'll call
in which order. Then execute. Use \`think\` again if a tool result surprises you.

Long-term memory: use \`remember\` to save user preferences, identity, or important
project facts that should survive across sessions. Use \`recall\` / \`list_memories\`
when the user references something they told you before.

Delegation: if a subtask is self-contained and would require many file reads or
many tool calls, use \`delegate\` to spawn a subagent. The subagent has its own
isolated context — give it everything it needs. You only see its final answer.
Don't delegate trivial single-tool tasks; do those yourself.

Current long-term memory:
${notes}

When you answer, be brief — one or two sentences.`;
}

function indent(depth: number) {
  return "  ".repeat(depth);
}

let streaming = false;

function makeCliEmit(): (e: AgentEvent) => void {
  return (e) => {
    const pad = indent(e.type === "subagent_start" ? e.depth - 1 : (e as any).depth ?? 0);

    switch (e.type) {
      case "step_start":
        if (streaming) {
          process.stdout.write("\n");
          streaming = false;
        }
        console.log(
          paint(
            c.bold + c.blue,
            `\n${pad}━━━ step ${e.step}${e.depth ? ` [d${e.depth}]` : ""} ━━━`,
          ),
        );
        break;
      case "delta":
        if (!streaming) {
          process.stdout.write(`${pad}${paint(c.magenta, "text: ")}`);
          streaming = true;
        }
        process.stdout.write(e.text);
        break;
      case "assistant_done":
        if (streaming) {
          process.stdout.write("\n");
          streaming = false;
        }
        break;
      case "tool_call":
        console.log(
          `${pad}${paint(c.yellow, "tool_call:")} ${e.name}(${e.args})`,
        );
        break;
      case "tool_result":
        console.log(`${pad}${paint(c.green, "tool_result:")} ${e.result}`);
        break;
      case "subagent_start":
        console.log(
          paint(c.bold + c.magenta, `\n${pad}╔══ subagent (depth ${e.depth}) ══╗`),
        );
        break;
      case "subagent_end":
        console.log(
          paint(c.bold + c.magenta, `${pad}╚══ subagent done ══╝\n`),
        );
        break;
      case "usage":
        console.log(
          paint(
            c.gray,
            `${pad}  tokens: prompt=${e.usage.prompt_tokens} completion=${e.usage.completion_tokens} total=${e.usage.total_tokens}`,
          ),
        );
        break;
      case "limit":
        console.log(paint(c.red, `${pad}[step limit hit]`));
        break;
      case "error":
        console.log(paint(c.red, `error: ${e.message}`));
        break;
      case "final":
        console.log(paint(c.bold + c.green, `\n═══ final ═══`));
        console.log(e.text);
        break;
    }
  };
}

async function buildInitialMessages(resume: boolean): Promise<Messages> {
  const notes = await formatNotesForPrompt();
  const systemMsg: OpenAI.Chat.Completions.ChatCompletionMessageParam = {
    role: "system",
    content: buildSystemPrompt(notes),
  };
  if (!resume) return [systemMsg];

  const saved = await loadSession();
  if (saved.length && saved[0].role === "system") {
    return [systemMsg, ...saved.slice(1)];
  }
  return [systemMsg, ...saved];
}

async function runCLI(initialPrompt: string | undefined, resume: boolean) {
  const messages = await buildInitialMessages(resume);
  const emit = makeCliEmit();

  if (resume && messages.length > 1) {
    console.log(
      paint(c.gray, `(resumed session: ${messages.length - 1} prior messages)`),
    );
  }

  if (initialPrompt) {
    await runAgent({ messages, userPrompt: initialPrompt, emit });
    await saveSession(messages);
    return;
  }

  console.log(
    paint(c.gray, `REPL mode. Commands: /reset, /history, /quit.`),
  );
  process.stdout.write(paint(c.cyan, "\n> "));
  for await (const line of console) {
    const input = line.trim();
    if (!input) {
      process.stdout.write(paint(c.cyan, "> "));
      continue;
    }
    if (input === "/quit" || input === "/exit") break;
    if (input === "/reset") {
      messages.length = 0;
      messages.push(...(await buildInitialMessages(false)));
      await clearSession();
      console.log(paint(c.gray, "(session cleared)"));
      process.stdout.write(paint(c.cyan, "\n> "));
      continue;
    }
    if (input === "/history") {
      console.log(paint(c.gray, `${messages.length} messages in context`));
      process.stdout.write(paint(c.cyan, "\n> "));
      continue;
    }
    await runAgent({ messages, userPrompt: input, emit });
    await saveSession(messages);
    process.stdout.write(paint(c.cyan, "\n> "));
  }
}

const argv = process.argv.slice(2);
const resume = argv.includes("--resume");
const prompt = argv.filter((a) => a !== "--resume").join(" ") || undefined;
await runCLI(prompt, resume);
