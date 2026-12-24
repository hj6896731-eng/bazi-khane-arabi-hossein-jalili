import test from "node:test";
import assert from "node:assert/strict";
import { MatchRoom, JoinRateLimit } from "../src/index.js";

function makeHarness() {
  const values = new Map();
  const sockets = [];
  const alarms = { current: null, deleted: false };
  const storage = {
    async get(key) { return values.get(key); },
    async put(key, value) { values.set(key, structuredClone(value)); },
    async delete(key) { values.delete(key); },
    async setAlarm(time) { alarms.current = time; alarms.deleted = false; },
    async deleteAlarm() { alarms.current = null; alarms.deleted = true; }
  };
  const ctx = {
    storage,
    getWebSockets() { return sockets; },
    acceptWebSocket() {}
  };
  const room = new MatchRoom(ctx, {});
  room.state = {
    code: "ABC234", grade: "7", status: "playing",
    players: [
      { id: "p1", token: "t1", name: "بازیکن یک", score: 0, connected: true, connectionId: "c1", answeredCurrent: false },
      { id: "p2", token: "t2", name: "بازیکن دو", score: 0, connected: true, connectionId: "c2", answeredCurrent: false }
    ],
    questions: [
      { id: "q1", prompt: "پرسش یک", options: ["الف", "ب", "ج", "د"], correct: 1 },
      { id: "q2", prompt: "پرسش دو", options: ["الف", "ب", "ج", "د"], correct: 0 }
    ],
    questionIndex: 0, deadline: Date.now() + 20000, durationMs: 20000
  };
  const socket = (playerId, connectionId) => ({
    attachment: { playerId, connectionId },
    deserializeAttachment() { return this.attachment; },
    sent: [],
    send(message) { this.sent.push(JSON.parse(message)); }
  });
  return { room, sockets, alarms, socket };
}

test("a correct answer scores once; duplicate answer is ignored", async () => {
  const h = makeHarness();
  const ws = h.socket("p1", "c1");
  await h.room.webSocketMessage(ws, JSON.stringify({ type: "answer", questionId: "q1", optionIndex: 1 }));
  assert.equal(h.room.state.players[0].score, 10);
  assert.equal(h.room.state.players[0].answeredCurrent, true);
  await h.room.webSocketMessage(ws, JSON.stringify({ type: "answer", questionId: "q1", optionIndex: 1 }));
  assert.equal(h.room.state.players[0].score, 10);
});

test("a superseded socket cannot submit an answer", async () => {
  const h = makeHarness();
  h.room.state.players[0].connectionId = "new-connection";
  const oldSocket = h.socket("p1", "old-connection");
  await h.room.webSocketMessage(oldSocket, JSON.stringify({ type: "answer", questionId: "q1", optionIndex: 1 }));
  assert.equal(h.room.state.players[0].score, 0);
  assert.equal(h.room.state.players[0].answeredCurrent, false);
});

test("a late answer is not scored and advances the question", async () => {
  const h = makeHarness();
  h.room.state.deadline = Date.now() - 1;
  const ws = h.socket("p1", "c1");
  await h.room.webSocketMessage(ws, JSON.stringify({ type: "answer", questionId: "q1", optionIndex: 1 }));
  assert.equal(h.room.state.players[0].score, 0);
  assert.equal(h.room.state.questionIndex, 1);
});

test("the alarm advances the round and sets a new deadline", async () => {
  const h = makeHarness();
  h.room.state.deadline = Date.now() - 1;
  await h.room.alarm();
  assert.equal(h.room.state.questionIndex, 1);
  assert.equal(h.room.state.players.every(p => !p.answeredCurrent), true);
  assert.ok(h.alarms.current > Date.now());
});

test("advancing past the final question finishes the match and deletes the alarm", async () => {
  const h = makeHarness();
  h.room.state.questionIndex = h.room.state.questions.length - 1;
  await h.room.advance();
  assert.equal(h.room.state.status, "finished");
  assert.equal(h.room.state.deadline, null);
  assert.ok(h.alarms.current > Date.now());
});

test("closing an old socket does not disconnect the replacement socket", async () => {
  const h = makeHarness();
  h.room.state.players[0].connectionId = "new-connection";
  const oldSocket = h.socket("p1", "old-connection");
  await h.room.webSocketClose(oldSocket);
  assert.equal(h.room.state.players[0].connected, true);
  assert.equal(h.room.state.players[0].connectionId, "new-connection");
});


test("a third player cannot join a full room", async () => {
  const h = makeHarness();
  const response = await h.room.fetch(new Request("https://room.internal/join", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "بازیکن سوم", grade: "7" })
  }));
  assert.equal(response.status, 409);
});

test("an unused waiting room expires after its invitation window", async () => {
  const h = makeHarness();
  h.room.state.status = "waiting";
  h.room.state.waitingExpiresAt = Date.now() - 1;
  await h.room.alarm();
  assert.equal(h.room.state, null);
  assert.equal(h.alarms.deleted, true);
});

test("a disconnected player who misses the reconnect grace ends the match", async () => {
  const h = makeHarness();
  h.room.state.reconnectUntil = Date.now() - 1;
  await h.room.alarm();
  assert.equal(h.room.state, null);
  assert.equal(h.alarms.deleted, true);
});


test("join attempts are throttled after 120 requests in a ten-minute window", async () => {
  const values = new Map();
  const alarms = [];
  const ctx = {
    storage: {
      async get(key) { return values.get(key); },
      async put(key, value) { values.set(key, structuredClone(value)); },
      async setAlarm(time) { alarms.push(time); },
      async deleteAll() { values.clear(); }
    }
  };
  const limiter = new JoinRateLimit(ctx, {});
  for (let i = 0; i < 120; i++) {
    const response = await limiter.fetch(new Request("https://limit.internal/check", { method: "POST" }));
    assert.equal(response.status, 200);
  }
  const blocked = await limiter.fetch(new Request("https://limit.internal/check", { method: "POST" }));
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
});


test("finished room state is removed after its result retention window", async () => {
  const h = makeHarness();
  h.room.state.status = "finished";
  h.room.state.finishedExpiresAt = Date.now() - 1;
  await h.room.alarm();
  assert.equal(h.room.state, null);
  assert.equal(h.alarms.deleted, true);
});
