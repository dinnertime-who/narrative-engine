export type Provider = "mock" | "claude" | "codex" | "antigravity";

export interface AgentSpec {
  provider: Provider;
  model?: string;
}
export interface Character extends AgentSpec {
  id: string;
  name: string;
  persona: string;
  start: string;
  knowledge: string[];
}
export interface Location {
  id: string;
  name: string;
  description: string;
  exits: string[];
  clues?: string[];
}
export interface EventCandidate {
  id: string;
  location?: string; // omitted = all characters hear it
  text: string;
}
export interface Story {
  title: string;
  premise: string;
  seed: number;
  eventChance: number;
  locations: Location[];
  characters: Character[];
  events: EventCandidate[];
  orchestrator: AgentSpec;
  narrator: AgentSpec;
}
export type Action =
  | { type: "wait" }
  | { type: "move"; to: string }
  | { type: "say"; text: string }
  | { type: "inspect" };

export interface WorldEvent {
  seq: number;
  tick: number;
  type: "world" | "move" | "say" | "inspect" | "wait";
  actor?: string;
  location?: string;
  text: string;
  visibleTo: string[];
}
export interface World {
  tick: number;
  randomState: number;
  positions: Record<string, string>;
  knownClues: Record<string, string[]>;
  usedEvents: string[];
  events: WorldEvent[];
}
export interface Session {
  provider: Provider;
  id: string;
}
export interface AgentTurn {
  actor: string;
  spec: AgentSpec;
  persona: string;
  prompt: string;
  data: unknown;
  workspace: string;
  session?: Session;
}
export interface AgentResult {
  session: Session;
  text: string;
}
export interface AgentAdapter {
  run(turn: AgentTurn): Promise<AgentResult>;
}
export interface Observation {
  tick: number;
  self: { id: string; name: string; knowledge: string[] };
  location: { id: string; name: string; description: string };
  exits: { id: string; name: string }[];
  people: { id: string; name: string }[];
  events: { seq: number; tick: number; type: WorldEvent["type"]; actor?: string; text: string }[];
}
