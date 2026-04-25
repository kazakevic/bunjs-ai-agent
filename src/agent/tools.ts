import type OpenAI from "openai";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { memoryTools, runMemoryTool } from "./memory";

const taskTools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "think",
      description:
        "Use this to reason step-by-step before taking action. Use it when a task has multiple steps, when you need to plan tool calls, or when you're unsure. The content is your private scratchpad — it will be echoed back so you can read your own plan. Does not affect the world.",
      parameters: {
        type: "object",
        properties: {
          thought: {
            type: "string",
            description: "Your reasoning. Be explicit: list steps, list unknowns, decide what to do next.",
          },
        },
        required: ["thought"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_time",
      description: "Returns the current server time as a string.",
      parameters: {
        type: "object",
        properties: {
          timezone: {
            type: "string",
            description: "IANA timezone, e.g. 'Europe/Rome'. Optional.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculator",
      description:
        "Evaluates a basic arithmetic expression (+, -, *, /, parentheses). Numbers only.",
      parameters: {
        type: "object",
        properties: {
          expression: {
            type: "string",
            description: "e.g. '(12 + 7) * 3'",
          },
        },
        required: ["expression"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delegate",
      description:
        "Delegate a self-contained subtask to a fresh subagent. Useful when a subtask needs many tool calls or reads that would clutter your context. The subagent runs the same tools but in an isolated conversation; you only get back its final answer. Be specific in the task — the subagent has no memory of this conversation.",
      parameters: {
        type: "object",
        properties: {
          task: {
            type: "string",
            description: "Self-contained instructions for the subagent.",
          },
          focus: {
            type: "string",
            description: "Optional one-line role/persona override for the subagent.",
          },
        },
        required: ["task"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description:
        "Reads a UTF-8 text file from the project. Path is relative to the project root.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "e.g. 'package.json' or 'src/index.ts'",
          },
        },
        required: ["path"],
      },
    },
  },
];

export const tools = [...taskTools, ...memoryTools];

const PROJECT_ROOT = "/app";

export async function runTool(
  name: string,
  input: Record<string, unknown>,
): Promise<string> {
  try {
    const memResult = await runMemoryTool(name, input);
    if (memResult !== null) return memResult;

    if (name === "think") {
      return `(noted) ${String(input.thought ?? "")}`;
    }

    if (name === "get_time") {
      const tz = input.timezone as string | undefined;
      const now = new Date();
      return tz
        ? now.toLocaleString("en-US", { timeZone: tz })
        : now.toISOString();
    }

    if (name === "calculator") {
      const expr = String(input.expression ?? "");
      if (!/^[-+*/().\d\s]+$/.test(expr))
        return `Error: only digits, whitespace and + - * / ( ) are allowed.`;
      const value = new Function(`return (${expr});`)();
      return String(value);
    }

    if (name === "read_file") {
      const rel = String(input.path ?? "");
      const abs = resolve(PROJECT_ROOT, rel);
      if (!abs.startsWith(PROJECT_ROOT + "/") && abs !== PROJECT_ROOT)
        return `Error: path escapes project root.`;
      const content = await readFile(abs, "utf8");
      return content.length > 4000
        ? content.slice(0, 4000) + "\n... [truncated]"
        : content;
    }

    return `Unknown tool: ${name}`;
  } catch (err) {
    return `Error running ${name}: ${(err as Error).message}`;
  }
}
