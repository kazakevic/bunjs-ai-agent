import OpenAI from "openai";
import { tools, runTool } from "./tools";
import {
  loadSession,
  saveSession,
  clearSession,
  formatNotesForPrompt,
} from "./memory";
import {
  logStepHeader,
  logMessages,
  logResponse,
  logToolResult,
  logFinal,
  paint,
  c,
} from "./log";

const client = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY,
});

const MODEL = process.env.AGENT_MODEL ?? "anthropic/claude-sonnet-4.5";
const MAX_STEPS = 10;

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

Current long-term memory:
${notes}

When you answer, be brief — one or two sentences.`;
}

async function runTurn(
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
  userPrompt: string,
): Promise<string> {
  messages.push({ role: "user", content: userPrompt });

  for (let step = 1; step <= MAX_STEPS; step++) {
    logStepHeader(step, MODEL);
    logMessages(messages);

    const stream = await client.chat.completions.create({
      model: MODEL,
      tools,
      messages,
      stream: true,
      stream_options: { include_usage: true },
    });

    let content = "";
    const toolCalls: {
      id: string;
      name: string;
      arguments: string;
    }[] = [];
    let finishReason = "";
    let usage: OpenAI.CompletionUsage | undefined;
    let streamingStarted = false;

    for await (const chunk of stream) {
      if (chunk.usage) usage = chunk.usage;
      const choice = chunk.choices[0];
      if (!choice) continue;
      const delta = choice.delta;

      if (delta?.content) {
        if (!streamingStarted) {
          process.stdout.write(`  ${paint(c.magenta, "text:")} `);
          streamingStarted = true;
        }
        process.stdout.write(delta.content);
        content += delta.content;
      }

      for (const tcDelta of delta?.tool_calls ?? []) {
        const i = tcDelta.index;
        toolCalls[i] ??= { id: "", name: "", arguments: "" };
        if (tcDelta.id) toolCalls[i].id = tcDelta.id;
        if (tcDelta.function?.name) toolCalls[i].name += tcDelta.function.name;
        if (tcDelta.function?.arguments)
          toolCalls[i].arguments += tcDelta.function.arguments;
      }

      if (choice.finish_reason) finishReason = choice.finish_reason;
    }

    if (streamingStarted) process.stdout.write("\n");

    const assembled: OpenAI.Chat.Completions.ChatCompletionMessage = {
      role: "assistant",
      content: content || null,
      refusal: null,
      tool_calls: toolCalls.length
        ? toolCalls.map((tc) => ({
            id: tc.id,
            type: "function" as const,
            function: { name: tc.name, arguments: tc.arguments },
          }))
        : undefined,
    };

    logResponse(assembled, finishReason, usage, { skipText: streamingStarted });

    messages.push(assembled);

    if (!assembled.tool_calls || assembled.tool_calls.length === 0) {
      return content;
    }

    for (const call of assembled.tool_calls) {
      if (call.type !== "function") continue;
      const args = JSON.parse(call.function.arguments || "{}");
      const result = await runTool(call.function.name, args);
      logToolResult(result);
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: result,
      });
    }
  }

  return paint(
    c.red,
    `[step limit ${MAX_STEPS} hit — stopping to prevent runaway loop]`,
  );
}

async function buildInitialMessages(resume: boolean) {
  const notes = await formatNotesForPrompt();
  const systemMsg: OpenAI.Chat.Completions.ChatCompletionMessageParam = {
    role: "system",
    content: buildSystemPrompt(notes),
  };

  if (!resume) return [systemMsg];

  const saved = await loadSession();
  // Saved sessions also start with a system message — replace it with a fresh
  // one so newly-remembered notes show up.
  if (saved.length && saved[0].role === "system") {
    return [systemMsg, ...saved.slice(1)];
  }
  return [systemMsg, ...saved];
}

async function runCLI(initialPrompt: string | undefined, resume: boolean) {
  const messages = await buildInitialMessages(resume);

  if (resume && messages.length > 1) {
    console.log(
      paint(c.gray, `(resumed session: ${messages.length - 1} prior messages)`),
    );
  }

  if (initialPrompt) {
    const final = await runTurn(messages, initialPrompt);
    logFinal(final);
    await saveSession(messages);
    return;
  }

  console.log(
    paint(
      c.gray,
      `REPL mode. Commands: /reset, /history, /quit. Ctrl+C also quits.`,
    ),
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
    const final = await runTurn(messages, input);
    logFinal(final);
    await saveSession(messages);
    process.stdout.write(paint(c.cyan, "\n> "));
  }
}

const args = process.argv.slice(2);
const resume = args.includes("--resume");
const prompt = args.filter((a) => a !== "--resume").join(" ") || undefined;
await runCLI(prompt, resume);
