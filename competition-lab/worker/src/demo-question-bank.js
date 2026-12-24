// Temporary fixture for integration testing only; not the official question bank.
export const DEMO_TURNS = [
  [
    { id: "demo-01", prompt: "معنی «مَدرَسَة» چیست؟", options: ["مدرسه", "دانش‌آموز", "کتاب", "معلم"], correct: 0 },
    { id: "demo-02", prompt: "کدام واژه به معنی «کتاب» است؟", options: ["قَلَم", "کِتاب", "باب", "بَیت"], correct: 1 },
    { id: "demo-03", prompt: "معنی «مُعَلِّم» چیست؟", options: ["دانش‌آموز", "دوست", "معلم", "مدیر"], correct: 2 }
  ],
  [
    { id: "demo-04", prompt: "کدام گزینه فعل ماضی است؟", options: ["یَکتُبُ", "اُکتُبْ", "کَتَبَ", "کاتِب"], correct: 2 },
    { id: "demo-05", prompt: "ترجمه «لا تَذهَبْ» چیست؟", options: ["نرو", "می‌روی", "رفت", "برو"], correct: 0 },
    { id: "demo-06", prompt: "کدام ضمیر برای «آن‌ها» است؟", options: ["هُوَ", "أنتِ", "هُم", "نَحنُ"], correct: 2 }
  ],
  [
    { id: "demo-07", prompt: "جمع «طالِب» کدام است؟", options: ["طالِبان", "طُلّاب", "مَطلَب", "طالِبَة"], correct: 1 },
    { id: "demo-08", prompt: "معنی «جَمیل» چیست؟", options: ["زیبا", "بزرگ", "نزدیک", "سریع"], correct: 0 },
    { id: "demo-09", prompt: "کدام واژه به معنی «خانه» است؟", options: ["مَدرَسَة", "مَسجِد", "بَیت", "سُوق"], correct: 2 }
  ],
  [
    { id: "demo-10", prompt: "کدام گزینه ضمیر مخاطب جمع است؟", options: ["هُم", "أنتُم", "هُنَّ", "هِيَ"], correct: 1 },
    { id: "demo-11", prompt: "معنی «یَذهَبونَ» چیست؟", options: ["رفتند", "برو", "می‌روند", "می‌رویم"], correct: 2 },
    { id: "demo-12", prompt: "مفرد «کُتُب» کدام است؟", options: ["کاتِب", "کِتاب", "مَکتَب", "مَکتَبة"], correct: 1 }
  ]
];
export const DEMO_MATCH_SETTINGS = Object.freeze({
  questionDurationMs: 20_000,
  correctAnswerPoints: 10,
  feedbackDurationMs: 900,
  finishedRetentionMs: 30 * 60 * 1000
});
