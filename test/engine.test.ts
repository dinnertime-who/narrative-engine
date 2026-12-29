import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { validateStory, createWorld, observe, applyAction, nextRandom, fireEvent, parseAction } from "../src/engine.ts";
import { mock } from "../src/adapters.ts";
import type { Story } from "../src/types.ts";

const story = validateStory(JSON.parse(readFileSync(new URL("../examples/station.json", import.meta.url), "utf8")) as Story);
const [min, yun, seo] = story.characters;

test("initial observation contains own knowledge, never other personas or secrets", () => {
  const world = createWorld(story);
  const view = observe(story, world, min);
  assert.deepEqual(view.self.knowledge, min.knowledge);
  assert.ok(!JSON.stringify(view).includes(yun.knowledge[0]));
  assert.ok(!JSON.stringify(view).includes(seo.knowledge[0]));
  assert.deepEqual(view.people.map(p => p.id), ["yun"]);
});

test("world events are visible only to people present at their occurrence", () => {
  const world = createWorld(story);
  fireEvent(story, world, "light");
  assert.equal(observe(story, world, seo).events.length, 0);
  applyAction(story, world, seo, { type: "move", to: "hall" });
  assert.ok(!observe(story, world, seo).events.some(e => e.type === "world"));
  assert.ok(observe(story, world, min).events.some(e => e.type === "world"));
  assert.throws(() => fireEvent(story, world, "light"));
});

test("private inspections do not reveal clues to nearby characters", () => {
  const world = createWorld(story);
  applyAction(story, world, min, { type: "inspect" });
  const clue = story.locations[0].clues![0];
  assert.ok(observe(story, world, min).self.knowledge.includes(clue));
  assert.ok(!JSON.stringify(observe(story, world, yun)).includes(clue));
});

test("invalid moves and malformed actions are rejected without changing the world", () => {
  const world = createWorld(story);
  assert.throws(() => applyAction(story, world, min, { type: "move", to: "secret-room" }));
  assert.equal(world.positions[min.id], "hall");
  assert.throws(() => parseAction('{"type":"say","text":123}'));
  assert.throws(() => parseAction('{"type":"teleport","to":"platform"}'));
});

test("seeded random draws reproduce the next sequence from a checkpoint", () => {
  const a = createWorld(story);
  const b = createWorld(story);
  const draw = (w: typeof a) => Array.from({ length: 10 }, () => nextRandom(w));
  assert.deepEqual(draw(a), draw(b));
  const saved = JSON.parse(JSON.stringify(a));
  assert.deepEqual(draw(a), draw(saved));
});

test("mock character sessions are independent and stable across turns", async () => {
  const world = createWorld(story);
  const common = { spec: { provider: "mock" as const }, persona: "test", prompt: "action", workspace: "." };
  const a = await mock.run({ ...common, actor: min.id, data: observe(story, world, min) });
  const b = await mock.run({ ...common, actor: yun.id, data: observe(story, world, yun) });
  const next = await mock.run({ ...common, actor: min.id, session: a.session, data: observe(story, world, min) });
  assert.notEqual(a.session.id, b.session.id);
  assert.equal(a.session.id, next.session.id);
  assert.doesNotThrow(() => parseAction(next.text));
});
