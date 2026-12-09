/**
 * projects.js — RequiBot 案件（プロジェクト）管理
 *
 * 複数の案件を並行して扱えるように、案件ごとに次を保存する。
 *   - 用件定義チャットの回答と進み具合
 *   - プロジェクト管理（ロードマップ・仕様・タスク・品質・メンバー調整）のデータ
 *
 * 保存先はブラウザの localStorage。
 *   requibot_projects_v1          … 案件の一覧（名前・種類・更新日時・進捗）
 *   requibot_project_v1_<id>      … 案件ごとの中身 { answers, currentIndex, pm }
 */

const PRJ_INDEX_KEY  = 'requibot_projects_v1';
const PRJ_DATA_PREFIX = 'requibot_project_v1_';

let projectIndex     = { projects: [] };
let currentProjectId = null;
let prjSearchText    = '';

/* ============================================================
   Storage
   ============================================================ */
function prjStorageGet(key) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}
function prjStorageSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch (e) { showToast('❌ 保存できませんでした（ブラウザの保存容量を確認してください）'); return false; }
}
function prjStorageRemove(key) {
  try { localStorage.removeItem(key); } catch (e) { /* noop */ }
}

function prjLoadIndex() {
  const data = prjStorageGet(PRJ_INDEX_KEY);
  projectIndex = data && Array.isArray(data.projects) ? data : { projects: [] };
}
function prjSaveIndex() {
  prjStorageSet(PRJ_INDEX_KEY, projectIndex);
}
function prjLoadData(id) {
  const d = prjStorageGet(PRJ_DATA_PREFIX + id) || {};
  return { answers: d.answers || {}, currentIndex: d.currentIndex || 0, pm: d.pm || null };
}
function prjSaveData(id, data) {
  prjStorageSet(PRJ_DATA_PREFIX + id, data);
}

function prjUid() {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
function prjFind(id) {
  return projectIndex.projects.find(p => p.id === id) || null;
}
function getCurrentProject() {
  return prjFind(currentProjectId);
}
function prjTouch(p) {
  p.updatedAt = new Date().toISOString();
}

/** ファイル名に使える案件名 */
function projectFileName() {
  const p = getCurrentProject();
  return ((p && p.name) || 'project').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
}

/* ============================================================
   以前の保存データ（1種類につき1件だけだった頃）を案件として取り込む
   ============================================================ */
function prjMigrateLegacy() {
  if (projectIndex.projects.length) return;
  ['web', 'app'].forEach(mode => {
    const old = prjStorageGet('requibot_pm_v1_' + mode);
    if (!old) return;
    const id = prjUid() + mode;
    const now = new Date().toISOString();
    projectIndex.projects.push({
      id, mode,
      name: (old.meta && old.meta.name) || (mode === 'web' ? 'Webサイト案件' : 'アプリ / システム案件'),
      createdAt: now, updatedAt: (old.meta && old.meta.updatedAt) || now,
      answered: 0, total: QUESTIONS[mode].questions.length,
    });
    prjSaveData(id, { answers: {}, currentIndex: 0, pm: old });
    prjStorageRemove('requibot_pm_v1_' + mode);
  });
  if (projectIndex.projects.length) prjSaveIndex();
}

/* ============================================================
   案件の作成・保存
   ============================================================ */
function prjAdd({ name, mode, answers = {}, currentIndex = 0, pm = null }) {
  const now = new Date().toISOString();
  const p = {
    id: prjUid(), name, mode, createdAt: now, updatedAt: now,
    answered: countAnswered(QUESTIONS[mode].questions, answers),
    total: QUESTIONS[mode].questions.length,
  };
  projectIndex.projects.push(p);
  prjSaveIndex();
  prjSaveData(p.id, { answers, currentIndex, pm });
  return p;
}

function createProject(mode) {
  const label = mode === 'web' ? 'Webサイト' : 'アプリ / システム';
  const count = projectIndex.projects.filter(p => p.mode === mode).length + 1;
  const name  = prompt(`新しい案件の名前を入れてください（${label}）\n例: 〇〇株式会社 コーポレートサイト`, `${label}案件 ${count}`);
  if (name === null) return;
  const p = prjAdd({ name: name.trim() || `${label}案件 ${count}`, mode });
  openProject(p.id);
}

function openProject(id) {
  const p = prjFind(id);
  if (!p) return;
  currentProjectId = p.id;
  const data = prjLoadData(p.id);
  startChat(p.mode, data);
}

/** 今の案件のチャット状況を保存する（chat.js から呼ぶ） */
function saveCurrentProject() {
  const p = getCurrentProject();
  if (!p) return;
  const data = prjLoadData(p.id);
  data.answers      = answers;
  data.currentIndex = currentIndex;
  prjSaveData(p.id, data);
  p.answered = countAnswered(questionList, answers);
  p.total    = questionList.length;
  prjTouch(p);
  prjSaveIndex();
}

/** プロジェクト管理データの読み書き（pm.js から呼ぶ） */
function loadProjectPM() {
  return currentProjectId ? prjLoadData(currentProjectId).pm : null;
}
function saveProjectPM(pm) {
  const p = getCurrentProject();
  if (!p) return;
  const data = prjLoadData(p.id);
  data.pm = pm;
  prjSaveData(p.id, data);
  prjTouch(p);
  prjSaveIndex();
}

/** 案件名の変更（PM 画面の名前欄からも呼ばれる） */
function setProjectName(id, name) {
  const p = prjFind(id);
  if (!p) return;
  p.name = name;
  prjTouch(p);
  prjSaveIndex();
  if (id === currentProjectId) {
    const t = document.getElementById('chat-title');
    if (t) t.textContent = name || '（無題の案件）';
  }
}

/* ============================================================
   一覧の操作
   ============================================================ */
function renameProject(id) {
  const p = prjFind(id);
  if (!p) return;
  const name = prompt('案件の名前', p.name);
  if (name === null || !name.trim()) return;
  setProjectName(id, name.trim());
  const data = prjLoadData(id);
  if (data.pm && data.pm.meta) { data.pm.meta.name = name.trim(); prjSaveData(id, data); }
  renderProjectList();
}

function duplicateProject(id) {
  const p = prjFind(id);
  if (!p) return;
  const data = JSON.parse(JSON.stringify(prjLoadData(id)));
  const name = `${p.name}（コピー）`;
  if (data.pm && data.pm.meta) data.pm.meta.name = name;
  prjAdd({ name, mode: p.mode, ...data });
  renderProjectList();
  showToast('✅ 案件を複製しました');
}

function deleteProject(id) {
  const p = prjFind(id);
  if (!p) return;
  if (!confirm(`「${p.name}」を削除します。\n回答とプロジェクト管理のデータも消え、元に戻せません。\n（残したい場合は先に「共有ファイル」を書き出してください）`)) return;
  projectIndex.projects = projectIndex.projects.filter(x => x.id !== id);
  prjSaveIndex();
  prjStorageRemove(PRJ_DATA_PREFIX + id);
  if (currentProjectId === id) currentProjectId = null;
  renderProjectList();
  showToast('🗑 案件を削除しました');
}

function exportProject(id) {
  const p = prjFind(id);
  if (!p) return;
  const data = prjLoadData(id);
  const payload = { type: 'requibot-project', version: 1, name: p.name, mode: p.mode, ...data };
  prjDownloadJSON(payload, `requibot_${p.name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40)}`);
  showToast('✅ 共有ファイルを書き出しました');
}

function exportAllProjects() {
  if (!projectIndex.projects.length) { showToast('案件がまだありません'); return; }
  const payload = {
    type: 'requibot-backup', version: 1, exportedAt: new Date().toISOString(),
    projects: projectIndex.projects.map(p => ({ name: p.name, mode: p.mode, ...prjLoadData(p.id) })),
  };
  prjDownloadJSON(payload, 'requibot_全案件バックアップ');
  showToast(`✅ ${projectIndex.projects.length}件をバックアップしました`);
}

function prjDownloadJSON(obj, base) {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = `${base}_${stamp}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---- 読み込み（共有ファイル / バックアップ / PM だけのファイル） ---- */
function importProjectFile() {
  document.getElementById('prj-import-file').click();
}

function prjOnImportFile(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); } catch (e) { showToast('❌ 読み込めないファイルです'); return; }

    const items = prjItemsFromFile(data);
    if (!items.length) { showToast('❌ RequiBot のファイルではないようです'); return; }

    const names = items.map(i => `・${i.name}`).join('\n');
    if (!confirm(`次の ${items.length} 件を新しい案件として追加します。\n${names}`)) return;
    items.forEach(i => prjAdd(i));
    renderProjectList();
    showToast(`✅ ${items.length}件の案件を追加しました`);
  };
  reader.readAsText(file);
}

function prjValidMode(m) { return m === 'web' || m === 'app'; }

function prjItemsFromFile(data) {
  if (!data || typeof data !== 'object') return [];
  const one = (d) => {
    // 案件ファイル
    if (d.type === 'requibot-project' || d.answers) {
      if (!prjValidMode(d.mode)) return null;
      return { name: d.name || '読み込んだ案件', mode: d.mode, answers: d.answers || {}, currentIndex: d.currentIndex || 0, pm: d.pm || null };
    }
    // プロジェクト管理画面から書き出したファイル
    if (d.meta && Array.isArray(d.phases) && prjValidMode(d.mode)) {
      const pm = { ...d }; delete pm.requibot;
      const extra = d.requibot || {};
      return { name: d.meta.name || '読み込んだ案件', mode: d.mode, answers: extra.answers || {}, currentIndex: extra.currentIndex || 0, pm };
    }
    return null;
  };
  if (data.type === 'requibot-backup' && Array.isArray(data.projects)) {
    return data.projects.map(one).filter(Boolean);
  }
  const single = one(data);
  return single ? [single] : [];
}

/* ============================================================
   一覧の描画
   ============================================================ */
function prjRelTime(iso) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'たった今';
  if (diff < 3600) return `${Math.floor(diff / 60)}分前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}時間前`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}日前`;
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

function prjEsc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function onProjectSearch(el) {
  prjSearchText = el.value.trim();
  renderProjectList();
}

function renderProjectList() {
  const wrap  = document.getElementById('project-list');
  const count = document.getElementById('project-count');
  if (!wrap) return;

  const all = [...projectIndex.projects].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  if (count) count.textContent = all.length ? `${all.length}件` : '';
  const main = document.querySelector('.top-main');
  if (main) main.classList.toggle('has-projects', all.length > 0);

  const q = prjSearchText.toLowerCase();
  const list = q ? all.filter(p => p.name.toLowerCase().includes(q)) : all;

  const search = document.getElementById('project-search-wrap');
  if (search) search.classList.toggle('hidden', all.length < 4);

  if (!all.length) {
    wrap.innerHTML = `<p class="project-empty"><i class="fa-regular fa-folder-open"></i>
      まだ案件がありません。上の「Webサイト」か「アプリ / システム」から最初の案件を作りましょう。</p>`;
    return;
  }
  if (!list.length) {
    wrap.innerHTML = `<p class="project-empty">「${prjEsc(prjSearchText)}」に一致する案件はありません</p>`;
    return;
  }

  wrap.innerHTML = list.map(p => {
    const total = p.total || QUESTIONS[p.mode].questions.length;
    const pct   = Math.round(Math.min(p.answered || 0, total) / total * 100);
    const state = pct >= 100 ? '回答完了' : pct === 0 ? '未回答' : `回答 ${pct}%`;
    const pm    = prjLoadData(p.id).pm;
    const pmTag = pm ? `<span class="project-card__tag"><i class="fa-solid fa-diagram-project"></i> 管理中</span>` : '';
    return `
      <article class="project-card">
        <button class="project-card__main" onclick="openProject('${p.id}')" title="この案件を開く">
          <span class="project-card__icon project-card__icon--${p.mode}"><i class="fa-solid ${p.mode === 'web' ? 'fa-globe' : 'fa-cubes'}"></i></span>
          <span class="project-card__body">
            <strong class="project-card__name">${prjEsc(p.name)}</strong>
            <span class="project-card__meta">
              <span>${p.mode === 'web' ? 'Webサイト' : 'アプリ / システム'}</span>
              <span>${state}</span>
              ${pmTag}
              <span>更新 ${prjRelTime(p.updatedAt)}</span>
            </span>
            <span class="project-card__bar"><span style="width:${pct}%"></span></span>
          </span>
        </button>
        <div class="project-card__actions">
          <button class="project-icon-btn" onclick="renameProject('${p.id}')" title="名前を変更"><i class="fa-solid fa-pen"></i></button>
          <button class="project-icon-btn" onclick="duplicateProject('${p.id}')" title="複製"><i class="fa-regular fa-copy"></i></button>
          <button class="project-icon-btn" onclick="exportProject('${p.id}')" title="共有ファイルを書き出し"><i class="fa-solid fa-share-nodes"></i></button>
          <button class="project-icon-btn danger" onclick="deleteProject('${p.id}')" title="削除"><i class="fa-solid fa-trash-can"></i></button>
        </div>
      </article>`;
  }).join('');
}

/* ============================================================
   Init
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  prjLoadIndex();
  prjMigrateLegacy();
  renderProjectList();
});
