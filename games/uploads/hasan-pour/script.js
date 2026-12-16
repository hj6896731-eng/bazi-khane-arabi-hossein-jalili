const questions = [
  { tag: 'ترجمه', text: '«الطّالِبُ يَذهَبُ إِلَى المَدرَسَةِ» یعنی چه؟', hint: 'معنی جمله را پیدا کن.', answers: ['دانش‌آموز به مدرسه می‌رود.', 'دانش‌آموز از مدرسه برمی‌گردد.', 'معلم به خانه می‌رود.', 'دانش‌آموز در خانه درس می‌خواند.'], correct: 0, explain: 'يَذهَبُ یعنی «می‌رود» و إِلَى یعنی «به‌سویِ».', dir: 'rtl' },
  { tag: 'واژگان', text: 'معنی واژه‌ی «مَکتَبَة» چیست؟', hint: 'این مکان پر از کتاب است!', answers: ['بیمارستان', 'کتابخانه', 'مدرسه', 'بازار'], correct: 1, explain: 'مَکتَبَة یعنی کتابخانه.' },
  { tag: 'قواعد', text: 'کدام گزینه ضمیر «آن‌ها» برای جمعِ مؤنث است؟', hint: 'به ضمیر جمع مؤنث دقت کن.', answers: ['هُوَ', 'هُم', 'هُنَّ', 'هِيَ'], correct: 2, explain: 'هُنَّ ضمیر «آن‌ها» برای جمع مؤنث است.' },
  { tag: 'ترجمه', text: '«نَحنُ نَلعَبُ کُرَةَ القَدَمِ» یعنی چه؟', hint: 'نَحنُ یعنی «ما».', answers: ['آن‌ها فوتبال بازی می‌کنند.', 'ما فوتبال بازی می‌کنیم.', 'شما فوتبال بازی می‌کنید.', 'من فوتبال بازی می‌کنم.'], correct: 1, explain: 'نَحنُ یعنی «ما» و نَلعَبُ یعنی «بازی می‌کنیم».', dir: 'rtl' },
  { tag: 'واژگان', text: '«قَریب» چه معنایی دارد؟', hint: 'متضادِ «بَعید» است.', answers: ['دور', 'نزدیک', 'زیبا', 'بزرگ'], correct: 1, explain: 'قَریب یعنی نزدیک؛ متضاد آن بَعید (دور) است.' },
  { tag: 'قواعد', text: 'فعل «کَتَبَ» در زمان گذشته یعنی چه؟', hint: 'به حرکت و ساخت فعل توجه کن.', answers: ['می‌نویسد', 'بنویس!', 'نوشت', 'نوشته است'], correct: 2, explain: 'کَتَبَ فعل ماضی و به معنی «نوشت» است.' },
  { tag: 'ترجمه', text: '«هذِهِ طالِبَةٌ مُجتَهِدَةٌ» یعنی چه؟', hint: 'هذِهِ برای اشاره به مؤنث است.', answers: ['این دانش‌آموزِ کوشا (دختر) است.', 'آن دانش‌آموزِ کوشا (پسر) است.', 'این معلمِ مهربان است.', 'آن دختر پزشک است.'], correct: 0, explain: 'هذِهِ یعنی «این» برای مؤنث و طالِبَةٌ یعنی دانش‌آموز دختر.', dir: 'rtl' },
  { tag: 'واژگان', text: 'جمعِ واژه‌ی «صَدیق» (دوست) کدام است؟', hint: 'یک واژه‌ی جمع مکسر را پیدا کن.', answers: ['صَدیقات', 'صَدیقون', 'أَصدِقاء', 'صَدیقَتان'], correct: 2, explain: 'جمع مکسرِ صَدیق، أَصدِقاء است.' },
  { tag: 'قواعد', text: 'در جمله‌ی «هُم یَذهَبونَ»، فعل برای چه کسی است؟', hint: 'به «هُم» و پایان فعل توجه کن.', answers: ['من می‌روم', 'آن‌ها می‌روند (مذکر)', 'آن‌ها می‌روند (مؤنث)', 'تو می‌روی'], correct: 1, explain: 'هُم یعنی «آن‌ها» برای مذکر و یَذهَبونَ یعنی «می‌روند».', dir: 'rtl' },
  { tag: 'چالش پایانی', text: 'معنی «مَن جَدَّ وَجَدَ» چیست؟', hint: 'یک ضرب‌المثل معروف عربی است!', answers: ['هر که تلاش کند، می‌یابد.', 'هر که بخندد، شاد است.', 'دانش، نور است.', 'دوست خوب، گنج است.'], correct: 0, explain: 'مَن جَدَّ وَجَدَ: هر کس تلاش کند، می‌یابد؛ یعنی جوینده یابنده است.', dir: 'rtl' }
];

const intro = document.getElementById('intro');
const quiz = document.getElementById('quiz');
const result = document.getElementById('result');
const answerLetters = ['الف', 'ب', 'ج', 'د'];
let questionIndex = 0;
let score = 0;
let correctCount = 0;
let streak = 0;
let bestStreak = 0;
let timeLeft = 15;
let timerId = null;
let locked = false;

function toPersianDigits(value) {
  return String(value).replace(/[0-9]/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
}

function startGame() {
  questionIndex = 0;
  score = 0;
  correctCount = 0;
  streak = 0;
  bestStreak = 0;
  intro.classList.add('hidden');
  result.classList.add('hidden');
  quiz.classList.remove('hidden');
  renderQuestion();
}

function renderQuestion() {
  clearInterval(timerId);
  locked = false;
  timeLeft = 15;
  const question = questions[questionIndex];
  document.getElementById('questionNumber').textContent = toPersianDigits(questionIndex + 1);
  document.getElementById('progressFill').style.width = `${((questionIndex + 1) / questions.length) * 100}%`;
  document.getElementById('score').textContent = toPersianDigits(score);
  document.getElementById('streak').innerHTML = `🔥 <strong>${toPersianDigits(streak)}</strong> پیاپی`;
  document.getElementById('bestStreak').textContent = toPersianDigits(bestStreak);
  document.getElementById('questionTag').textContent = question.tag;
  const questionText = document.getElementById('questionText');
  questionText.textContent = question.text;
  questionText.dir = question.dir || 'rtl';
  questionText.style.textAlign = question.dir === 'rtl' ? 'right' : 'right';
  document.getElementById('questionHint').textContent = question.hint;
  document.getElementById('feedback').textContent = '';
  document.getElementById('feedback').classList.remove('incorrect');
  document.getElementById('nextButton').classList.add('hidden');
  const answers = document.getElementById('answers');
  answers.replaceChildren();
  question.answers.forEach((answer, index) => {
    const button = document.createElement('button');
    button.className = 'answer-button';
    button.type = 'button';
    button.innerHTML = `<span class="answer-key">${answerLetters[index]}</span>${answer}`;
    button.addEventListener('click', () => chooseAnswer(index));
    answers.appendChild(button);
  });
  updateTimer();
  timerId = setInterval(() => {
    timeLeft -= 1;
    updateTimer();
    if (timeLeft <= 0) finishQuestion(null);
  }, 1000);
}

function updateTimer() {
  document.getElementById('timer').textContent = toPersianDigits(timeLeft);
  document.getElementById('timerCard').classList.toggle('urgent', timeLeft <= 5);
}

function chooseAnswer(index) {
  if (locked) return;
  finishQuestion(index);
}

function finishQuestion(selectedIndex) {
  if (locked) return;
  locked = true;
  clearInterval(timerId);
  const question = questions[questionIndex];
  const buttons = [...document.querySelectorAll('.answer-button')];
  buttons.forEach((button, index) => {
    button.disabled = true;
    if (index === question.correct) button.classList.add('correct');
    if (index === selectedIndex && selectedIndex !== question.correct) button.classList.add('wrong');
  });
  const feedback = document.getElementById('feedback');
  if (selectedIndex === question.correct) {
    const gained = 100 + timeLeft * 10 + streak * 20;
    score += gained;
    correctCount += 1;
    streak += 1;
    bestStreak = Math.max(bestStreak, streak);
    feedback.textContent = `آفرین! ${question.explain}  +${toPersianDigits(gained)} امتیاز`;
    feedback.classList.remove('incorrect');
  } else {
    streak = 0;
    feedback.textContent = `${selectedIndex === null ? 'زمان تمام شد! ' : 'این بار نه! '}${question.explain}`;
    feedback.classList.add('incorrect');
  }
  document.getElementById('score').textContent = toPersianDigits(score);
  document.getElementById('streak').innerHTML = `🔥 <strong>${toPersianDigits(streak)}</strong> پیاپی`;
  document.getElementById('bestStreak').textContent = toPersianDigits(bestStreak);
  const nextButton = document.getElementById('nextButton');
  nextButton.innerHTML = questionIndex === questions.length - 1 ? 'دیدن نتیجه <span>←</span>' : 'سؤال بعدی <span>←</span>';
  nextButton.classList.remove('hidden');
}

function showNext() {
  if (questionIndex < questions.length - 1) {
    questionIndex += 1;
    renderQuestion();
  } else {
    showResult();
  }
}

function showResult() {
  clearInterval(timerId);
  quiz.classList.add('hidden');
  result.classList.remove('hidden');
  document.getElementById('finalScore').textContent = toPersianDigits(score);
  document.getElementById('correctCount').textContent = `${toPersianDigits(correctCount)} از ${toPersianDigits(questions.length)}`;
  document.getElementById('finalBestStreak').textContent = toPersianDigits(bestStreak);
  let title = 'تلاش خوبی بود!';
  let message = 'هر مسابقه یک فرصت تازه برای یادگیری است. دوباره بازی کن و رکوردت را بهتر کن!';
  let medal = '💪';
  if (correctCount >= 9) {
    title = 'قهرمان عربی!'; medal = '🏆';
    message = 'فوق‌العاده بودی! تسلطت به عربی واقعاً تحسین‌برانگیز است.';
  } else if (correctCount >= 7) {
    title = 'درخشان بودی!'; medal = '🥇';
    message = 'آفرین! خیلی خوب از پس سؤال‌ها برآمدی. فقط یک قدم تا قهرمانی فاصله داری.';
  } else if (correctCount >= 4) {
    title = 'آفرین به تلاشت!'; medal = '🌟';
    message = 'شروع خوبی بود! جواب‌های درست را مرور کن و برای رکورد بهتر دوباره تلاش کن.';
  }
  document.getElementById('resultTitle').textContent = title;
  document.getElementById('resultMessage').textContent = message;
  document.getElementById('resultMedal').textContent = medal;
}

document.getElementById('startButton').addEventListener('click', startGame);
document.getElementById('restartButton').addEventListener('click', startGame);
document.getElementById('nextButton').addEventListener('click', showNext);
