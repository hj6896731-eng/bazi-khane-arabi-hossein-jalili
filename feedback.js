import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const config = window.BAZI_FEEDBACK_CONFIG || {};
const configured = /^https:\/\//.test(config.supabaseUrl || '') &&
  typeof config.supabaseAnonKey === 'string' && config.supabaseAnonKey.length > 20;

let studentClient = null;
let adminClient = null;
if (configured) {
  studentClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { storageKey: 'bazi-feedback-student-auth', persistSession: true, autoRefreshToken: true }
  });
  adminClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { storageKey: 'bazi-feedback-admin-auth', persistSession: true, autoRefreshToken: true }
  });
}

const style = document.createElement('style');
style.textContent = `
.feedback-open{display:inline-flex;align-items:center;justify-content:center;min-height:40px;margin-top:9px;padding:8px 13px;border:1px solid #6ce8bd;border-radius:10px;background:#102e36;color:#a8f4dc;font:700 13px Vazirmatn,Tahoma,sans-serif;cursor:pointer}
.feedback-open:hover{background:#17434a}
.feedback-overlay{position:fixed;inset:0;z-index:10000;display:none;align-items:center;justify-content:center;padding:14px;background:#020617cc;backdrop-filter:blur(5px)}
.feedback-overlay.open{display:flex}
.feedback-dialog{width:min(560px,100%);max-height:92vh;overflow:auto;padding:20px;border:1px solid #8271ce;border-radius:20px;background:linear-gradient(145deg,#171d49,#123b40);color:#f7f7ff;box-shadow:0 25px 80px #0009;font-family:Vazirmatn,Tahoma,sans-serif}
.feedback-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.feedback-head h3{margin:0 0 8px;font-size:20px}
.feedback-close{border:1px solid #69739e;border-radius:9px;background:#0d1532;color:white;padding:6px 11px;font:700 18px Tahoma;cursor:pointer}
.feedback-muted{color:#c3c9e2;font-size:12px;line-height:1.9}
.feedback-field{display:grid;gap:7px;margin:14px 0}
.feedback-field label{font-size:13px;font-weight:700;color:#e7e8fb}
.feedback-field select,.feedback-field textarea,.feedback-admin input{width:100%;min-height:44px;padding:10px 12px;border:1px solid #69739e;border-radius:10px;background:#0d1532;color:white;font:14px Vazirmatn,Tahoma,sans-serif}
.feedback-field textarea{min-height:88px;resize:vertical}
.feedback-stars{display:flex;gap:7px;flex-wrap:wrap}
.feedback-star{width:43px;height:43px;border:1px solid #69739e;border-radius:10px;background:#0d1532;color:#8b93b1;font-size:25px;cursor:pointer}
.feedback-star[aria-pressed=true]{color:#ffd76b;border-color:#ffd76b;background:#46391b}
.feedback-submit,.feedback-action{border:0;border-radius:10px;padding:11px 15px;background:#32d6a0;color:#071b25;font:800 13px Vazirmatn,Tahoma,sans-serif;cursor:pointer}
.feedback-submit{width:100%;min-height:46px}
.feedback-submit:disabled,.feedback-action:disabled{opacity:.55;cursor:wait}
.feedback-status{margin:10px 0;padding:10px;border-radius:9px;background:#111b38;color:#c5f8e6;font-size:13px;line-height:1.8}
.feedback-public-list{display:grid;gap:8px;margin-top:12px}
.feedback-public-item,.feedback-admin-item{padding:11px;border:1px solid #58618d;border-radius:11px;background:#111a35}
.feedback-public-item p,.feedback-admin-item p{margin:5px 0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.8}
.feedback-admin{margin:22px 0;padding:18px;border:1px solid #8271ce77;border-radius:18px;background:#111a35;color:#f7f7ff}
.feedback-admin h2{margin:0 0 8px;font-size:21px}
.feedback-admin-login{display:grid;gap:10px;max-width:440px;margin-top:12px}
.feedback-admin-list{display:grid;gap:10px;margin-top:14px}
.feedback-admin-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.feedback-action{padding:8px 12px}
.feedback-action.reject{background:#f2c56b}
.feedback-action.delete{background:#e98998}
.feedback-tag{display:inline-block;padding:3px 8px;border-radius:20px;background:#24365a;color:#c8d7ff;font-size:11px}
@media(max-width:520px){.feedback-dialog{padding:15px}.feedback-head h3{font-size:17px}}
`;
document.head.append(style);

function el(tag, attrs = {}, text = '') {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (key === 'className') node.className = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value);
  });
  if (text) node.textContent = text;
  return node;
}

let overlay = null;
let activeGame = null;
let selectedRating = 5;
let dialogStatus = null;

function setStatus(message, isError = false) {
  if (!dialogStatus) return;
  dialogStatus.textContent = message;
  dialogStatus.style.color = isError ? '#ffb5bd' : '#c5f8e6';
  dialogStatus.hidden = false;
}

function ensureDialog() {
  if (overlay) return;
  overlay = el('div', { className: 'feedback-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'ثبت امتیاز و نظر' });
  const panel = el('section', { className: 'feedback-dialog' });
  const head = el('div', { className: 'feedback-head' });
  const heading = el('div');
  const title = el('h3', {}, 'امتیاز و نظر دانش‌آموز');
  const gameTitle = el('p', { className: 'feedback-muted' });
  heading.append(title, gameTitle);
  const close = el('button', { className: 'feedback-close', type: 'button', 'aria-label': 'بستن' }, '×');
  close.addEventListener('click', closeDialog);
  head.append(heading, close);
  const intro = el('p', { className: 'feedback-muted' }, 'امتیاز شما ابتدا برای دبیر ارسال می‌شود و پس از تأیید، در صفحه بازی نمایش داده خواهد شد.');
  const form = el('form');
  const ratingField = el('div', { className: 'feedback-field' });
  ratingField.append(el('label', {}, 'امتیاز بازی از ۱ تا ۵ ستاره'));
  const stars = el('div', { className: 'feedback-stars' });
  for (let n = 1; n <= 5; n++) {
    const b = el('button', { type: 'button', className: 'feedback-star', 'aria-label': n + ' ستاره', 'aria-pressed': String(n === selectedRating) }, '★');
    b.addEventListener('click', () => { selectedRating = n; updateStars(); });
    b.dataset.rating = String(n);
    stars.append(b);
  }
  ratingField.append(stars);
  const difficultyField = el('div', { className: 'feedback-field' });
  difficultyField.append(el('label', { for: 'feedbackDifficulty' }, 'سطح دشواری بازی'));
  const difficulty = el('select', { id: 'feedbackDifficulty' });
  difficulty.append(new Option('متوسط', 'medium'), new Option('آسان', 'easy'), new Option('سخت', 'hard'));
  difficultyField.append(difficulty);
  const commentField = el('div', { className: 'feedback-field' });
  commentField.append(el('label', { for: 'feedbackComment' }, 'نظر یا پیشنهاد (اختیاری)'));
  const comment = el('textarea', { id: 'feedbackComment', maxlength: '1000', placeholder: 'چه چیزی در این بازی خوب بود؟ چه چیزی بهتر شود؟' });
  commentField.append(comment);
  dialogStatus = el('div', { className: 'feedback-status' });
  dialogStatus.hidden = true;
  const submit = el('button', { className: 'feedback-submit', type: 'submit' }, 'ارسال برای بررسی دبیر');
  form.append(ratingField, difficultyField, commentField, dialogStatus, submit);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!configured) { setStatus('اتصال پایگاه داده هنوز راه‌اندازی نشده است.', true); return; }
    submit.disabled = true;
    try {
      const sessionResult = await studentClient.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      if (!sessionResult.data.session) {
        const signed = await studentClient.auth.signInAnonymously();
        if (signed.error) throw signed.error;
      }
      const result = await studentClient.rpc('submit_game_feedback', {
        p_game_url: activeGame.url,
        p_game_name: activeGame.name,
        p_rating: selectedRating,
        p_difficulty: difficulty.value,
        p_comment: comment.value.trim()
      });
      if (result.error) throw result.error;
      setStatus('بازخوردت ثبت شد و پس از بررسی دبیر نمایش داده می‌شود. اگر دوباره همین بازی را امتیاز بدهی، امتیاز قبلی‌ات به‌روزرسانی می‌شود.');
      await loadPublicFeedback(activeGame.url);
    } catch (error) {
      setStatus('ارسال انجام نشد. اتصال اینترنت یا تنظیمات ورود ناشناس را بررسی کن. (' + (error.message || 'خطای نامشخص') + ')', true);
    } finally {
      submit.disabled = false;
    }
  });
  const publicHeading = el('h4', {}, 'نظرهای تأییدشده');
  const publicList = el('div', { className: 'feedback-public-list' });
  publicList.id = 'feedbackPublicList';
  panel.append(head, intro, form, publicHeading, publicList);
  overlay.append(panel);
  overlay.addEventListener('click', event => { if (event.target === overlay) closeDialog(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && overlay.classList.contains('open')) closeDialog(); });
  document.body.append(overlay);
  overlay._gameTitle = gameTitle;
  overlay._difficulty = difficulty;
  overlay._comment = comment;
  overlay._publicList = publicList;
  overlay._status = dialogStatus;
  updateStars();
}

function updateStars() {
  if (!overlay) return;
  overlay.querySelectorAll('.feedback-star').forEach(button => {
    const n = Number(button.dataset.rating);
    button.setAttribute('aria-pressed', String(n <= selectedRating));
  });
}

function closeDialog() {
  if (overlay) overlay.classList.remove('open');
}

async function loadPublicFeedback(gameUrl) {
  const list = overlay?._publicList;
  if (!list) return;
  list.replaceChildren();
  if (!configured) {
    list.append(el('p', { className: 'feedback-muted' }, 'پس از اتصال پایگاه داده، امتیازها و نظرهای تأییدشده اینجا نمایش داده می‌شوند.'));
    return;
  }
  const { data, error } = await studentClient.rpc('get_public_game_feedback', { p_game_url: gameUrl });
  if (error) {
    list.append(el('p', { className: 'feedback-muted' }, 'دریافت نظرها ممکن نشد.'));
    return;
  }
  if (!data || !data.length) {
    list.append(el('p', { className: 'feedback-muted' }, 'هنوز نظری برای این بازی تأیید نشده است.'));
    return;
  }
  const avg = data.reduce((sum, item) => sum + Number(item.rating), 0) / data.length;
  list.append(el('p', { className: 'feedback-muted' }, 'میانگین امتیاز: ' + avg.toFixed(1) + ' از ۵  |  ' + data.length + ' نظر تأییدشده'));
  data.forEach(item => {
    const row = el('article', { className: 'feedback-public-item' });
    row.append(el('strong', {}, '★'.repeat(Number(item.rating)) + '☆'.repeat(5 - Number(item.rating))));
    row.append(el('span', { className: 'feedback-tag' }, item.difficulty === 'easy' ? 'آسان' : item.difficulty === 'hard' ? 'سخت' : 'متوسط'));
    if (item.comment) row.append(el('p', {}, item.comment));
    list.append(row);
  });
}

window.openGameFeedback = async game => {
  ensureDialog();
  activeGame = { name: String(game.name || 'بازی آموزشی'), url: String(game.url || '') };
  selectedRating = 5;
  overlay._gameTitle.textContent = activeGame.name;
  overlay._comment.value = '';
  overlay._difficulty.value = 'medium';
  overlay._status.hidden = true;
  updateStars();
  overlay.classList.add('open');
  await loadPublicFeedback(activeGame.url);
};

function setupAdminPanel() {
  const root = document.getElementById('feedbackAdminPanel');
  if (!root) return;
  root.classList.add('feedback-admin');
  const title = el('h2', {}, 'مدیریت امتیازها و نظرهای دانش‌آموزان');
  const intro = el('p', { className: 'feedback-muted' }, 'برای دیدن بازخوردهای دریافتی با حساب دبیر وارد شو. فقط دبیر مجاز می‌تواند نظرها را تأیید، رد یا حذف کند.');
  const status = el('div', { className: 'feedback-status' });
  status.hidden = true;
  const login = el('form', { className: 'feedback-admin-login' });
  const email = el('input', { type: 'email', autocomplete: 'username', placeholder: 'ایمیل حساب دبیر', required: 'required' });
  const password = el('input', { type: 'password', autocomplete: 'current-password', placeholder: 'رمز عبور', required: 'required' });
  const loginButton = el('button', { className: 'feedback-submit', type: 'submit' }, 'ورود به مدیریت بازخوردها');
  login.append(email, password, loginButton);
  const toolbar = el('div', { className: 'feedback-admin-actions' });
  const refresh = el('button', { className: 'feedback-action', type: 'button' }, 'به‌روزرسانی فهرست');
  const logout = el('button', { className: 'feedback-action reject', type: 'button' }, 'خروج');
  toolbar.append(refresh, logout);
  const list = el('div', { className: 'feedback-admin-list' });
  root.replaceChildren(title, intro, login, status, toolbar, list);
  toolbar.hidden = true;
  list.hidden = true;

  const say = (message, bad = false) => {
    status.textContent = message;
    status.style.color = bad ? '#ffb5bd' : '#c5f8e6';
    status.hidden = false;
  };
  async function refreshList() {
    const result = await adminClient.rpc('get_admin_game_feedback');
    if (result.error) { say('دسترسی دبیر تأیید نشد یا دریافت فهرست با خطا روبه‌رو شد. حساب باید در جدول مدیران ثبت شده باشد.', true); return; }
    list.replaceChildren();
    if (!result.data || !result.data.length) {
      list.append(el('p', { className: 'feedback-muted' }, 'هنوز بازخوردی ثبت نشده است.'));
    } else {
      result.data.forEach(item => {
        const card = el('article', { className: 'feedback-admin-item' });
        card.append(el('strong', {}, item.game_name));
        card.append(el('p', { className: 'feedback-muted' }, 'کد ناشناس: ' + item.student_ref + ' | امتیاز: ' + item.rating + ' از ۵ | دشواری: ' + (item.difficulty === 'easy' ? 'آسان' : item.difficulty === 'hard' ? 'سخت' : 'متوسط')));
        if (item.comment) card.append(el('p', {}, item.comment));
        const state = item.status === 'pending' ? 'در انتظار بررسی' : item.status === 'approved' ? 'تأییدشده' : 'ردشده';
        card.append(el('span', { className: 'feedback-tag' }, state));
        const actions = el('div', { className: 'feedback-admin-actions' });
        if (item.status !== 'approved') {
          const approve = el('button', { type: 'button', className: 'feedback-action' }, 'تأیید و انتشار');
          approve.addEventListener('click', () => moderate(item.id, 'approved'));
          actions.append(approve);
        }
        if (item.status !== 'rejected') {
          const reject = el('button', { type: 'button', className: 'feedback-action reject' }, 'رد نظر');
          reject.addEventListener('click', () => moderate(item.id, 'rejected'));
          actions.append(reject);
        }
        const del = el('button', { type: 'button', className: 'feedback-action delete' }, 'حذف');
        del.addEventListener('click', async () => {
          if (!confirm('این بازخورد برای همیشه حذف شود؟')) return;
          const deleted = await adminClient.rpc('delete_game_feedback', { p_id: item.id });
          if (deleted.error) say('حذف انجام نشد: ' + deleted.error.message, true);
          else { say('بازخورد حذف شد.'); await refreshList(); }
        });
        actions.append(del);
        card.append(actions);
        list.append(card);
      });
    }
    toolbar.hidden = false;
    list.hidden = false;
    login.hidden = true;
  }
  async function moderate(id, stateValue) {
    const result = await adminClient.rpc('moderate_game_feedback', { p_id: id, p_status: stateValue });
    if (result.error) { say('تغییر وضعیت انجام نشد: ' + result.error.message, true); return; }
    say(stateValue === 'approved' ? 'نظر تأیید و منتشر شد.' : 'نظر رد شد.');
    await refreshList();
  }
  login.addEventListener('submit', async event => {
    event.preventDefault();
    if (!configured) { say('ابتدا اتصال Supabase تنظیم شود.', true); return; }
    loginButton.disabled = true;
    const result = await adminClient.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
    loginButton.disabled = false;
    if (result.error) { say('ورود انجام نشد: ' + result.error.message, true); return; }
    await refreshList();
  });
  refresh.addEventListener('click', refreshList);
  logout.addEventListener('click', async () => {
    await adminClient.auth.signOut();
    toolbar.hidden = true; list.hidden = true; login.hidden = false;
    say('از پنل مدیریت خارج شدی.');
  });
  if (!configured) say('برای فعال شدن این بخش، ابتدا پروژه Supabase و کلید عمومی آن تنظیم شود.', true);
  else adminClient.auth.getSession().then(result => { if (result.data.session) refreshList(); });
}

setupAdminPanel();
