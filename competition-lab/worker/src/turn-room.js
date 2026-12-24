import { createTurnMatch, turnSnapshotFor, startTurn, submitTurnAnswer, expireTurnQuestion } from "./turn-engine.js";
import { DEMO_TURNS, DEMO_MATCH_SETTINGS } from "./demo-question-bank.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const random = (n = 24) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, "0")).join("");
const safeGrade = g => ["7", "8", "9"].includes(String(g)) ? String(g) : null;

export class TurnMatchRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.state = null; }
  async load() {
    if (!this.state) this.state = await this.ctx.storage.get("turn-state") || null;
    // Preserve matches created before manual turn-start was introduced.
    if (this.state?.match && typeof this.state.match.turnStarted !== "boolean") {
      this.state.match.turnStarted = Number.isFinite(this.state.questionDeadline);
    }
    return this.state;
  }
  async save() { await this.ctx.storage.put("turn-state", this.state); }
  activePlayerId() {
    if (!this.state?.match || this.state.match.status !== "playing") return null;
    return this.state.match.turns[this.state.match.turnIndex].playerId;
  }
  snapshot(playerId) {
    const s = this.state;
    if (!s) return { status: "missing" };
    const player = s.players.find(p => p.id === playerId);
    const base = {
      code: s.code, grade: s.grade, status: s.status,
      players: s.players.map(p => ({ id: p.id, name: p.name, score: s.match?.players.find(x => x.id === p.id)?.score || 0, connected: p.connected })),
      demoOnly: true
    };
    if (s.status === "waiting" || s.status === "expired") return { ...base, waitingExpiresAt: s.waitingExpiresAt };
    if (s.status === "finished") {
      const scores = s.match.players.map(p => ({ id: p.id, name: p.name, score: p.score }));
      const winner = scores[0].score === scores[1].score ? "draw" : (scores[0].score > scores[1].score ? scores[0].id : scores[1].id);
      return { ...base, result: { winner, scores }, totalTurns: s.match.turns.length };
    }
    const turnView = turnSnapshotFor(s.match, playerId);
    const feedback = s.feedback?.playerId === playerId && s.feedback.until > Date.now()
      ? { outcome: s.feedback.outcome, timedOut: s.feedback.timedOut } : null;
    return {
      ...base, turn: turnView, turnNumber: s.match.turnIndex + 1,
      totalTurns: s.match.turns.length, questionDeadline: s.questionDeadline,
      feedback, myAnswerSubmitted: !!feedback
    };
  }
  broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      try { ws.send(JSON.stringify({ type: "state", state: this.snapshot(a.playerId) })); } catch {}
    }
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/create") {
      const body = await request.json(); await this.load();
      if (this.state) return json({ error: "کد اتاق تکراری است." }, 409);
      const p = { id: crypto.randomUUID(), token: random(), name: body.name, connected: false, connectionId: null };
      this.state = { code: body.code, grade: body.grade, status: "waiting", players: [p], match: null, feedback: null, questionDeadline: null, waitingExpiresAt: Date.now() + 10 * 60 * 1000, createdAt: Date.now() };
      await this.save(); await this.scheduleAlarm();
      return json({ code: body.code, token: p.token, playerId: p.id, status: "waiting", demoOnly: true }, 201);
    }
    if (request.method === "POST" && url.pathname === "/join") {
      await this.load();
      if (!this.state) return json({ error: "اتاق پیدا نشد." }, 404);
      if (this.state.status === "waiting" && Date.now() >= this.state.waitingExpiresAt) { this.state.status = "expired"; await this.save(); this.broadcast(); await this.ctx.storage.deleteAll(); this.state = null; return json({ error: "مهلت این اتاق آزمایشی تمام شده است." }, 410); }
      if (this.state.status !== "waiting" || this.state.players.length !== 1) return json({ error: "این اتاق دیگر ظرفیت پذیرش ندارد." }, 409);
      const body = await request.json();
      if (String(body.grade) !== this.state.grade) return json({ error: "فقط بازیکنان همان پایه می‌توانند وارد شوند." }, 403);
      const p = { id: crypto.randomUUID(), token: random(), name: body.name, connected: false, connectionId: null };
      this.state.players.push(p); await this.save();
      return json({ code: this.state.code, token: p.token, playerId: p.id, status: "waiting", demoOnly: true }, 201);
    }
    if (url.pathname === "/socket" && request.headers.get("Upgrade") === "websocket") {
      await this.load();
      if (!this.state) return json({ error: "اتاق پیدا نشد." }, 404);
      const token = url.searchParams.get("token") || "";
      const player = this.state.players.find(p => p.token === token);
      if (!player) return json({ error: "نشانهٔ ورود معتبر نیست." }, 401);
      const pair = new WebSocketPair(), client = pair[0], server = pair[1], connectionId = random(8);
      server.serializeAttachment({ playerId: player.id, connectionId });
      this.ctx.acceptWebSocket(server);
      player.connectionId = connectionId; player.connected = true;
      if (this.state.players.length === 2 && this.state.players.every(p => p.connected) && this.state.status === "waiting") {
        const ids = this.state.players.map(p => p.id);
        const turns = DEMO_TURNS.map((questions, i) => ({ playerId: ids[i % 2], questions }));
        this.state.match = createTurnMatch({ players: this.state.players, turns });
        this.state.status = "playing";
        this.state.waitingExpiresAt = null;
        this.state.questionDeadline = null;
      }
      await this.save(); await this.scheduleAlarm(); this.broadcast();
      return new Response(null, { status: 101, webSocket: client });
    }
    return json({ error: "مسیر پیدا نشد." }, 404);
  }
  async webSocketMessage(ws, message) {
    await this.load();
    if (!this.state || this.state.status !== "playing") return;
    const a = ws.deserializeAttachment();
    const p = this.state.players.find(x => x.id === a.playerId);
    if (!p || !p.connected || p.connectionId !== a.connectionId) return;
    let data; try { data = JSON.parse(message); } catch { return; }
    if (this.activePlayerId() !== p.id) return;
    if (data.type === "start_turn") {
      try { startTurn(this.state.match, { playerId: p.id }); } catch { return; }
      this.state.feedback = null;
      this.state.questionDeadline = Date.now() + DEMO_MATCH_SETTINGS.questionDurationMs;
      await this.save(); await this.scheduleAlarm(); this.broadcast();
      return;
    }
    if (data.type !== "answer" || typeof data.questionId !== "string") return;
    if (!Number.isFinite(this.state.questionDeadline)) return;
    if (Date.now() >= this.state.questionDeadline) { await this.expireCurrentQuestion(); return; }
    let result;
    const previousTurnIndex = this.state.match.turnIndex;
    try {
      result = submitTurnAnswer(this.state.match, { playerId: p.id, questionId: data.questionId, optionIndex: Number(data.optionIndex) });
    } catch { return; }
    if (result.outcome === "correct") {
      this.state.match.players.find(x => x.id === p.id).score += DEMO_MATCH_SETTINGS.correctAnswerPoints;
    }
    this.state.feedback = { playerId: p.id, outcome: result.outcome, timedOut: false, until: Date.now() + DEMO_MATCH_SETTINGS.feedbackDurationMs };
    if (result.status === "finished") {
      this.state.status = "finished";
      this.state.questionDeadline = null;
      this.state.finishedAt = Date.now();
    } else {
      this.state.questionDeadline = result.turnIndex === previousTurnIndex
        ? Date.now() + DEMO_MATCH_SETTINGS.questionDurationMs
        : null;
    }
    await this.save(); await this.scheduleAlarm(); this.broadcast();
  }
  async expireCurrentQuestion() {
    if (!this.state || this.state.status !== "playing") return;
    const playerId = this.activePlayerId();
    const turn = this.state.match.turns[this.state.match.turnIndex];
    const question = turn.questions[this.state.match.questionIndex];
    const previousTurnIndex = this.state.match.turnIndex;
    const result = expireTurnQuestion(this.state.match, { playerId, questionId: question.id });
    this.state.feedback = { playerId, outcome: "wrong", timedOut: true, until: Date.now() + DEMO_MATCH_SETTINGS.feedbackDurationMs };
    if (result.status === "finished") {
      this.state.status = "finished"; this.state.questionDeadline = null; this.state.finishedAt = Date.now();
    } else {
      this.state.questionDeadline = result.turnIndex === previousTurnIndex
        ? Date.now() + DEMO_MATCH_SETTINGS.questionDurationMs
        : null;
    }
    await this.save(); await this.scheduleAlarm(); this.broadcast();
  }
  async scheduleAlarm() {
    if (!this.state) return;
    const deadlines = [];
    if (this.state.status === "waiting" && Number.isFinite(this.state.waitingExpiresAt)) deadlines.push(this.state.waitingExpiresAt);
    if (this.state.status === "playing" && Number.isFinite(this.state.questionDeadline)) deadlines.push(this.state.questionDeadline);
    if (this.state.feedback && Number.isFinite(this.state.feedback.until)) deadlines.push(this.state.feedback.until);
    if (this.state.status === "finished" && Number.isFinite(this.state.finishedAt)) deadlines.push(this.state.finishedAt + DEMO_MATCH_SETTINGS.finishedRetentionMs);
    if (deadlines.length) await this.ctx.storage.setAlarm(Math.min(...deadlines));
    else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    await this.load(); if (!this.state) return;
    const now = Date.now();
    if (this.state.status === "waiting" && this.state.waitingExpiresAt && now >= this.state.waitingExpiresAt) {
      this.state.status = "expired"; await this.save(); this.broadcast(); await this.ctx.storage.deleteAll(); this.state = null; return;
    }
    if (this.state.status === "finished" && this.state.finishedAt && now >= this.state.finishedAt + DEMO_MATCH_SETTINGS.finishedRetentionMs) {
      await this.ctx.storage.deleteAll(); this.state = null; return;
    }
    let changed = false;
    if (this.state.feedback && now >= this.state.feedback.until) { this.state.feedback = null; changed = true; }
    if (this.state.status === "playing" && Number.isFinite(this.state.questionDeadline) && now >= this.state.questionDeadline) {
      await this.expireCurrentQuestion(); return;
    }
    if (changed) { await this.save(); this.broadcast(); }
    await this.scheduleAlarm();
  }
  async webSocketClose(ws) {
    await this.load();
    const a = ws.deserializeAttachment();
    const p = this.state?.players.find(x => x.id === a.playerId);
    if (p && p.connectionId === a.connectionId) {
      p.connected = false; p.connectionId = null;
      await this.save(); this.broadcast();
    }
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }
}
