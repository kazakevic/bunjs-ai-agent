import type OpenAI from "openai";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname } from "node:path";

const STATE_DIR = "/app/.agent";
const SESSION_FILE = `${STATE_DIR}/session.json`;
const NOTES_FILE = `${STATE_DIR}/notes.json`;

type Messages = OpenAI.Chat.Completions.ChatCompletionMessageParam[];

async function ensureDir(file: string) {
  await mkdir(dirname(file), { recursive: true });
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  if (!existsSync(file)) return fallback;
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(file: string, data: unknown) {
  await ensureDir(file);
  await writeFile(file, JSON.stringify(data, null, 2));
}

// ---------- session persistence (loop-controlled) ----------

export async function loadSession(): Promise<Messages> {
  return readJson<Messages>(SESSION_FILE, []);
}

export async function saveSession(messages: Messages) {
  await writeJson(SESSION_FILE, messages);
}

export async function clearSession() {
  await writeJson(SESSION_FILE, []);
}

// ---------- long-term notes (model-controlled via tools) ----------

type Notes = Record<string, string>;

async function loadNotes(): Promise<Notes> {
  return readJson<Notes>(NOTES_FILE, {});
}

async function saveNotes(notes: Notes) {
  await writeJson(NOTES_FILE, notes);
}

export const memoryTools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "remember",
      description:
        "Save a fact or preference to long-term memory. Persists across sessions. Use sparingly — only for things genuinely worth remembering (user preferences, project facts, identity). Overwrites existing key.",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string", description: "Short slug, e.g. 'user_name'." },
          value: { type: "string", description: "The fact to remember." },
        },
        required: ["key", "value"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "recall",
      description:
        "Read a value from long-term memory by key. Returns 'not found' if missing.",
      parameters: {
        type: "object",
        properties: { key: { type: "string" } },
        required: ["key"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_memories",
      description: "List all keys currently in long-term memory.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "forget",
      description: "Delete a key from long-term memory.",
      parameters: {
        type: "object",
        properties: { key: { type: "string" } },
        required: ["key"],
      },
    },
  },
];

export async function runMemoryTool(
  name: string,
  input: Record<string, unknown>,
): Promise<string | null> {
  if (name === "remember") {
    const notes = await loadNotes();
    notes[String(input.key)] = String(input.value);
    await saveNotes(notes);
    return `saved: ${input.key}`;
  }
  if (name === "recall") {
    const notes = await loadNotes();
    const v = notes[String(input.key)];
    return v ?? "not found";
  }
  if (name === "list_memories") {
    const notes = await loadNotes();
    const keys = Object.keys(notes);
    return keys.length ? keys.join(", ") : "(empty)";
  }
  if (name === "forget") {
    const notes = await loadNotes();
    delete notes[String(input.key)];
    await saveNotes(notes);
    return `forgot: ${input.key}`;
  }
  return null;
}

// Format current notes for injection into system prompt at session start.
export async function formatNotesForPrompt(): Promise<string> {
  const notes = await loadNotes();
  const keys = Object.keys(notes);
  if (!keys.length) return "(no long-term memory yet)";
  return keys.map((k) => `- ${k}: ${notes[k]}`).join("\n");
}
