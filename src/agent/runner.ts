import OpenAI from "openai";
import { tools, runTool } from "./tools";

const client = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY,
});

export const MODEL = process.env.AGENT_MODEL ?? "anthropic/claude-sonnet-4.5";
export const MAX_STEPS = 10;
export const MAX_DEPTH = 3;
export const REASONING_EFFORT = process.env.AGENT_REASONING as
  | "low"
  | "medium"
  | "high"
  | undefined;

// Compaction kicks in when estimated tokens in messages[] exceed this.
// chars/4 is a rough proxy for tokens (good enough within 20%).
export const COMPACT_THRESHOLD_TOKENS = Number(
  process.env.AGENT_COMPACT_THRESHOLD ?? 6000,
);
// How many of the most recent messages to keep verbatim after compaction.
export const COMPACT_KEEP_RECENT = Number(
  process.env.AGENT_COMPACT_KEEP_RECENT ?? 6,
);

export type Messages = OpenAI.Chat.Completions.ChatCompletionMessageParam[];

export type AgentEvent =
  | { type: "cancelled"; depth: number }
  | { type: "step_start"; step: number; depth: number; model: string }
  | { type: "reasoning_delta"; text: string; depth: number }
  | {
      type: "compaction";
      before: number;
      after: number;
      summary: string;
      depth: number;
    }
  | { type: "delta"; text: string; depth: number }
  | {
      type: "tool_call";
      id: string;
      name: string;
      args: string;
      depth: number;
    }
  | { type: "tool_result"; id: string; result: string; depth: number }
  | { type: "subagent_start"; task: string; depth: number }
  | { type: "subagent_end"; result: string; depth: number }
  | { type: "assistant_done"; content: string; depth: number }
  | { type: "usage"; usage: OpenAI.CompletionUsage; depth: number }
  | { type: "final"; text: string }
  | { type: "limit"; depth: number }
  | { type: "error"; message: string };

export type Emit = (e: AgentEvent) => void;

function estimateTokens(messages: Messages): number {
  let chars = 0;
  for (const m of messages) chars += JSON.stringify(m).length;
  return Math.ceil(chars / 4);
}

async function compactMessages(
  messages: Messages,
  signal?: AbortSignal,
): Promise<{ summary: string; newMessages: Messages } | null> {
  // Layout: [system, ...older, ...recent]
  // We summarize `older` and keep system + summary + recent verbatim.
  if (messages.length <= COMPACT_KEEP_RECENT + 1) return null;

  const system = messages[0];
  const recent = messages.slice(-COMPACT_KEEP_RECENT);
  const older = messages.slice(1, messages.length - COMPACT_KEEP_RECENT);
  if (older.length === 0) return null;

  const transcript = older
    .map((m) => {
      if (m.role === "user")
        return `USER: ${typeof m.content === "string" ? m.content : ""}`;
      if (m.role === "assistant") {
        const text =
          typeof m.content === "string" ? m.content : "";
        const calls = (m as { tool_calls?: { function: { name: string; arguments: string } }[] })
          .tool_calls
          ?.map((c) => `${c.function.name}(${c.function.arguments})`)
          .join(", ");
        return `ASSISTANT: ${text}${calls ? ` [called: ${calls}]` : ""}`;
      }
      if (m.role === "tool")
        return `TOOL_RESULT: ${typeof m.content === "string" ? m.content.slice(0, 500) : ""}`;
      return "";
    })
    .filter(Boolean)
    .join("\n");

  const completion = await client.chat.completions.create(
    {
      model: MODEL,
      messages: [
        {
          role: "system",
          content:
            "You compress conversation history into a brief, structured note. Capture: what the user asked, what tools were called and what they returned (key facts only), what was decided, and any open threads. Be terse and information-dense — bullets, not prose. No filler.",
        },
        {
          role: "user",
          content: `Compress this conversation slice into context notes (under 250 words):\n\n${transcript}`,
        },
      ],
    },
    { signal },
  );

  const summary = completion.choices[0]?.message?.content ?? "";
  if (!summary) return null;

  const summaryMessage: Messages[number] = {
    role: "system",
    content: `Earlier conversation (compacted summary):\n${summary}`,
  };

  return { summary, newMessages: [system, summaryMessage, ...recent] };
}

export async function runAgent(opts: {
  messages: Messages;
  userPrompt: string;
  emit: Emit;
  depth?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const { messages, userPrompt, emit, signal } = opts;
  const depth = opts.depth ?? 0;

  messages.push({ role: "user", content: userPrompt });

  for (let step = 1; step <= MAX_STEPS; step++) {
    if (signal?.aborted) {
      emit({ type: "cancelled", depth });
      return "[cancelled]";
    }

    // Compact if context is growing too large (root agent only — subagents
    // are short-lived and don't benefit).
    if (depth === 0) {
      const before = estimateTokens(messages);
      if (before > COMPACT_THRESHOLD_TOKENS) {
        const result = await compactMessages(messages, signal);
        if (result) {
          messages.length = 0;
          messages.push(...result.newMessages);
          const after = estimateTokens(messages);
          emit({
            type: "compaction",
            before,
            after,
            summary: result.summary,
            depth,
          });
        }
      }
    }

    emit({ type: "step_start", step, depth, model: MODEL });

    const stream = await client.chat.completions.create(
      {
        model: MODEL,
        tools,
        messages,
        stream: true,
        stream_options: { include_usage: true },
        ...(REASONING_EFFORT && {
          reasoning: { effort: REASONING_EFFORT },
        }),
      } as Parameters<typeof client.chat.completions.create>[0],
      { signal },
    );

    let content = "";
    const toolCalls: { id: string; name: string; arguments: string }[] = [];
    let usage: OpenAI.CompletionUsage | undefined;

    try {
    for await (const chunk of stream) {
      if (signal?.aborted) {
        stream.controller.abort();
        emit({ type: "cancelled", depth });
        return "[cancelled]";
      }
      if (chunk.usage) usage = chunk.usage;
      const choice = chunk.choices[0];
      if (!choice) continue;
      const delta = choice.delta;

      if (delta?.content) {
        content += delta.content;
        emit({ type: "delta", text: delta.content, depth });
      }

      // Reasoning tokens (OpenRouter unified field, not in OpenAI types yet)
      const reasoningText =
        (delta as { reasoning?: string } | undefined)?.reasoning ??
        (delta as { reasoning_content?: string } | undefined)
          ?.reasoning_content;
      if (reasoningText) {
        emit({ type: "reasoning_delta", text: reasoningText, depth });
      }

      for (const tcDelta of delta?.tool_calls ?? []) {
        const i = tcDelta.index;
        toolCalls[i] ??= { id: "", name: "", arguments: "" };
        if (tcDelta.id) toolCalls[i].id = tcDelta.id;
        if (tcDelta.function?.name) toolCalls[i].name += tcDelta.function.name;
        if (tcDelta.function?.arguments)
          toolCalls[i].arguments += tcDelta.function.arguments;
      }
      }
    } catch (err) {
      if (signal?.aborted || (err as Error).name === "AbortError") {
        emit({ type: "cancelled", depth });
        return "[cancelled]";
      }
      throw err;
    }

    if (usage) emit({ type: "usage", usage, depth });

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

    messages.push(assembled);
    emit({ type: "assistant_done", content, depth });

    if (!assembled.tool_calls || assembled.tool_calls.length === 0) {
      if (depth === 0) emit({ type: "final", text: content });
      return content;
    }

    if (signal?.aborted) {
      emit({ type: "cancelled", depth });
      return "[cancelled]";
    }

    // Run all tool calls in parallel. The model can emit multiple tool_calls
    // in one assistant message — running them concurrently massively speeds
    // up multi-tool turns (especially when subagents are involved).
    const results = await Promise.all(
      assembled.tool_calls.map(async (call) => {
        if (call.type !== "function") return null;
        const args = JSON.parse(call.function.arguments || "{}");
        emit({
          type: "tool_call",
          id: call.id,
          name: call.function.name,
          args: call.function.arguments,
          depth,
        });
        const result =
          call.function.name === "delegate"
            ? await runSubagent(
                String(args.task ?? ""),
                args.focus ? String(args.focus) : undefined,
                depth,
                emit,
                signal,
              )
            : await runTool(call.function.name, args);
        emit({ type: "tool_result", id: call.id, result, depth });
        return { id: call.id, result };
      }),
    );

    // Push tool result messages in the same order the tool_calls appeared
    // (required by the API — tool_call_ids must match assistant message order).
    for (const r of results) {
      if (!r) continue;
      messages.push({
        role: "tool",
        tool_call_id: r.id,
        content: r.result,
      });
    }
  }

  emit({ type: "limit", depth });
  return `[step limit ${MAX_STEPS} hit]`;
}

async function runSubagent(
  task: string,
  focus: string | undefined,
  depth: number,
  emit: Emit,
  signal?: AbortSignal,
): Promise<string> {
  if (depth >= MAX_DEPTH)
    return `Error: max delegation depth (${MAX_DEPTH}) reached.`;

  emit({ type: "subagent_start", task, depth: depth + 1 });

  const subSystem = focus
    ? `You are a focused subagent. ${focus}\nReturn a brief final answer; the parent agent will see only your final text.`
    : `You are a focused subagent assisting a parent agent.\nDo only the task you're given. Return a brief final answer; the parent will see only your final text.`;

  const subMessages: Messages = [{ role: "system", content: subSystem }];
  const result = await runAgent({
    messages: subMessages,
    userPrompt: task,
    emit,
    depth: depth + 1,
    signal,
  });

  emit({ type: "subagent_end", result, depth: depth + 1 });
  return result;
}
