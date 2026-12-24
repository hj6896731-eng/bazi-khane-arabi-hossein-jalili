import test from "node:test";
import assert from "node:assert/strict";
import { createTurnMatch, turnSnapshotFor, submitTurnAnswer, expireTurnQuestion } from "../src/turn-engine.js";
import { TurnMatchRoom } from "../src/turn-room.js";
import worker from "../src/index.js";

const players = [{ id: "p1", name: "بازیکن یک" }, { id: "p2", name: "بازیکن دو" }];
const makeQuestions = prefix => [0, 1, 2].map(i => ({
  id: prefix + (i + 1), prompt: "سؤال " + (i + 1),
  options: ["الف", "ب", "ج", "د"], correct: 1
}));
const turns = [
  { playerId: "p1", questions: makeQuestions("a") },
  { playerId: "p2", questions: makeQuestions("b") },
  { playerId: "p1", questions: makeQuestions("c") },
  { playerId: "p2", questions: makeQuestions("d") }
];
const makeMatch = () => createTurnMatch({ players, turns });

test("each turn contains exactly three questions", () => {
  assert.throws(() => createTurnMatch({
    players, turns: [{ playerId: "p1", questions: makeQuestions("x").slice(0, 2) }]
  }), /سه سؤال/);
});

test("turns alternate between the two players", () => {
  assert.throws(() => createTurnMatch({
    players, turns: [
      { playerId: "p1", questions: makeQuestions("a") },
      { playerId: "p1", questions: makeQuestions("b") }
    ]
  }), /جابه‌جا/);
});

test("the opponent cannot see the active player's question", () => {
  const state = makeMatch();
  assert.equal(turnSnapshotFor(state, "p1").status, "your_turn");
  const opponentView = turnSnapshotFor(state, "p2");
  assert.equal(opponentView.status, "waiting_for_opponent");
  assert.equal("question" in opponentView, false);
});

test("only the player whose turn it is can answer", () => {
  const state = makeMatch();
  assert.throws(() => submitTurnAnswer(state, {
    playerId: "p2", questionId: "a1", optionIndex: 1
  }), /نوبت این بازیکن/);
});

test("three answers complete a turn and pass control to the opponent", () => {
  const state = makeMatch();
  for (const id of ["a1", "a2", "a3"]) {
    submitTurnAnswer(state, { playerId: "p1", questionId: id, optionIndex: 1 });
  }
  assert.equal(state.turnIndex, 1);
  assert.equal(state.questionIndex, 0);
  assert.equal(turnSnapshotFor(state, "p2").status, "your_turn");
});

test("a question cannot be answered twice", () => {
  const state = makeMatch();
  submitTurnAnswer(state, { playerId: "p1", questionId: "a1", optionIndex: 1 });
  assert.throws(() => submitTurnAnswer(state, {
    playerId: "p1", questionId: "a1", optionIndex: 1
  }), /قبلاً ثبت/);
});

test("the match finishes after the configured turns without assuming a turn count", () => {
  const state = makeMatch();
  for (const turn of turns) {
    for (const question of turn.questions) {
      submitTurnAnswer(state, {
        playerId: turn.playerId, questionId: question.id, optionIndex: 1
      });
    }
  }
  assert.equal(state.status, "finished");
  assert.equal(state.answers.length, 12);
});

test("a server timeout records a wrong answer and advances the turn", () => {
  const state = makeMatch();
  const result = expireTurnQuestion(state, { playerId: "p1", questionId: "a1" });
  assert.equal(result.outcome, "wrong");
  assert.equal(result.timedOut, true);
  assert.equal(state.answers[0].optionIndex, null);
  assert.equal(state.answers[0].timedOut, true);
  assert.equal(state.questionIndex, 1);
});

test("a timed-out third question passes the turn to the opponent", () => {
  const state = makeMatch();
  expireTurnQuestion(state, { playerId: "p1", questionId: "a1" });
  expireTurnQuestion(state, { playerId: "p1", questionId: "a2" });
  expireTurnQuestion(state, { playerId: "p1", questionId: "a3" });
  assert.equal(state.turnIndex, 1);
  assert.equal(state.questionIndex, 0);
  assert.equal(turnSnapshotFor(state, "p2").status, "your_turn");
});

test("Worker entrypoint and isolated Durable Object module load in Node", () => {
  assert.equal(typeof worker.fetch, "function");
  const room = new TurnMatchRoom({ storage: {} }, {});
  assert.equal(typeof room.snapshot, "function");
});

test("Durable Object snapshot never sends the active question to the opponent", () => {
  const room = new TurnMatchRoom({ storage: {} }, {});
  const match = makeMatch();
  room.state = {
    code: "ABCDEFGH", grade: "7", status: "playing",
    players: [{ id: "p1", name: "بازیکن یک", connected: true }, { id: "p2", name: "بازیکن دو", connected: true }],
    match, questionDeadline: Date.now() + 20000, feedback: null
  };
  const active = room.snapshot("p1");
  const opponent = room.snapshot("p2");
  assert.equal(active.turn.status, "your_turn");
  assert.equal(opponent.turn.status, "waiting_for_opponent");
  assert.equal("question" in opponent.turn, false);
});
