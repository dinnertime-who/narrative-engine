import type { Action, Character, Location, Observation, Story, World, WorldEvent } from "./types.ts";

const providers = new Set(["mock", "claude", "codex", "antigravity"]);
const validId = (s: unknown) => typeof s === "string" && /^[a-zA-Z0-9_-]+$/.test(s) && !["__proto__", "constructor", "prototype"].includes(s);
const check = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };

export function validateStory(s: Story) {
  check(s && typeof s.title === "string" && typeof s.premise === "string", "Invalid story title or premise");
  check(Number.isSafeInteger(s.seed) && s.seed >= 0 && s.seed <= 0xffffffff, "seed must be a uint32");
  check(Number.isFinite(s.eventChance) && s.eventChance >= 0 && s.eventChance <= 1, "eventChance must be between 0 and 1");
  for (const [label, items] of [["location", s.locations], ["character", s.characters], ["event", s.events]] as const) {
    check(Array.isArray(items) && (label === "event" || items.length > 0), `Missing ${label}s`);
    check(items.every(x => validId(x.id)) && new Set(items.map(x => x.id)).size === items.length, `Invalid or duplicate ${label} IDs`);
  }
  const ids = new Set(s.locations.map(l => l.id));
  for (const l of s.locations) {
    check(typeof l.name === "string" && typeof l.description === "string", `Invalid location ${l.id}`);
    check(Array.isArray(l.exits) && l.exits.every(x => ids.has(x)), `Invalid exits: ${l.id}`);
    check(!l.clues || (Array.isArray(l.clues) && l.clues.every(x => typeof x === "string")), `Invalid clues: ${l.id}`);
  }
  for (const c of s.characters) {
    check(ids.has(c.start), `Unknown start location: ${c.id}`);
    check(typeof c.name === "string" && typeof c.persona === "string" && Array.isArray(c.knowledge) && c.knowledge.every(x => typeof x === "string"), `Invalid persona: ${c.id}`);
  }
  for (const agent of [...s.characters, s.orchestrator, s.narrator]) check(agent && providers.has(agent.provider), "Invalid provider");
  for (const e of s.events) check((!e.location || ids.has(e.location)) && typeof e.text === "string", `Invalid event: ${e.id}`);
  return s;
}

export function createWorld(story: Story): World {
  return {
    tick: 0,
    randomState: story.seed >>> 0,
    positions: Object.fromEntries(story.characters.map(c => [c.id, c.start])),
    knownClues: Object.fromEntries(story.characters.map(c => [c.id, []])),
    usedEvents: [],
    events: [],
  };
}

// Mulberry32: deterministic for the same random state. Model outputs are not seeded.
export function nextRandom(world: World): number {
  world.randomState = (world.randomState + 0x6D2B79F5) >>> 0;
  let t = world.randomState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const localPeople = (story: Story, world: World, location: string) =>
  story.characters.filter(c => world.positions[c.id] === location).map(c => c.id);

function locationOf(story: Story, world: World, character: Character): Location {
  const found = story.locations.find(l => l.id === world.positions[character.id]);
  if (!found) throw new Error("Invalid world location");
  return found;
}

export function observe(story: Story, world: World, character: Character): Observation {
  const l = locationOf(story, world, character);
  return {
    tick: world.tick,
    self: { id: character.id, name: character.name, knowledge: [...character.knowledge, ...world.knownClues[character.id]] },
    location: { id: l.id, name: l.name, description: l.description },
    exits: l.exits.map(id => ({ id, name: story.locations.find(l => l.id === id)!.name })),
    people: story.characters.filter(c => c.id !== character.id && world.positions[c.id] === l.id)
      .map(c => ({ id: c.id, name: c.name })),
    // Visibility is captured when the event occurs, not when observing it later.
    events: world.events.filter(e => e.visibleTo.includes(character.id))
      .slice(-12).map(({ seq, tick, type, actor, text }) => ({ seq, tick, type, actor, text })),
  };
}

function emit(world: World, event: Omit<WorldEvent, "seq" | "tick">) {
  const record: WorldEvent = { ...event, seq: world.events.length + 1, tick: world.tick };
  world.events.push(record);
  return record;
}

export function fireEvent(story: Story, world: World, eventId: string) {
  const candidate = story.events.find(e => e.id === eventId);
  if (!candidate || world.usedEvents.includes(eventId)) throw new Error("Invalid or previously used event ID");
  world.usedEvents.push(eventId);
  return emit(world, {
    type: "world",
    location: candidate.location,
    text: candidate.text,
    visibleTo: candidate.location ? localPeople(story, world, candidate.location) : story.characters.map(c => c.id),
  });
}

export function parseObject(text: string): Record<string, unknown> {
  const cleaned = text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, "");
  const value: unknown = JSON.parse(cleaned);
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected one JSON object");
  return value as Record<string, unknown>;
}

export function parseAction(text: string): Action {
  const v = parseObject(text);
  if (v.type === "wait" || v.type === "inspect") return { type: v.type };
  if (v.type === "move" && typeof v.to === "string") return { type: "move", to: v.to };
  if (v.type === "say" && typeof v.text === "string" && v.text.trim() && v.text.length <= 500) return { type: "say", text: v.text.trim() };
  throw new Error("Invalid action");
}

export function applyAction(story: Story, world: World, c: Character, action: Action) {
  const l = locationOf(story, world, c);
  const base = { actor: c.id, location: l.id };
  switch (action.type) {
    case "move": {
      if (!l.exits.includes(action.to)) throw new Error(`${c.id}: location is not reachable`);
      const before = localPeople(story, world, l.id);
      world.positions[c.id] = action.to;
      const target = locationOf(story, world, c);
      return emit(world, {
        ...base, type: "move",
        text: `${c.name}은(는) ${l.name}에서 ${target.name}(으)로 이동했다.`,
        visibleTo: [...new Set([...before, ...localPeople(story, world, target.id)])],
      });
    }
    case "say":
      return emit(world, { ...base, type: "say", text: `${c.name}: "${action.text}"`, visibleTo: localPeople(story, world, l.id) });
    case "inspect": {
      const clue = l.clues?.find(value => !world.knownClues[c.id].includes(value));
      if (clue) world.knownClues[c.id].push(clue);
      return emit(world, { ...base, type: "inspect", text: clue ? `${c.name}이(가) 발견했다: ${clue}` : `${c.name}은(는) 새로운 단서를 찾지 못했다.`, visibleTo: [c.id] });
    }
    case "wait":
      return emit(world, { ...base, type: "wait", text: `${c.name}은(는) 잠시 기다렸다.`, visibleTo: [c.id] });
    default:
      throw new Error("Unknown action");
  }
}
