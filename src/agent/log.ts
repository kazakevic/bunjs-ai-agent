import type OpenAI from "openai";

export const c = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

export const paint = (color: string, s: string) => `${color}${s}${c.reset}`;

export function logMessages(
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
) {
  console.log(paint(c.gray, `  history (${messages.length} msg):`));
  messages.forEach((m, i) => {
    const idx = paint(c.gray, `  [${i}]`);
    const role = m.role;
    if (role === "user") {
      console.log(`${idx} ${paint(c.cyan, "user")}     ${m.content}`);
    } else if (role === "assistant") {
      const text = m.content ? String(m.content) : paint(c.dim, "(no text)");
      console.log(`${idx} ${paint(c.magenta, "assistant")} ${text}`);
      for (const call of m.tool_calls ?? []) {
        if (call.type === "function")
          console.log(
            `     ${paint(c.yellow, "↳ tool_call")} ${call.function.name}(${call.function.arguments})`,
          );
      }
    } else if (role === "tool") {
      console.log(
        `${idx} ${paint(c.green, "tool")}     ${paint(c.dim, `[${m.tool_call_id}]`)} ${m.content}`,
      );
    } else if (role === "system") {
      console.log(`${idx} ${paint(c.blue, "system")}   ${m.content}`);
    }
  });
}

export function logStepHeader(step: number, model: string) {
  console.log(paint(c.bold + c.blue, `\n━━━ step ${step} ━━━`));
  console.log(paint(c.gray, `→ sending to ${model}`));
}

export function logResponse(
  msg: OpenAI.Chat.Completions.ChatCompletionMessage,
  finishReason: string,
  usage?: OpenAI.CompletionUsage,
  opts: { skipText?: boolean } = {},
) {
  console.log(paint(c.gray, `← response`));
  console.log(
    `  ${paint(c.bold, "finish_reason:")} ${paint(
      finishReason === "stop" ? c.green : c.yellow,
      finishReason,
    )}`,
  );
  if (usage)
    console.log(
      paint(
        c.gray,
        `  tokens: prompt=${usage.prompt_tokens} completion=${usage.completion_tokens} total=${usage.total_tokens}`,
      ),
    );
  if (!opts.skipText && msg.content)
    console.log(`  ${paint(c.magenta, "text:")} ${msg.content}`);
  for (const call of msg.tool_calls ?? []) {
    if (call.type === "function")
      console.log(
        `  ${paint(c.yellow, "tool_call:")} ${call.function.name}(${call.function.arguments})`,
      );
  }
}

export function logToolResult(result: string) {
  console.log(`  ${paint(c.green, "tool_result:")} ${result}`);
}

export function logFinal(text: string) {
  console.log(paint(c.bold + c.green, `\n═══ final ═══`));
  console.log(text);
}
