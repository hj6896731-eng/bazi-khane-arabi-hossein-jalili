export { TurnMatchRoom } from "./turn-room.js";
const QUESTIONS = [
  { id: "q1", prompt: "معنی «مَدرَسَة» چیست؟", options: ["مدرسه", "دانش‌آموز", "کتاب", "معلم"], correct: 0 },
  { id: "q2", prompt: "کدام گزینه فعل ماضی است؟", options: ["یَکتُبُ", "اُکتُبْ", "کَتَبَ", "کاتِب"], correct: 2 },
  { id: "q3", prompt: "جمع «طالِب» کدام است؟", options: ["طالِبان", "طُلّاب", "مَطلَب", "طالِبَة"], correct: 1 },
  { id: "q4", prompt: "ترجمه «لا تَذهَبْ» چیست؟", options: ["نرو", "می‌روی", "رفت", "برو"], correct: 0 },
  { id: "q5", prompt: "کدام ضمیر برای «آن‌ها» به‌کار می‌رود؟", options: ["هُوَ", "أنتِ", "هُم", "نَحنُ"], correct: 2 }
];
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const random = (n = 24) => {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
};
const roomCode = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join("");
};
const safeGrade = g => ["7", "8", "9"].includes(String(g)) ? String(g) : null;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/api/turn-rooms") {
      let body;
      try { body = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
      if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "ساختار اطلاعات ارسالی معتبر نیست." }, 400);
      const grade = safeGrade(body.grade);
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 30) : "";
      if (!grade || !name) return json({ error: "نام بازیکن و پایهٔ معتبر الزامی است." }, 400);
      for (let i = 0; i < 5; i++) {
        const code = roomCode();
        const stub = env.TURN_ROOMS.get(env.TURN_ROOMS.idFromName(code));
        const result = await stub.fetch("https://turn-room.internal/create", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ code, grade, name })
        });
        if (result.status !== 409) return new Response(await result.text(), { status: result.status, headers: { "content-type": "application/json; charset=utf-8" } });
      }
      return json({ error: "ساخت اتاق آزمایشی ممکن نشد؛ دوباره تلاش کنید." }, 503);
    }
    const turnMatch = url.pathname.match(/^\/api\/turn-rooms\/([A-HJ-NP-Z2-9]{8})\/(join|socket)$/);
    if (turnMatch) {
      const [, code, action] = turnMatch;
      const stub = env.TURN_ROOMS.get(env.TURN_ROOMS.idFromName(code));
      if (action === "join" && request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
        if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "ساختار اطلاعات ارسالی معتبر نیست." }, 400);
        const grade = safeGrade(body.grade);
        const name = typeof body.name === "string" ? body.name.trim().slice(0, 30) : "";
        if (!grade || !name) return json({ error: "نام بازیکن و پایهٔ معتبر الزامی است." }, 400);
        const clientIp = request.headers.get("CF-Connecting-IP") || "local";
        const limiter = env.LIMITS.get(env.LIMITS.idFromName(clientIp));
        const rateCheck = await limiter.fetch("https://limit.internal/check", { method: "POST" });
        if (!rateCheck.ok) return rateCheck;
        return stub.fetch("https://turn-room.internal/join", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, grade })
        });
      }
      if (action === "socket" && request.headers.get("Upgrade") === "websocket") {
        const token = url.searchParams.get("token") || "";
        return stub.fetch("https://turn-room.internal/socket?token=" + encodeURIComponent(token), request);
      }
    }
    if (request.method === "POST" && url.pathname === "/api/rooms") {
      let body;
      try { body = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
      if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "ساختار اطلاعات ارسالی معتبر نیست." }, 400);
      const grade = safeGrade(body.grade);
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 30) : "";
      if (!grade || !name) return json({ error: "نام بازیکن و پایهٔ معتبر الزامی است." }, 400);
      let code, stub;
      for (let i = 0; i < 5; i++) {
        code = roomCode();
        stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const result = await stub.fetch("https://room.internal/create", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ code, grade, name })
        });
        if (result.status !== 409) return new Response(await result.text(), { status: result.status, headers: { "content-type": "application/json; charset=utf-8" } });
      }
      return json({ error: "ساخت اتاق ممکن نشد؛ دوباره تلاش کنید." }, 503);
    }
    const match = url.pathname.match(/^\/api\/rooms\/([A-HJ-NP-Z2-9]{8})\/(join|socket)$/);
    if (match) {
      const [, code, action] = match;
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      if (action === "join" && request.method === "POST") {
        let body;
        try { body = await request.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
        if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "ساختار اطلاعات ارسالی معتبر نیست." }, 400);
        const grade = safeGrade(body.grade);
        const name = typeof body.name === "string" ? body.name.trim().slice(0, 30) : "";
        if (!grade || !name) return json({ error: "نام بازیکن و پایهٔ معتبر الزامی است." }, 400);
        const clientIp = request.headers.get("CF-Connecting-IP") || "local";
        const limiter = env.LIMITS.get(env.LIMITS.idFromName(clientIp));
        const rateCheck = await limiter.fetch("https://limit.internal/check", { method: "POST" });
        if (!rateCheck.ok) return rateCheck;
        return stub.fetch("https://room.internal/join", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, grade })
        });
      }
      if (action === "socket" && request.headers.get("Upgrade") === "websocket") {
        const token = url.searchParams.get("token") || "";
        return stub.fetch("https://room.internal/socket?token=" + encodeURIComponent(token), request);
      }
    }
    if (url.pathname.startsWith("/api/")) return json({ error: "مسیر API پیدا نشد." }, 404);
    return env.ASSETS.fetch(request);
  }
};

export class MatchRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.state = null;
  }

  async load() {
    if (!this.state) this.state = await this.ctx.storage.get("state") || null;
    return this.state;
  }

  async save() {
    await this.ctx.storage.put("state", this.state);
  }

  snapshot(forPlayerId) {
    const s = this.state;
    if (!s) return { status: "missing" };
    const player = s.players.find(p => p.id === forPlayerId);
    return {
      code: s.code, grade: s.grade, status: s.status,
      players: s.players.map(p => ({ id: p.id, name: p.name, score: p.score, connected: p.connected })),
      questionIndex: s.questionIndex, totalQuestions: s.questions.length,
      question: s.status === "playing" ? (() => {
        const q = s.questions[s.questionIndex];
        return q ? { id: q.id, prompt: q.prompt, options: q.options } : null;
      })() : null,
      deadline: s.deadline,
      myAnswerSubmitted: !!player?.answeredCurrent,
      result: s.status === "finished" ? {
        winner: s.players[0].score === s.players[1].score ? "draw" :
          (s.players[0].score > s.players[1].score ? s.players[0].id : s.players[1].id),
        scores: s.players.map(p => ({ id: p.id, name: p.name, score: p.score }))
      } : null
    };
  }

  broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment();
      try { ws.send(JSON.stringify({ type: "state", state: this.snapshot(attachment.playerId) })); } catch {}
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/create") {
      const body = await request.json();
      await this.load();
      if (this.state) return json({ error: "کد اتاق تکراری است." }, 409);
      const player = { id: crypto.randomUUID(), token: random(), name: body.name, score: 0, connected: false, answeredCurrent: false };
      this.state = {
        code: body.code, grade: body.grade, status: "waiting", players: [player],
        questions: QUESTIONS, questionIndex: 0, deadline: null, durationMs: 20000,
        waitingExpiresAt: Date.now() + 10 * 60 * 1000, reconnectUntil: null, finishedExpiresAt: null
      };
      await this.save();
      await this.ctx.storage.setAlarm(this.state.waitingExpiresAt);
      return json({ code: body.code, token: player.token, playerId: player.id, status: "waiting" }, 201);
    }
    if (request.method === "POST" && url.pathname === "/join") {
      await this.load();
      if (!this.state) return json({ error: "اتاق پیدا نشد." }, 404);
      if (this.state.status === "waiting" && this.state.waitingExpiresAt && Date.now() >= this.state.waitingExpiresAt) {
        this.state.status = "expired";
        this.state.waitingExpiresAt = null;
        await this.save();
        this.broadcast();
        await this.ctx.storage.delete("state");
        await this.ctx.storage.deleteAlarm();
        this.state = null;
        return json({ error: "مهلت این اتاق تمام شده است؛ اتاق تازه‌ای بسازید." }, 410);
      }
      if (this.state.status === "expired") return json({ error: "مهلت این اتاق تمام شده است؛ اتاق تازه‌ای بسازید." }, 410);
      if (this.state.status !== "waiting" || this.state.players.length >= 2) return json({ error: "این اتاق دیگر ظرفیت پذیرش ندارد." }, 409);
      const body = await request.json();
      if (String(body.grade) !== this.state.grade) return json({ error: "فقط دانش‌آموزان همان پایه می‌توانند وارد این مسابقه شوند." }, 403);
      const player = { id: crypto.randomUUID(), token: random(), name: body.name, score: 0, connected: false, answeredCurrent: false };
      this.state.players.push(player);
      await this.save();
      return json({ code: this.state.code, token: player.token, playerId: player.id, status: this.state.status }, 201);
    }
    if (url.pathname === "/socket" && request.headers.get("Upgrade") === "websocket") {
      await this.load();
      if (!this.state) return json({ error: "اتاق پیدا نشد." }, 404);
      const token = url.searchParams.get("token") || "";
      const player = this.state.players.find(p => p.token === token);
      if (!player) return json({ error: "کد ورود معتبر نیست." }, 401);
      const pair = new WebSocketPair();
      const client = pair[0], server = pair[1];
      const connectionId = random(8);
      server.serializeAttachment({ playerId: player.id, connectionId });
      this.ctx.acceptWebSocket(server);
      player.connectionId = connectionId;
      player.connected = true;
      await this.save();
      if (this.state.players.length === 2 && this.state.players.every(p => p.connected) && this.state.status === "waiting") {
        this.state.status = "playing";
        this.state.waitingExpiresAt = null;
        this.state.deadline = Date.now() + this.state.durationMs;
        await this.save();
        await this.scheduleAlarm();
      } else if (this.state.status === "playing") {
        if (this.state.players.every(p => p.connected)) this.state.reconnectUntil = null;
        await this.save();
        await this.scheduleAlarm();
      }
      this.broadcast();
      return new Response(null, { status: 101, webSocket: client });
    }
    return json({ error: "مسیر پیدا نشد." }, 404);
  }

  async webSocketMessage(ws, message) {
    await this.load();
    if (!this.state || this.state.status !== "playing") return;
    const attachment = ws.deserializeAttachment();
    let data;
    try { data = JSON.parse(message); } catch { return; }
    if (data.type !== "answer" || data.questionId !== this.state.questions[this.state.questionIndex]?.id) return;
    if (this.state.deadline && Date.now() >= this.state.deadline) { await this.advance(); return; }
    const player = this.state.players.find(p => p.id === attachment.playerId);
    // Only the latest authenticated socket for this player may submit answers.
    if (!player || !player.connected || player.connectionId !== attachment.connectionId || player.answeredCurrent) return;
    const index = Number(data.optionIndex);
    if (!Number.isInteger(index) || index < 0 || index > 3) return;
    player.answeredCurrent = true;
    const question = this.state.questions[this.state.questionIndex];
    if (index === question.correct) player.score += 10;
    await this.save();
    if (this.state.players.every(p => p.answeredCurrent)) await this.advance();
    else this.broadcast();
  }

  async scheduleAlarm() {
    if (!this.state || ["expired", "abandoned"].includes(this.state.status)) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    if (this.state.status === "finished") {
      if (Number.isFinite(this.state.finishedExpiresAt)) await this.ctx.storage.setAlarm(this.state.finishedExpiresAt);
      else await this.ctx.storage.deleteAlarm();
      return;
    }
    const deadlines = [this.state.deadline, this.state.reconnectUntil, this.state.waitingExpiresAt].filter(Number.isFinite);
    if (deadlines.length) await this.ctx.storage.setAlarm(Math.min(...deadlines));
    else await this.ctx.storage.deleteAlarm();
  }

  async advance() {
    if (!this.state || this.state.status !== "playing") return;
    this.state.questionIndex++;
    if (this.state.questionIndex >= this.state.questions.length) {
      this.state.status = "finished";
      this.state.deadline = null;
      this.state.reconnectUntil = null;
      this.state.finishedExpiresAt = Date.now() + 30 * 60 * 1000;
    } else {
      this.state.players.forEach(p => p.answeredCurrent = false);
      this.state.deadline = Date.now() + this.state.durationMs;
    }
    await this.save();
    await this.scheduleAlarm();
    this.broadcast();
  }

  async alarm() {
    await this.load();
    if (!this.state) return;
    const now = Date.now();
    if (this.state.status === "waiting" && this.state.waitingExpiresAt && now >= this.state.waitingExpiresAt) {
      this.state.status = "expired";
      this.state.waitingExpiresAt = null;
      await this.ctx.storage.deleteAlarm();
      await this.save();
      this.broadcast();
      await this.ctx.storage.delete("state");
      this.state = null;
      return;
    }
    if (this.state.status === "playing" && this.state.reconnectUntil && now >= this.state.reconnectUntil) {
      this.state.status = "abandoned";
      this.state.deadline = null;
      this.state.reconnectUntil = null;
      await this.ctx.storage.deleteAlarm();
      await this.save();
      this.broadcast();
      await this.ctx.storage.delete("state");
      this.state = null;
      return;
    }
    if (this.state.status === "finished" && this.state.finishedExpiresAt && now >= this.state.finishedExpiresAt) {
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.delete("state");
      this.state = null;
      return;
    }
    if (this.state.status === "playing" && this.state.deadline && now >= this.state.deadline) {
      await this.advance();
      return;
    }
    await this.scheduleAlarm();
  }

  async webSocketClose(ws) {
    await this.load();
    const attachment = ws.deserializeAttachment();
    const player = this.state?.players.find(p => p.id === attachment.playerId);
    if (player && player.connectionId === attachment.connectionId) {
      player.connected = false;
      player.connectionId = null;
      if (this.state.status === "playing") this.state.reconnectUntil = Date.now() + 45 * 1000;
      await this.save();
      await this.scheduleAlarm();
      this.broadcast();
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}


export class JoinRateLimit {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    if (request.method !== "POST" || new URL(request.url).pathname !== "/check") {
      return json({ error: "مسیر پیدا نشد." }, 404);
    }
    const now = Date.now();
    const windowMs = 10 * 60 * 1000;
    const limit = 120;
    let state = await this.ctx.storage.get("rate-window");
    if (!state || now - state.startedAt >= windowMs) {
      state = { startedAt: now, count: 0 };
    }
    if (state.count >= limit) {
      const retryAfter = Math.max(1, Math.ceil((state.startedAt + windowMs - now) / 1000));
      return new Response(JSON.stringify({ error: "تعداد تلاش‌های ورود از این اینترنت زیاد شده است؛ کمی بعد دوباره تلاش کنید." }), {
        status: 429,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "retry-after": String(retryAfter) }
      });
    }
    state.count++;
    await this.ctx.storage.put("rate-window", state);
    await this.ctx.storage.setAlarm(state.startedAt + windowMs);
    return json({ allowed: true });
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
