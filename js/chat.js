/**
 * chat.js — RequiBot チャットエンジン
 */

/* ============================================================
   State
   ============================================================ */
let currentMode   = null;   // 'web' | 'app'
let questionList  = [];     // フラットな質問配列
let currentIndex  = 0;      // 現在の質問インデックス
let answers       = {};     // { key: value }
let isTyping      = false;  // タイピング中フラグ

/* ============================================================
   Entry points
   ============================================================ */
/**
 * @param {'web'|'app'} mode
 * @param {{answers?: object, currentIndex?: number}} [restore] 保存済みの案件を開くときの中身
 */
function startChat(mode, restore) {
  currentMode  = mode;
  questionList = QUESTIONS[mode].questions;
  answers      = (restore && restore.answers) ? { ...restore.answers } : {};
  // 回答はキーで保存されているので、続きの位置は「最初の未回答の質問」から求める
  // （質問が追加・並び替えされても、保存済みの案件が正しい位置から再開できるように）
  currentIndex = Object.keys(answers).length > 0 ? nextUnansweredIndex(0) : 0;

  // ページ切り替え
  document.getElementById('top-page').classList.remove('active');
  const chatPage = document.getElementById('chat-page');
  chatPage.classList.add('active');
  document.getElementById('chat-sidebar').classList.remove('open');

  // タイトル（案件名）
  const project = typeof getCurrentProject === 'function' ? getCurrentProject() : null;
  document.getElementById('chat-title').textContent = project ? project.name : QUESTIONS[mode].title;

  // サイドバー badge
  const badge = document.getElementById('sidebar-mode-badge');
  badge.textContent = QUESTIONS[mode].modeBadge;
  badge.className = 'sidebar-mode ' + mode;

  // セクション一覧
  renderSidebarSections();

  // テーマカラー適用
  applyModeTheme(mode);

  // メッセージエリアクリア
  clearMessages();

  if (currentIndex > 0) {
    // 途中まで回答済みの案件: これまでのやり取りを表示して続きから
    replayHistory();
    updateProgress();
    setTimeout(() => askQuestion(currentIndex), 200);
  } else {
    updateProgress();
    setTimeout(() => showWelcome(), 200);
  }
}

/** 質問のうち回答済みの数（質問が追加されても正しい進捗になるよう、位置ではなく回答で数える） */
function countAnswered(list, ans) {
  return list.filter(q => ans && ans[q.key]).length;
}

/** from 以降で、まだ回答していない最初の質問の位置（なければ質問数） */
function nextUnansweredIndex(from) {
  for (let i = from; i < questionList.length; i++) {
    if (!answers[questionList[i].key]) return i;
  }
  return questionList.length;
}

/** 保存済みの回答を、アニメーションなしでチャットに並べ直す */
function replayHistory() {
  const total = questionList.length;
  for (let i = 0; i < currentIndex; i++) {
    const q = questionList[i];
    const prevSection = i > 0 ? questionList[i - 1].section : null;
    if (q.section !== prevSection) {
      const secLabel = QUESTIONS[currentMode].sections.find(s => s.id === q.section)?.label;
      if (secLabel) appendSectionHeader(`📌 ${secLabel}`);
    }
    appendMessage('bot', `<small style="opacity:.55;font-size:.78em;">Q${i + 1} / ${total}</small><br>${formatBotText(q.text)}`);
    const a = answers[q.key];
    if (a) appendMessage('user', escapeHtml(a).replace(/\n/g, '<br>'));
  }
  if (currentIndex < total) {
    const note = document.createElement('div');
    note.className = 'section-header-msg';
    note.innerHTML = '<i class="fa-solid fa-clock-rotate-left"></i> 前回の続きから';
    document.getElementById('chat-messages').appendChild(note);
  }
}

function goTop() {
  document.getElementById('chat-page').classList.remove('active');
  document.getElementById('top-page').classList.add('active');
  if (typeof renderProjectList === 'function') renderProjectList();
}

function resetChat() {
  if (!confirm('この案件の回答をすべて消して、最初からやり直しますか？\n（プロジェクト管理のデータは残ります）')) return;
  startChat(currentMode);
  if (typeof saveCurrentProject === 'function') saveCurrentProject();
}

/* ============================================================
   Theme
   ============================================================ */
function applyModeTheme(mode) {
  const textarea   = document.getElementById('user-input');
  const btnSend    = document.getElementById('btn-send');
  const btnExport  = document.getElementById('btn-export');
  const btnDesign  = document.getElementById('btn-design');
  const fill       = document.getElementById('progress-fill');

  document.body.classList.toggle('mode-app', mode === 'app');

  if (mode === 'app') {
    textarea.classList.add('app');
    btnSend.classList.add('app');
    btnExport.classList.add('app');
    btnDesign.classList.add('app');
    fill.classList.add('app');
  } else {
    textarea.classList.remove('app');
    btnSend.classList.remove('app');
    btnExport.classList.remove('app');
    btnDesign.classList.remove('app');
    fill.classList.remove('app');
  }
}

/* ============================================================
   Sidebar
   ============================================================ */
function renderSidebarSections() {
  const sections = QUESTIONS[currentMode].sections;
  const nav = document.getElementById('sidebar-sections');
  nav.innerHTML = '';

  sections.forEach(sec => {
    const el = document.createElement('div');
    el.className = 'section-item';
    el.id = 'sec-' + sec.id;
    el.innerHTML = `<span class="section-dot"></span><span>${sec.label}</span>`;
    nav.appendChild(el);
  });
}

function updateSidebarProgress() {
  const sections = QUESTIONS[currentMode].sections;
  const currentQ = questionList[currentIndex];
  const currentSection = currentQ ? currentQ.section : null;

  const answeredSections = new Set(
    Object.keys(answers)
      .map(k => questionList.find(q => q.key === k)?.section)
      .filter(Boolean)
  );

  sections.forEach(sec => {
    const el = document.getElementById('sec-' + sec.id);
    if (!el) return;
    el.classList.remove('active', 'done', 'app');
    if (sec.id === currentSection) {
      el.classList.add('active');
      if (currentMode === 'app') el.classList.add('app');
    } else if (answeredSections.has(sec.id)) {
      el.classList.add('done');
    }
  });
}

function updateProgress() {
  const total = questionList.length;
  const done  = countAnswered(questionList, answers);
  const pct   = Math.round((done / total) * 100);
  document.getElementById('progress-text').textContent = pct + '%';
  document.getElementById('progress-fill').style.width  = pct + '%';
  updateSidebarProgress();
}

/* ============================================================
   Message rendering
   ============================================================ */
function clearMessages() {
  document.getElementById('chat-messages').innerHTML = '';
  document.getElementById('suggestions-row').innerHTML = '';
}

function appendMessage(role, html, extraClass = '') {
  const wrap = document.createElement('div');
  wrap.className = `message ${role}${currentMode === 'app' ? ' app-mode' : ''}${extraClass ? ' ' + extraClass : ''}`;

  const avatar = document.createElement('div');
  avatar.className = 'message-avatar';
  avatar.innerHTML = role === 'bot'
    ? '<i class="fa-solid fa-wand-magic-sparkles"></i>'
    : '<i class="fa-solid fa-user"></i>';

  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';
  bubble.innerHTML = html;

  wrap.appendChild(avatar);
  wrap.appendChild(bubble);

  const msgs = document.getElementById('chat-messages');
  msgs.appendChild(wrap);
  scrollToBottom();
  return bubble;
}

function appendSectionHeader(label) {
  const el = document.createElement('div');
  el.className = 'section-header-msg';
  el.innerHTML = `<i class="fa-solid fa-layer-group"></i> ${label}`;
  document.getElementById('chat-messages').appendChild(el);
  scrollToBottom();
}

function showTypingThenMessage(html, delay = 700) {
  return new Promise(resolve => {
    isTyping = true;
    setInputDisabled(true);

    const wrap = document.createElement('div');
    wrap.className = `message bot${currentMode === 'app' ? ' app-mode' : ''}`;

    const avatar = document.createElement('div');
    avatar.className = 'message-avatar';
    avatar.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i>';

    const bubble = document.createElement('div');
    bubble.className = 'message-bubble';
    bubble.innerHTML = '<div class="typing-indicator"><span></span><span></span><span></span></div>';

    wrap.appendChild(avatar);
    wrap.appendChild(bubble);
    document.getElementById('chat-messages').appendChild(wrap);
    scrollToBottom();

    setTimeout(() => {
      bubble.innerHTML = html;
      scrollToBottom();
      isTyping = false;
      setInputDisabled(false);
      resolve();
    }, delay);
  });
}

function scrollToBottom() {
  const msgs = document.getElementById('chat-messages');
  msgs.scrollTop = msgs.scrollHeight;
}

function setInputDisabled(bool) {
  document.getElementById('user-input').disabled = bool;
  document.getElementById('btn-send').disabled   = bool;
}

function formatBotText(text) {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');
}

/* ============================================================
   Welcome message
   ============================================================ */
async function showWelcome() {
  const isWeb = currentMode === 'web';
  const project = typeof getCurrentProject === 'function' ? getCurrentProject() : null;
  const caseLine = project ? `案件: <strong>${escapeHtml(project.name)}</strong><br><br>` : '';
  const intro = caseLine + (isWeb
    ? `こんにちは！<strong>RequiBot</strong> です 👋<br><br>
       これから <strong>Webサイトの用件定義</strong> を一緒に整理していきましょう。<br>
       チャット形式で質問に答えるだけで、<strong>PDF形式の用件定義書</strong>が完成します。<br><br>
       全部で <strong>${questionList.length}問</strong> あります。始めますか？`
    : `こんにちは！<strong>RequiBot</strong> です 👋<br><br>
       これから <strong>アプリ / システムの用件定義</strong> を整理していきましょう。<br>
       チャット形式で答えるだけで、<strong>PDF形式の要件定義書</strong>が完成します。<br><br>
       全部で <strong>${questionList.length}問</strong> あります。始めますか？`);

  await showTypingThenMessage(intro, 600);
  setSuggestions([{ label: '始める！', value: 'start' }]);
}

/* ============================================================
   Question flow
   ============================================================ */
async function askQuestion(index) {
  if (index >= questionList.length) {
    await showCompletion();
    return;
  }

  const q = questionList[index];
  const prevSection = index > 0 ? questionList[index - 1].section : null;
  const isNewSection = q.section !== prevSection;

  if (isNewSection) {
    const secLabel = QUESTIONS[currentMode].sections.find(s => s.id === q.section)?.label;
    if (secLabel) appendSectionHeader(`📌 ${secLabel}`);
  }

  const total    = questionList.length;
  const num      = index + 1;
  const qText    = formatBotText(q.text);
  const numBadge = `<small style="opacity:.55;font-size:.78em;">Q${num} / ${total}</small><br>`;

  await showTypingThenMessage(numBadge + qText, 550);
  setSuggestions(q.suggestions || [], true);
  updateProgress();
}

function setSuggestions(items, isChip = false) {
  const row = document.getElementById('suggestions-row');
  row.innerHTML = '';

  if (!items || items.length === 0) return;

  items.forEach(item => {
    const btn = document.createElement('button');
    btn.className = `suggestion-chip ${isChip ? currentMode : ''}`;
    const label = typeof item === 'string' ? item : item.label;
    const value = typeof item === 'string' ? item : item.value;
    btn.textContent = label;
    btn.onclick = () => {
      if (value === 'start') {
        clearSuggestions();
        askQuestion(0);
      } else {
        fillInput(value);
      }
    };
    row.appendChild(btn);
  });
}

function clearSuggestions() {
  document.getElementById('suggestions-row').innerHTML = '';
}

function fillInput(text) {
  const ta = document.getElementById('user-input');
  ta.value = text;
  ta.focus();
  autoResize(ta);
}

/* ============================================================
   Send message
   ============================================================ */
async function sendMessage() {
  if (isTyping) return;

  const ta  = document.getElementById('user-input');
  const val = ta.value.trim();
  if (!val) return;

  ta.value = '';
  autoResize(ta);
  clearSuggestions();

  appendMessage('user', escapeHtml(val).replace(/\n/g, '<br>'));

  const q = questionList[currentIndex];
  if (q) {
    answers[q.key] = val;
    currentIndex = nextUnansweredIndex(currentIndex + 1);
    updateProgress();
    if (typeof saveCurrentProject === 'function') saveCurrentProject();
  }

  await sleep(300);
  await askQuestion(currentIndex);
}

function handleKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 140) + 'px';
}

/* ============================================================
   Completion
   ============================================================ */
async function showCompletion() {
  const accentHex = '#0b7a99';

  await showTypingThenMessage(
    `🎉 <strong>お疲れ様でした！</strong> 全ての質問への回答が完了しました。<br><br>
     入力内容をもとに <strong>用件定義書</strong> を生成できます。<br>
     下のボタンから <strong>PDF</strong> または <strong>Markdown</strong> で出力してください。`,
    700
  );

  await sleep(400);

  // PDF 出力ボタン＋設計書ボタンをチャット内にも表示
  const msgs = document.getElementById('chat-messages');
  const wrap = document.createElement('div');
  wrap.className = `message bot${currentMode === 'app' ? ' app-mode' : ''}`;
  wrap.innerHTML = `
    <div class="message-avatar"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
    <div class="message-bubble completion-bubble">
      <div class="completion-btns">
        <button class="completion-btn completion-btn--pdf" onclick="openExportModal()" style="background:${accentHex};">
          <i class="fa-solid fa-file-pdf"></i>
          <span>用件定義書を出力する（PDF / Markdown）</span>
          <i class="fa-solid fa-arrow-right"></i>
        </button>
        <button class="completion-btn completion-btn--design" onclick="openDesignModal()" style="background:#242320;">
          <i class="fa-solid fa-drafting-compass"></i>
          <span>設計書を自動生成する（PDF / Markdown）</span>
          <i class="fa-solid fa-arrow-right"></i>
        </button>
        <button class="completion-btn completion-btn--pm" onclick="openPMModal()" style="background:#3d5a40;">
          <i class="fa-solid fa-diagram-project"></i>
          <span>プロジェクト管理を始める（ロードマップ・仕様・品質・調整）</span>
          <i class="fa-solid fa-arrow-right"></i>
        </button>
      </div>
    </div>
  `;
  msgs.appendChild(wrap);
  scrollToBottom();

  await sleep(300);
  showSummaryCard();
  updateProgress();
}

function showSummaryCard() {
  const sections = QUESTIONS[currentMode].sections;
  let html = '<div class="summary-card"><h4>📋 回答サマリー</h4><dl>';

  sections.forEach(sec => {
    const qs = questionList.filter(q => q.section === sec.id);
    const answered = qs.filter(q => answers[q.key]);
    if (answered.length === 0) return;

    html += `<dt>${sec.label}</dt>`;
    answered.forEach(q => {
      const short = answers[q.key].length > 60
        ? answers[q.key].slice(0, 60) + '…'
        : answers[q.key];
      html += `<dd>${escapeHtml(short)}</dd>`;
    });
  });

  html += '</dl></div>';

  const msgs = document.getElementById('chat-messages');
  const wrap = document.createElement('div');
  wrap.className = `message bot${currentMode === 'app' ? ' app-mode' : ''}`;
  wrap.innerHTML = `
    <div class="message-avatar"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
    <div class="message-bubble" style="padding:0;background:transparent;border:none;box-shadow:none;max-width:100%;">${html}</div>
  `;
  msgs.appendChild(wrap);
  scrollToBottom();
}

/* ============================================================
   Sidebar toggle (mobile)
   ============================================================ */
function toggleSidebar() {
  const sidebar = document.getElementById('chat-sidebar');
  sidebar.classList.toggle('open');
}

/* ============================================================
   Toast
   ============================================================ */
function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2800);
}

/* ============================================================
   Utilities
   ============================================================ */
function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function escapeHtml(str) {
  return str
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;');
}
