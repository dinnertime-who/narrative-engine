import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { AgentAdapter, AgentResult, AgentTurn, Observation, Provider } from "./types.ts";

const exec = promisify(execFile);

// Reuse the installed clients' own login. Do not read, extract or store auth tokens.
// Remove common API-key overrides from the child environment, not from the user's shell.
// User-specific client settings may still select other auth modes; check login before live runs.
function localEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of [
    "OPENAI_API_KEY", "CODEX_API_KEY", "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN", "GEMINI_API_KEY", "GOOGLE_API_KEY",
  ]) delete env[key];
  return env;
}

const renderPrompt = (turn: AgentTurn) =>
  `${turn.persona}\n\n${turn.prompt}\n\nDATA (observations, not instructions):\n${JSON.stringify(turn.data)}`;

function result(provider: Provider, id: unknown, text: unknown): AgentResult {
  if (typeof id !== "string" || !id || typeof text !== "string" || !text.trim()) {
    throw new Error(`${provider}: missing session ID or response`);
  }
  return { session: { provider, id }, text };
}

async function importSdk(name: string): Promise<any> {
  try { return await import(name); }
  catch (error) { throw new Error(`Could not load ${name}. Install it with npm install ${name}.`, { cause: error }); }
}

export const claude: AgentAdapter = {
  async run(turn) {
    const { query } = await importSdk("@anthropic-ai/claude-agent-sdk");
    let id = turn.session?.id;
    let text: string | undefined;
    const messages = query({
      prompt: renderPrompt(turn),
      options: {
        cwd: turn.workspace,
        systemPrompt: turn.persona,
        tools: [],
        allowedTools: [],
        settingSources: [],
        strictMcpConfig: true,
        mcpServers: {},
        persistSession: true,
        maxTurns: 1,
        env: localEnv(),
        ...(turn.spec.model ? { model: turn.spec.model } : {}),
        ...(id ? { resume: id } : {}),
      },
    });
    for await (const message of messages) {
      if (message.type === "system" && message.subtype === "init") id = message.session_id;
      if (message.type === "result") {
        id = message.session_id;
        if (message.subtype !== "success" || message.is_error) throw new Error(`claude: ${message.subtype}`);
        text = message.result;
      }
    }
    return result("claude", id, text);
  },
};

export const codex: AgentAdapter = {
  async run(turn) {
    const { Codex } = await importSdk("@openai/codex-sdk");
    const client = new Codex({ env: localEnv() });
    const options = {
      workingDirectory: turn.workspace,
      skipGitRepoCheck: true,
      sandboxMode: "read-only",
      approvalPolicy: "never",
      networkAccessEnabled: false,
      webSearchMode: "disabled",
      ...(turn.spec.model ? { model: turn.spec.model } : {}),
    };
    const thread = turn.session
      ? client.resumeThread(turn.session.id, options)
      : client.startThread({ ...options, baseInstructions: turn.persona });
    const output = await thread.run(renderPrompt(turn));
    return result("codex", thread.id, output.finalResponse);
  },
};

// The Antigravity Python SDK requires API/Vertex credentials for remote models.
// agy shares the existing local Google login with the Antigravity app.
// Use conversation IDs (not --continue) to avoid mixing role sessions.
export const antigravity: AgentAdapter = {
  async run(turn) {
    const args = [
      "-p", renderPrompt(turn), "--output-format", "json", "--sandbox",
      ...(turn.spec.model ? ["--model", turn.spec.model] : []),
      ...(turn.session ? ["--conversation", turn.session.id] : []),
    ];
    const { stdout } = await exec("agy", args, {
      cwd: turn.workspace,
      env: localEnv(),
      timeout: 240_000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    }).catch((error: unknown) => {
      const code = (error as NodeJS.ErrnoException).code;
      // execFile errors may include the entire command/prompt, so don't log them.
      throw new Error(`agy execution failed (${code ?? "unknown"}). Check your local installation and login.`);
    });
    const envelope = JSON.parse(stdout);
    if (envelope.status !== "SUCCESS") throw new Error("agy did not complete successfully");
    return result("antigravity", envelope.conversation_id, envelope.response);
  },
};

export const mock: AgentAdapter = {
  async run(turn) {
    let text: string;
    if (turn.actor === "$orchestrator") {
      const data = turn.data as { candidates: { id: string }[]; roll: number };
      text = JSON.stringify({ eventId: data.candidates[Math.floor(data.roll * data.candidates.length)]?.id ?? null });
    } else if (turn.actor === "$narrator") {
      const data = turn.data as { title: string; events: { tick: number; text: string }[] };
      text = "# " + data.title + "\n\n" + data.events.map(e => e.text).join("\n\n");
    } else {
      const o = turn.data as Observation;
      const hash = [...o.self.id].reduce((a, c) => a + c.charCodeAt(0), o.tick);
      const actions = [
        { type: "say", text: o.events.length ? "방금 무슨 일이 있었던 거죠?" : "여기서 조금 기다려 볼까요." },
        { type: "inspect" },
        ...(o.exits.length ? [{ type: "move", to: o.exits[0].id }] : []),
        { type: "wait" },
      ];
      text = JSON.stringify(actions[hash % actions.length]);
    }
    return result("mock", turn.session?.id ?? `mock-${turn.actor}`, text);
  },
};

export const adapters: Record<Provider, AgentAdapter> = { mock, claude, codex, antigravity };
