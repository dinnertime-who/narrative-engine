# Narrative Engine

A small local experiment in emergent storytelling. Characters are actors, not subagents collaborating on one writing task. Each character has a persona, limited observations, and its own provider session.

## Quick start (no model calls)

Requires Node.js 24+. TypeScript runs directly using Node's type stripping. No installation, accounts, or keys are needed for the mock demo.

```sh
npm test
npm run demo
```

The demo creates a new run directory under `runs/`. Look at the events, prompts, and manuscript. Edit `examples/station.json` to make a different scenario. Store real unpublished stories under `stories/` (gitignored).

## Local subscriptions / live mode

This is a **local personal experiment**, not a hosted AI service. Sign in to the official vendor clients on your own machine, using accounts eligible for the relevant features.

| Provider | Runtime | Independent session |
| --- | --- | --- |
| Claude Code | Claude Agent SDK | explicit session ID / resume |
| Codex | Codex SDK | thread ID / resumeThread |
| Antigravity | installed `agy` CLI, headless JSON | conversation ID / --conversation |
| Mock | no dependencies | deterministic mock role ID |

Install the two SDKs only when you want live runs:

```sh
npm install @anthropic-ai/claude-agent-sdk @openai/codex-sdk
```

Make sure Claude Code, Codex and Antigravity CLI are installed and logged in on your Mac/Linux/Windows environment. For Windows, WSL is recommended for consistent CLI executable lookup.

- Claude: sign in through `claude` and confirm the relevant local account using `claude auth status` (or check `/status`).
- Codex: `codex login` and `codex login status`; choose ChatGPT sign-in.
- Antigravity: `agy` and sign in with Google, then check `agy --help`.

No API key registration or .env file is required by this project. We remove common API-key overrides from subprocess environments to prefer local client login, but the SDKs can still follow your local configuration, plan entitlement, gateway and provider settings. Verify the client is using the intended subscription before running. Live calls consume the relevant plan allowance; availability, billing and automation permissions depend on provider/account policies. Do not use this to bypass them. The Antigravity Python SDK requires separate remote-model credentials, so this project uses the official CLI's documented local login and headless conversation mode instead.

```sh
npm run live
# custom run (live is always opt-in)
npm start -- --story stories/my-story.json --steps 3 --live --narrate
# resume a successfully finished run in the same local environment
npm start -- --resume runs/<actual-run-id> --steps 2 --narrate
```

The mock provider is used for all roles unless `--live` is passed. With `--live`, providers and optional model names are chosen per role in the scenario JSON (including orchestrator and narrator). A mixed mock/live scene is supported.

## How it works

1. Load the scenario and initial positions/knowledge.
2. Advance the world clock and draw seeded chance.
3. If an event can occur, ask the independent orchestrator session to choose an eligible, author-defined event or no event.
4. Each character receives only their own knowledge, current location, visible people and recent witnessed events. The same character resumes their own session each turn.
5. Accept one action: move to an adjacent location, say something, inspect the current location, or wait. The engine validates proposals and commits effects, not the LLM. Invalid actions become waits.
6. Persist the world and session IDs after each round. Optionally ask a separate narrator to create a prose draft from the recorded events.

Characters take turns sequentially with a rotating starting character. Event visibility is determined at emission time. Clues discovered by inspection are private to the discovering character. The example intentionally uses Korean dialogue and narration.

## Files

- `src/types.ts` — shared types / agent contract
- `src/adapters.ts` — Claude, Codex, Antigravity, mock implementations
- `src/engine.ts` — world state, observations, seeded RNG, action validation
- `src/cli.ts` — scheduler, orchestration, session management and optional narrator
- `examples/station.json` — small, original example scenario
- `test/engine.test.ts` — offline tests

Each run produces:

- `checkpoint.json`: story, state, saved role/session IDs and RNG state
- `events.jsonl`: committed narrative events
- `trace.jsonl`: prompts, personas, model responses, chance draws and rejected proposals
- `manuscript.md`: optional draft; mock mode renders a factual event transcript rather than AI prose
- `workspaces/`: separate working directory per role

These directories may contain private creative material: do not commit or share them without reviewing. The fixture and engine code are intentionally generic.

## Prototype limitations

- Model/SDK live authentication and actual responses must be verified with your own local installations. Only mock and offline engine tests are verified here. Vendor packages are not pinned yet; pin tested versions when developing further.
- Independent sessions and filtered prompts are **logical isolation**, not an OS security boundary. Claude's built-in tools are disabled; Codex is configured read-only with network disabled and no approvals; Antigravity uses its documented sandbox option without bypass flags. User-level clients, plugins, hooks or disabled OS sandbox support can expose additional capabilities. Use a clean, trusted profile or separate OS sandbox/container for real confidentiality. Do not feed hostile stories or shared data to coding agents.
- Models may fail to follow action/role restrictions or narrators may invent text. Invalid JSON/actions are rejected but final prose still needs human review.
- Seeded event rolls are deterministic, but LLM outputs and provider sessions are not. Exact replay requires preserved trace/events. Resume requires the original machine and provider sessions. An interrupted/failed run is marked in-progress and cannot be resumed safely by this MVP; inspect its trace and start a fresh run.
- Actions, locations, clues and event choices are deliberately small. No database, web UI, vector store, or complex actor scheduling. Add these only when the story needs them.

## Vendor documentation

- [Claude Agent SDK sessions](https://code.claude.com/docs/en/agent-sdk/sessions)
- [Codex SDK](https://github.com/openai/codex/tree/main/sdk/typescript)
- [Codex authentication](https://learn.chatgpt.com/docs/auth?surface=cli)
- [Antigravity headless mode](https://antigravity.google/docs/cli/headless/)
- [Antigravity authentication](https://antigravity.google/docs/install/)
