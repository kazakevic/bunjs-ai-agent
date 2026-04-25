# my-agent

A minimal **agent loop** written from scratch for learning. Single file (`src/agent/loop.ts`), no agent framework, just the OpenAI SDK pointed at OpenRouter so any model works (Claude, GPT, Gemini, Llama, Grok…).

## What is an agent loop?

An LLM that can call tools, read the results, and decide what to do next — repeatedly — until it's satisfied. That's the entire idea.

```mermaid
flowchart TD
    Start([user prompt]) --> Build[build messages array<br/>system + history + user]
    Build --> Call[POST /chat/completions<br/>with tools + messages]
    Call --> Stream[stream response<br/>assemble content + tool_calls]
    Stream --> Check{tool_calls<br/>present?}

    Check -->|no| Final[return assistant text]
    Final --> Save[save session.json]
    Save --> Done([final answer])

    Check -->|yes| Run[execute each tool locally]
    Run --> Push[append assistant msg<br/>+ tool result msgs]
    Push --> Limit{step &lt; MAX_STEPS?}
    Limit -->|yes| Call
    Limit -->|no| Abort([abort: runaway])

    style Call fill:#1e3a5f,color:#fff
    style Run fill:#2d5a3d,color:#fff
    style Check fill:#5a4a1f,color:#fff
    style Limit fill:#5a4a1f,color:#fff
    style Final fill:#2d5a3d,color:#fff
```

The loop only ends when the model returns a message with **no `tool_calls`** — meaning it has decided it's done talking. The model controls termination, not the code.

## Architecture

```mermaid
flowchart LR
    User[user / argv / stdin] --> Loop[loop.ts<br/>runTurn / runCLI]
    Loop -->|chat.completions.create| OR[OpenRouter API]
    OR -->|streamed deltas| Loop

    Loop --> Tools[tools.ts<br/>runTool dispatch]
    Tools --> Think[think]
    Tools --> Time[get_time]
    Tools --> Calc[calculator]
    Tools --> File[read_file]
    Tools --> Mem[memory.ts]

    Mem --> Notes[(notes.json<br/>long-term)]
    Loop --> Session[(session.json<br/>full transcript)]

    Loop -.colored output.-> Log[log.ts]

    style OR fill:#1e3a5f,color:#fff
    style Mem fill:#5a2d5a,color:#fff
    style Notes fill:#3d3d2d,color:#fff
    style Session fill:#3d3d2d,color:#fff
```

**Files:**

| File | Responsibility |
|---|---|
| `src/agent/loop.ts` | The loop itself — API call, streaming, tool dispatch, REPL, session save/load |
| `src/agent/tools.ts` | Tool schemas + `runTool` dispatcher |
| `src/agent/memory.ts` | Session persistence + the `remember`/`recall`/`list_memories`/`forget` tools |
| `src/agent/log.ts` | ANSI-colored debug logging of every step |

## Two memory layers

| Layer | File | Controlled by | Purpose |
|---|---|---|---|
| **Session** | `.agent/session.json` | Loop (auto, every turn) | Resume mid-conversation with `--resume` |
| **Notes** | `.agent/notes.json` | Model (via `remember` tool) | Curated facts injected into system prompt every run |

Session = lossless recording. Notes = compressed summary the model curates.

## Run

```bash
make agent args="What time is it in Tokyo?"     # one-shot
make agent-repl                                  # interactive
make agent-resume                                # interactive, reload last session
```

REPL commands: `/reset`, `/history`, `/quit`.

## Configuration

`.env`:

```
OPENROUTER_API_KEY=sk-or-v1-...
AGENT_MODEL=anthropic/claude-sonnet-4.5   # any OpenRouter model id
```

## Built-in tools

| Tool | What it does |
|---|---|
| `think` | Scratchpad for planning — echoes the thought back, no side effects |
| `get_time` | Current time, optionally in a given IANA timezone |
| `calculator` | Evaluate basic arithmetic expressions |
| `read_file` | Read any file under the project root |
| `remember` / `recall` / `list_memories` / `forget` | Long-term key/value memory |

## Key concepts the loop demonstrates

1. **Stateless API, stateful client.** Every turn re-sends the full history. The `messages[]` array *is* the memory.
2. **Tool calls are just structured outputs.** The model emits JSON; the loop runs the function; the result goes back in as a `role: "tool"` message.
3. **Streaming reassembly.** Tool calls arrive as fragments across many chunks (name first, args char-by-char). You concatenate by `index`, parse JSON only at the end.
4. **`think` as a tool.** A no-op tool the model calls to externalize reasoning into tokens. Improves multi-step accuracy because the plan is echoed back as context.
5. **Termination = no tool_calls.** The loop doesn't decide when to stop — the model does, by simply not asking for another tool.

## Project layout (Docker-first)

All commands run inside the `app` container — never `bun` on the host. See `CLAUDE.md` for the full project rules.
