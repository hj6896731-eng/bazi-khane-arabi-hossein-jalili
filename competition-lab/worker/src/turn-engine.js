// Core model for alternating three-question turns.
// Question content and match settings are supplied by the caller; this module
// deliberately does not choose stage count, timers, scoring, or replacement costs.

export const QUESTIONS_PER_TURN = 3;

function assert(condition, message) {
  if (!condition) throw new TypeError(message);
}

export function createTurnMatch({ players, turns }) {
  assert(Array.isArray(players) && players.length === 2, "دقیقاً دو بازیکن لازم است.");
  const ids = players.map(player => player?.id);
  assert(ids.every(id => typeof id === "string" && id.length > 0), "شناسهٔ هر بازیکن الزامی است.");
  assert(new Set(ids).size === 2, "شناسهٔ بازیکنان باید متفاوت باشد.");
  assert(Array.isArray(turns) && turns.length > 0, "فهرست نوبت‌ها الزامی است.");

  turns.forEach((turn, index) => {
    const expectedPlayerId = ids[index % 2];
    assert(turn?.playerId === expectedPlayerId, "نوبت‌ها باید به‌ترتیب بین دو بازیکن جابه‌جا شوند.");
    assert(Array.isArray(turn.questions) && turn.questions.length === QUESTIONS_PER_TURN,
      "هر نوبت باید دقیقاً سه سؤال داشته باشد.");
    const questionIds = turn.questions.map(question => question?.id);
    assert(questionIds.every(id => typeof id === "string" && id.length > 0),
      "شناسهٔ هر سؤال الزامی است.");
    assert(new Set(questionIds).size === questionIds.length, "شناسهٔ سؤال‌های هر نوبت باید یکتا باشد.");
    turn.questions.forEach(question => {
      assert(Array.isArray(question.options) && question.options.length === 4,
        "هر سؤال باید چهار گزینه داشته باشد.");
      assert(Number.isInteger(question.correct) && question.correct >= 0 && question.correct < 4,
        "پاسخ صحیح سؤال معتبر نیست.");
    });
  });

  return {
    status: "playing",
    players: players.map(player => ({ id: player.id, name: String(player.name || ""), score: 0 })),
    turns: turns.map(turn => ({
      playerId: turn.playerId,
      questions: turn.questions.map(question => ({
        id: question.id,
        prompt: question.prompt,
        options: [...question.options],
        correct: question.correct
      }))
    })),
    turnIndex: 0,
    questionIndex: 0,
    turnStarted: false,
    answers: []
  };
}

export function turnSnapshotFor(state, playerId) {
  if (state.status !== "playing") return { status: state.status };
  const turn = state.turns[state.turnIndex];
  if (turn.playerId !== playerId) {
    return {
      status: "waiting_for_opponent",
      turnNumber: state.turnIndex + 1,
      activePlayerId: turn.playerId,
      questionIndex: state.questionIndex
    };
  }
  if (!state.turnStarted) {
    const previousTurn = state.turnIndex > 0 ? state.turns[state.turnIndex - 1] : null;
    const previousTurnReport = previousTurn ? {
      playerId: previousTurn.playerId,
      answers: previousTurn.questions.map((q, index) => {
        const answer = state.answers.find(item =>
          item.turnIndex === state.turnIndex - 1 && item.questionId === q.id
        );
        return { questionNumber: index + 1, outcome: answer?.outcome || "missing", timedOut: !!answer?.timedOut };
      })
    } : null;
    return { status: "your_turn_not_started", turnNumber: state.turnIndex + 1,
      questionsPerTurn: QUESTIONS_PER_TURN, previousTurnReport };
  }
  const question = turn.questions[state.questionIndex];
  return {
    status: "your_turn",
    turnNumber: state.turnIndex + 1,
    questionNumber: state.questionIndex + 1,
    questionsPerTurn: QUESTIONS_PER_TURN,
    question: { id: question.id, prompt: question.prompt, options: [...question.options] }
  };
}

export function startTurn(state, { playerId }) {
  assert(state.status === "playing", "مسابقه در حال پاسخ‌گویی نیست.");
  const turn = state.turns[state.turnIndex];
  assert(turn.playerId === playerId, "اکنون نوبت این بازیکن نیست.");
  assert(!state.turnStarted, "این نوبت قبلاً شروع شده است.");
  state.turnStarted = true;
  return { status: state.status, turnIndex: state.turnIndex, questionIndex: state.questionIndex };
}

export function submitTurnAnswer(state, { playerId, questionId, optionIndex }) {
  assert(state.status === "playing", "مسابقه در حال پاسخ‌گویی نیست.");
  const turn = state.turns[state.turnIndex];
  assert(turn.playerId === playerId, "اکنون نوبت این بازیکن نیست.");
  assert(state.turnStarted, "ابتدا باید نوبت خود را شروع کنید.");
  assert(!state.answers.some(answer =>
    answer.turnIndex === state.turnIndex && answer.questionId === questionId),
  "پاسخ این سؤال قبلاً ثبت شده است.");
  const question = turn.questions[state.questionIndex];
  assert(question && question.id === questionId, "این سؤال مربوط به نوبت فعلی نیست.");
  assert(Number.isInteger(optionIndex) && optionIndex >= 0 && optionIndex < question.options.length,
    "گزینهٔ انتخاب‌شده معتبر نیست.");

  const isCorrect = optionIndex === question.correct;
  state.answers.push({
    turnIndex: state.turnIndex,
    questionIndex: state.questionIndex,
    playerId,
    questionId,
    optionIndex,
    outcome: isCorrect ? "correct" : "wrong"
  });

  if (state.questionIndex + 1 < QUESTIONS_PER_TURN) {
    state.questionIndex++;
  } else if (state.turnIndex + 1 < state.turns.length) {
    state.turnIndex++;
    state.questionIndex = 0;
    state.turnStarted = false;
  } else {
    state.status = "finished";
  }

  return { outcome: isCorrect ? "correct" : "wrong", status: state.status,
    turnIndex: state.turnIndex, questionIndex: state.questionIndex };
}


function advanceTurnQuestion(state) {
  if (state.questionIndex + 1 < QUESTIONS_PER_TURN) {
    state.questionIndex++;
  } else if (state.turnIndex + 1 < state.turns.length) {
    state.turnIndex++;
    state.questionIndex = 0;
    state.turnStarted = false;
  } else {
    state.status = "finished";
  }
}

// A server-side timeout is recorded as a wrong answer and advances the same
// state machine as an ordinary answer. Scoring policy remains caller-owned.
export function expireTurnQuestion(state, { playerId, questionId }) {
  assert(state.status === "playing", "مسابقه در حال پاسخ‌گویی نیست.");
  const turn = state.turns[state.turnIndex];
  assert(turn.playerId === playerId, "اکنون نوبت این بازیکن نیست.");
  assert(state.turnStarted, "ابتدا باید نوبت خود را شروع کنید.");
  assert(!state.answers.some(answer =>
    answer.turnIndex === state.turnIndex && answer.questionId === questionId),
  "برای این سؤال قبلاً پاسخی ثبت شده است.");
  const question = turn.questions[state.questionIndex];
  assert(question && question.id === questionId, "این سؤال مربوط به نوبت فعلی نیست.");
  state.answers.push({
    turnIndex: state.turnIndex,
    questionIndex: state.questionIndex,
    playerId,
    questionId,
    optionIndex: null,
    outcome: "wrong",
    timedOut: true
  });
  advanceTurnQuestion(state);
  return { outcome: "wrong", timedOut: true, status: state.status,
    turnIndex: state.turnIndex, questionIndex: state.questionIndex };
}
