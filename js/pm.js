/**
 * pm.js — RequiBot プロジェクト管理ワークスペース
 *
 * 用件定義の回答をもとに、次の管理データを自動で作り、画面上で編集できるようにする。
 *   ダッシュボード : 進捗・遅延・未決事項・品質の状況をまとめて表示 / 週次レポート
 *   ロードマップ   : フェーズとマイルストーン（ガントチャート）
 *   仕様設計       : 仕様項目・受け入れ条件・優先度・承認状況
 *   タスク         : WBS（担当・期限・進捗）
 *   品質・リスク   : 品質ゲートのチェックリスト / 不具合 / リスク
 *   メンバー・調整 : 社内外メンバー / 調整事項ログ / 依頼文・定例アジェンダの作成
 *   見積もり       : 工数・単価・予算との比較 / 変更管理 / 見積書（estimate.js）
 *
 * データはブラウザ（localStorage）に自動保存。JSON の書き出し・読み込みで
 * 社内外のメンバーと同じ計画を共有できる。
 */

/* ============================================================
   State
   ============================================================ */
let pmState = null;
let pmTab   = 'dash';

const PM_OPTIONS = {
  phaseStatus:  ['未着手', '進行中', '完了', '保留'],
  specCategory: ['画面', '機能', '非機能', 'データ', '外部連携', 'その他'],
  priority:     ['Must', 'Should', 'Could'],
  specStatus:   ['下書き', 'レビュー中', '承認済', '差し戻し'],
  taskStatus:   ['未着手', '進行中', '完了', '保留'],
  severity:     ['致命', '重大', '軽微'],
  defectStatus: ['未対応', '修正中', '修正済', '確認済'],
  level:        ['高', '中', '低'],
  riskStatus:   ['監視中', '対応中', '解消'],
  side:         ['社内', '社外'],
  coordType:    ['依頼', '確認', '会議', '決定', '課題'],
  coordStatus:  ['未対応', '対応中', '完了'],
};

/* ============================================================
   Date helpers
   ============================================================ */
function pmToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function pmAddDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + Math.round(n));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function pmDiffDays(a, b) {
  return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
}
function pmFmtDate(s) {
  if (!s) return '—';
  const [y, m, d] = s.split('-');
  return `${Number(m)}/${Number(d)}`;
}
function pmUid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
function pmEsc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ============================================================
   Persistence（案件ごとに保存。projects.js 経由）
   ============================================================ */
function pmSave() {
  saveProjectPM(pmState);
}
function pmLoad() {
  return loadProjectPM();
}

/* ============================================================
   用件定義の回答から初期データを作る
   ============================================================ */
function pmSplitList(str) {
  if (!str) return [];
  return str.split(/[、,，\n・／/]+/)
    .map(s => s.trim())
    .filter(s => s && !/^(特になし|なし|未定|まだ決まっていない)$/.test(s));
}

/** 「3ヶ月」「6か月」「12週」などから全体の週数を推定する */
function pmTargetWeeks(text) {
  if (!text) return null;
  let m = text.match(/(\d+(?:\.\d+)?)\s*[ヶかカケ箇]?\s*月/);
  if (m) return Number(m[1]) * 4.3;
  m = text.match(/(\d+)\s*週/);
  if (m) return Number(m[1]);
  if (/半年/.test(text)) return 26;
  if (/1年|一年/.test(text)) return 52;
  return null;
}

function pmSeedFromAnswers() {
  const a     = answers || {};
  const isWeb = currentMode === 'web';
  const start = pmToday();

  /* ---- メンバー ---- */
  const members = (isWeb
    ? [
        ['', 'プロジェクトマネージャー', '社内', '', 'スケジュール・品質・調整の総括'],
        ['', '発注者 / 意思決定者',       '社外', '', '要件・デザインの承認'],
        ['', 'ディレクター',             '社内', '', '情報設計・コンテンツ進行'],
        ['', 'デザイナー',               '社内', '', 'デザイン制作'],
        ['', 'エンジニア',               '社外', '', '実装・公開作業'],
        ['', 'QA / テスト担当',          '社内', '', 'テスト計画・品質確認'],
      ]
    : [
        ['', 'プロジェクトマネージャー', '社内', '', 'スケジュール・品質・調整の総括'],
        ['', 'プロダクトオーナー',       '社外', '', '要件の優先順位と受け入れ判断'],
        ['', 'テックリード',             '社内', '', 'アーキテクチャ・技術判断'],
        ['', 'UI/UX デザイナー',         '社内', '', '画面設計・デザイン'],
        ['', 'フロントエンドエンジニア', '社外', '', '画面実装'],
        ['', 'バックエンドエンジニア',   '社外', '', 'API・DB 実装'],
        ['', 'QA / テスト担当',          '社内', '', 'テスト計画・品質確認'],
      ]
  ).map(([name, role, side, org, resp]) => ({ id: pmUid(), name, role, side, org, contact: '', resp }));

  const roleOf = (kw) => (members.find(m => m.role.includes(kw)) || members[0]).role;

  /* ---- フェーズ（週） ---- */
  const phaseDefs = isWeb
    ? [
        ['要件定義',         2,   'プロジェクトマネージャー'],
        ['情報設計・ワイヤー', 2, 'ディレクター'],
        ['デザイン',         3,   'デザイナー'],
        ['実装',             4,   'エンジニア'],
        ['コンテンツ入稿',   2,   'ディレクター'],
        ['テスト',           1,   'QA'],
        ['公開',             0.5, 'エンジニア'],
      ]
    : [
        ['要件定義',     2, 'プロジェクトマネージャー'],
        ['基本設計',     2, 'テックリード'],
        ['詳細設計',     2, 'テックリード'],
        ['MVP 開発',     6, 'バックエンド'],
        ['結合テスト',   2, 'QA'],
        ['受入テスト',   1, 'プロダクトオーナー'],
        ['リリース',     1, 'テックリード'],
      ];

  const deadlineText = isWeb ? a.deadline : (a.full_deadline || a.mvp_deadline);
  const baseWeeks    = phaseDefs.reduce((s, p) => s + p[1], 0);
  const target       = pmTargetWeeks(deadlineText);
  const scale        = target ? Math.min(3, Math.max(0.5, target / baseWeeks)) : 1;

  let cursor = start;
  const phases = phaseDefs.map(([name, weeks, ownerKw], i) => {
    const days = Math.max(1, Math.round(weeks * 7 * scale));
    const p = {
      id: pmUid(), name, owner: roleOf(ownerKw),
      start: cursor, end: pmAddDays(cursor, days - 1),
      status: i === 0 ? '進行中' : '未着手',
    };
    cursor = pmAddDays(p.end, 1);
    return p;
  });
  const phaseBy = (kw) => phases.find(p => p.name.includes(kw)) || phases[0];

  /* ---- マイルストーン ---- */
  const msDefs = isWeb
    ? [['要件確定', '要件定義'], ['ワイヤー承認', 'ワイヤー'], ['デザイン承認', 'デザイン'], ['テスト完了（品質ゲート）', 'テスト'], ['サイト公開', '公開']]
    : [['要件確定', '要件定義'], ['仕様凍結', '詳細設計'], ['MVP 完成', 'MVP'], ['受入完了（品質ゲート）', '受入'], ['本番リリース', 'リリース']];
  const milestones = msDefs.map(([title, kw]) => ({
    id: pmUid(), title, date: phaseBy(kw).end, owner: phaseBy(kw).owner, done: false,
  }));

  /* ---- 仕様 ---- */
  const specs = [];
  const addSpec = (title, category, detail, priority = 'Must') => specs.push({
    id: pmUid(), title, category, detail: detail || '',
    acceptance: `「${title}」が仕様どおりに動作し、レビューで承認されていること`,
    priority, status: '下書き', owner: roleOf(category === '画面' ? 'デザイナー' : (isWeb ? 'エンジニア' : 'テックリード')), version: 'v0.1',
  });

  if (isWeb) {
    pmSplitList(a.page_list).forEach(p => addSpec(p, '画面', a.priority_pages && a.priority_pages.includes(p) ? '優先ページ' : ''));
    if (a.cta)        addSpec('メインCTA', '機能', a.cta);
    if (a.forms)      addSpec('フォーム', '機能', a.forms);
    if (a.ecommerce)  addSpec('EC / 決済', '機能', a.ecommerce, 'Should');
    if (a.member)     addSpec('会員機能', '機能', a.member, 'Should');
    if (a.cms)        addSpec('CMS / 更新の仕組み', '機能', a.cms);
    if (a.integrations) addSpec('外部サービス連携', '外部連携', a.integrations, 'Should');
    addSpec('表示速度', '非機能', 'LCP 2.5秒以内 / PageSpeed 90以上を目標');
    addSpec('レスポンシブ対応', '非機能', a.user_device || 'スマホ・PC 両対応');
    if (a.accessibility) addSpec('アクセシビリティ', '非機能', a.accessibility, 'Should');
    addSpec('セキュリティ', '非機能', a.security_web || 'HTTPS / フォームのスパム対策');
    if (a.seo_priority) addSpec('SEO', '非機能', a.seo_priority, 'Should');
  } else {
    pmSplitList(a.must_features).forEach(f => addSpec(f, '機能', '', 'Must'));
    pmSplitList(a.should_features).forEach(f => addSpec(f, '機能', '', 'Should'));
    pmSplitList(a.nice_features).forEach(f => addSpec(f, '機能', '', 'Could'));
    pmSplitList(a.admin_features).forEach(f => addSpec(`管理: ${f}`, '機能', '', 'Should'));
    if (a.auth_method) addSpec('認証・ログイン', '機能', a.auth_method);
    if (a.permission)  addSpec('権限管理', '機能', a.permission);
    pmSplitList(a.core_entities).forEach(e => addSpec(`データ: ${e}`, 'データ', a.data_relations || ''));
    pmSplitList(a.external_apis).forEach(x => addSpec(`連携: ${x}`, '外部連携', a.api_policy || '', 'Should'));
    if (a.availability) addSpec('可用性', '非機能', a.availability);
    if (a.performance)  addSpec('性能', '非機能', a.performance);
    if (a.security_measures) addSpec('セキュリティ', '非機能', a.security_measures);
    if (a.compliance)   addSpec('法令・規約への準拠', '非機能', a.compliance);
    if (a.monitoring)   addSpec('監視・運用', '非機能', a.monitoring, 'Should');
  }
  if (specs.length === 0) addSpec('（仕様項目を追加してください）', '機能', '用件定義の回答が少ないため、項目を手で追加してください');

  /* ---- タスク（WBS） ---- */
  const taskDefs = isWeb
    ? {
        '要件定義':   ['用件定義書の作成・レビュー', 'ステークホルダー承認'],
        'ワイヤー':   ['サイトマップ作成', 'ワイヤーフレーム作成', 'ワイヤーのレビュー・承認'],
        'デザイン':   ['デザインコンセプト決定', 'トップページデザイン', '下層ページデザイン', 'デザイン承認'],
        '実装':       ['開発環境の準備', 'コーディング（共通部）', 'コーディング（各ページ）', 'フォーム・機能の実装'],
        'コンテンツ': ['原稿・画像の入稿依頼', 'コンテンツ流し込み'],
        'テスト':     ['テスト計画・項目作成', 'ブラウザ / 端末テスト', '不具合修正・再確認'],
        '公開':       ['本番環境への反映', 'DNS / SSL 設定', 'アクセス解析の設定'],
      }
    : {
        '要件定義':   ['要件定義書の作成・レビュー', 'ステークホルダー承認'],
        '基本設計':   ['システム構成の設計', '画面一覧・画面遷移', 'データモデル設計'],
        '詳細設計':   ['API 仕様書の作成', '画面詳細設計', '設計レビュー'],
        'MVP':        ['開発環境・CI 構築', '認証・共通基盤', 'Must 機能の実装', 'コードレビュー'],
        '結合テスト': ['テスト計画・項目作成', '結合テスト実施', '不具合修正・再テスト'],
        '受入':       ['受入テスト実施', '受入判定'],
        'リリース':   ['本番環境構築・反映', '監視・アラート設定', 'リリース判定会議'],
      };
  const tasks = [];
  Object.entries(taskDefs).forEach(([kw, titles]) => {
    const ph = phaseBy(kw);
    titles.forEach((title, i) => {
      const span = pmDiffDays(ph.start, ph.end);
      tasks.push({
        id: pmUid(), title, phaseId: ph.id, assignee: ph.owner,
        due: pmAddDays(ph.start, Math.round(span * (i + 1) / titles.length)),
        progress: 0, status: '未着手',
      });
    });
  });

  /* ---- 品質ゲート ---- */
  const qDefs = isWeb
    ? [
        ['要件定義', '用件定義書をレビューし、意思決定者の承認を得た'],
        ['要件定義', 'KGI と成功の判断基準が数値で決まっている'],
        ['ワイヤー', '全ページの導線と CTA がワイヤーで確認できる'],
        ['デザイン', 'デザインがブランドガイドに沿っている'],
        ['実装',     'コードレビューを実施した'],
        ['テスト',   '主要ブラウザ（Chrome / Safari / Edge）で表示を確認した'],
        ['テスト',   'スマートフォン実機で表示・操作を確認した'],
        ['テスト',   'フォーム送信・メール通知を確認した'],
        ['テスト',   'PageSpeed Insights の目標値を満たした'],
        ['テスト',   'リンク切れ・誤字脱字がない'],
        ['公開',     'OGP / favicon / meta 情報を確認した'],
        ['公開',     'アクセス解析の計測を確認した'],
      ]
    : [
        ['要件定義',   '要件定義書をレビューし、プロダクトオーナーの承認を得た'],
        ['基本設計',   '非機能要件（性能・可用性・セキュリティ）が数値で決まっている'],
        ['詳細設計',   'API 仕様とデータモデルのレビューが完了した'],
        ['MVP',        'すべての変更がコードレビューを通っている'],
        ['MVP',        '単体テストのカバレッジが目標を満たしている'],
        ['結合テスト', 'Must 機能のテストケースがすべて合格した'],
        ['結合テスト', '致命・重大な不具合が 0 件'],
        ['結合テスト', '性能テストで目標値を満たした'],
        ['結合テスト', '脆弱性診断（または自己診断）を実施した'],
        ['受入',       '受入テストで発注者の合格判定を得た'],
        ['リリース',   'リリース手順と切り戻し手順を確認した'],
        ['リリース',   '監視・アラートが動作することを確認した'],
        ['リリース',   'バックアップと復旧手順を確認した'],
      ];
  const quality = qDefs.map(([kw, title]) => ({
    id: pmUid(), phaseId: phaseBy(kw).id, title, owner: roleOf('QA'), done: false,
  }));

  /* ---- リスク ---- */
  const risks = [
    { title: '要件の追加・変更によるスケジュール遅延', impact: '高', likelihood: '中', response: '変更は調整事項に記録し、影響（工数・期日）を見積もってから承認する' },
    { title: '社外メンバーとの認識のずれ',             impact: '中', likelihood: '中', response: '週次定例で仕様と進捗を確認し、決定事項を必ずログに残す' },
    { title: '素材・原稿・確認の戻りが遅れる',         impact: '中', likelihood: '高', response: '依頼時に期日を明記し、期日の 2 日前にリマインドする' },
  ];
  if (!a.budget || /未定|まだ/.test(a.budget)) risks.push({ title: '予算が未確定', impact: '高', likelihood: '中', response: '要件定義の完了までに予算の上限を決める' });
  const riskList = risks.map(r => ({ id: pmUid(), ...r, owner: members[0].role, status: '監視中' }));

  /* ---- 調整事項 ---- */
  const coord = [
    { type: '会議', title: 'キックオフ会議の開催', detail: '目的・スコープ・体制・スケジュールを全員で確認する', owner: members[0].role, due: pmAddDays(start, 3) },
    { type: '確認', title: '用件定義書の内容確認', detail: 'RequiBot で作成した用件定義書を共有し、修正点をもらう', owner: members[1].role, due: phases[0].end },
    { type: '依頼', title: '体制と連絡手段の確定', detail: '各メンバーの連絡先・連絡ツール（Slack / Chatwork / メール）を決める', owner: members[0].role, due: pmAddDays(start, 5) },
  ].map(c => ({ id: pmUid(), date: start, status: '未対応', ...c }));

  return {
    version: 1,
    mode: currentMode,
    meta: {
      name: (isWeb ? (a.site_type || 'Webサイト') : (a.app_type || 'アプリ / システム')) + ' 制作プロジェクト',
      start,
      updatedAt: new Date().toISOString(),
    },
    members, phases, milestones, specs, tasks, quality,
    defects: [], risks: riskList, coord,
  };
}

/* ============================================================
   Modal control
   ============================================================ */
function openPMModal() {
  if (!currentMode) return;
  pmState = pmLoad() || pmSeedFromAnswers();
  // 案件名を正とする
  const project = getCurrentProject();
  if (project) pmState.meta.name = project.name;
  pmSave();
  document.getElementById('pm-modal').classList.add('open');
  document.getElementById('pm-project-name').value = pmState.meta.name || '';
  switchPMTab(pmTab);
}
function closePMModal() {
  document.getElementById('pm-modal').classList.remove('open');
}
function onPMOverlayClick(e) {
  if (e.target === document.getElementById('pm-modal')) closePMModal();
}
function switchPMTab(tab) {
  pmTab = tab;
  document.querySelectorAll('.pm-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  renderPM();
}
function onPMNameInput(el) {
  pmState.meta.name = el.value;
  pmTouch();
  if (currentProjectId) setProjectName(currentProjectId, el.value);
}
function pmTouch() {
  pmState.meta.updatedAt = new Date().toISOString();
  pmSave();
}

function regeneratePM() {
  if (!confirm('用件定義の回答から管理データを作り直します。\n手で編集した内容は消えます。よろしいですか？')) return;
  pmState = pmSeedFromAnswers();
  const project = getCurrentProject();
  if (project) pmState.meta.name = project.name;
  pmSave();
  document.getElementById('pm-project-name').value = pmState.meta.name;
  renderPM();
  showToast('✅ 回答から作り直しました');
}

/* ============================================================
   Derived values
   ============================================================ */
function pmTaskProgress(t) {
  return t.status === '完了' ? 100 : Math.max(0, Math.min(100, Number(t.progress) || 0));
}
function pmOverallProgress() {
  const ts = pmState.tasks;
  if (!ts.length) return 0;
  return Math.round(ts.reduce((s, t) => s + pmTaskProgress(t), 0) / ts.length);
}
function pmPhaseProgress(phase) {
  const ts = pmState.tasks.filter(t => t.phaseId === phase.id);
  if (phase.status === '完了') return 100;
  if (!ts.length) return 0;
  return Math.round(ts.reduce((s, t) => s + pmTaskProgress(t), 0) / ts.length);
}
/** フェーズの健康状態: 完了 / 遅延 / 遅延リスク / 順調 / 未開始 */
function pmPhaseHealth(phase) {
  const today = pmToday();
  const prog  = pmPhaseProgress(phase);
  if (phase.status === '完了' || prog === 100) return { label: '完了', cls: 'done' };
  if (phase.end && today > phase.end) return { label: '遅延', cls: 'late' };
  if (phase.start && today < phase.start) return { label: '未開始', cls: 'idle' };
  const span     = Math.max(1, pmDiffDays(phase.start, phase.end) + 1);
  const expected = Math.round((pmDiffDays(phase.start, today) + 1) / span * 100);
  if (prog + 20 < expected) return { label: '遅延リスク', cls: 'risk' };
  return { label: '順調', cls: 'ok' };
}
function pmOverdueTasks() {
  const today = pmToday();
  return pmState.tasks.filter(t => t.due && t.due < today && t.status !== '完了');
}
function pmOpenCoord() {
  return pmState.coord.filter(c => c.status !== '完了');
}
function pmPhaseName(id) {
  return (pmState.phases.find(p => p.id === id) || {}).name || '—';
}
function pmMemberOptions() {
  pmState.members.forEach(m => { if (!m._label) m._label = pmMemberLabel(m); });
  return ['', ...pmState.members.map(pmMemberLabel)];
}
function pmSyncMemberRefs(member) {
  const oldLabel = member._label;
  const newLabel = pmMemberLabel(member);
  member._label = newLabel;
  if (!oldLabel || oldLabel === newLabel) return;
  ['phases', 'milestones', 'specs', 'tasks', 'quality', 'defects', 'risks', 'coord', 'estimate'].forEach(list => {
    (pmState[list] || []).forEach(r => {
      if (r.owner === oldLabel)    r.owner = newLabel;
      if (r.assignee === oldLabel) r.assignee = newLabel;
    });
  });
}
function pmMemberLabel(m) {
  return m.name ? `${m.name}（${m.role}）` : m.role;
}

/* ============================================================
   Generic editable table
   ============================================================ */
/**
 * columns: [{ key, label, type: text|textarea|date|number|select|check, options?, width? }]
 */
function pmTable(list, columns, opts = {}) {
  const rows = pmState[list];
  const head = columns.map(c => `<th style="${c.width ? 'width:' + c.width : ''}">${c.label}</th>`).join('')
    + `<th class="pm-col-act"></th>`;

  const body = rows.map(row => {
    const cells = columns.map(c => `<td>${pmCell(list, row, c)}</td>`).join('');
    const extra = opts.rowAction ? opts.rowAction(row) : '';
    return `<tr data-id="${row.id}">${cells}
      <td class="pm-col-act">${extra}
        <button class="pm-icon-btn danger" title="削除" onclick="pmDeleteRow('${list}','${row.id}')"><i class="fa-solid fa-trash-can"></i></button>
      </td></tr>`;
  }).join('');

  const empty = rows.length ? '' : `<tr><td colspan="${columns.length + 1}" class="pm-empty">まだありません</td></tr>`;

  return `
    <div class="pm-table-wrap">
      <table class="pm-table">
        <thead><tr>${head}</tr></thead>
        <tbody>${body}${empty}</tbody>
      </table>
    </div>
    <button class="pm-add-btn" onclick="pmAddRow('${list}')"><i class="fa-solid fa-plus"></i> ${opts.addLabel || '行を追加'}</button>`;
}

function pmCell(list, row, c) {
  const v    = row[c.key];
  const data = `data-list="${list}" data-id="${row.id}" data-key="${c.key}"`;
  switch (c.type) {
    case 'textarea':
      return `<textarea class="pm-input" rows="2" ${data}>${pmEsc(v)}</textarea>`;
    case 'date':
      return `<input type="date" class="pm-input" value="${pmEsc(v)}" ${data} data-rerender="1">`;
    case 'number':
      return `<input type="number" min="0" max="${c.max || 100}" step="${c.step || 10}" class="pm-input pm-input--num" value="${pmEsc(v)}" ${data} data-max="${c.max || 100}" data-rerender="1">`;
    case 'calc':
      return `<span class="pm-calc">${c.calc(row)}</span>`;
    case 'check':
      return `<input type="checkbox" class="pm-check" ${v ? 'checked' : ''} ${data} data-rerender="1">`;
    case 'select': {
      const options = typeof c.options === 'function' ? c.options() : c.options;
      const has = options.some(o => (typeof o === 'object' ? o.value : o) === v);
      const list2 = has || !v ? options : [v, ...options];
      const html = list2.map(o => {
        const val = typeof o === 'object' ? o.value : o;
        const lab = typeof o === 'object' ? o.label : (o || '（未設定）');
        return `<option value="${pmEsc(val)}" ${val === v ? 'selected' : ''}>${pmEsc(lab)}</option>`;
      }).join('');
      return `<select class="pm-input pm-select ${c.badge ? 'pm-badge-' + pmBadgeCls(v) : ''}" ${data} data-rerender="1">${html}</select>`;
    }
    default:
      return `<input type="text" class="pm-input" value="${pmEsc(v)}" ${data}>`;
  }
}

function pmBadgeCls(v) {
  if (['完了', '承認済', '承認', '確認済', '解消', '順調'].includes(v)) return 'ok';
  if (['進行中', 'レビュー中', '修正中', '対応中', '修正済'].includes(v)) return 'prog';
  if (['差し戻し', '遅延', '致命', '高', '未対応'].includes(v)) return 'bad';
  if (['重大', '中', '保留', '遅延リスク', '検討中'].includes(v)) return 'warn';
  return 'idle';
}

const PM_NEW_ROW = {
  members:    () => ({ name: '', role: '新しいメンバー', side: '社内', org: '', contact: '', resp: '' }),
  phases:     () => {
    const last = pmState.phases[pmState.phases.length - 1];
    const s = last ? pmAddDays(last.end, 1) : pmToday();
    return { name: '新しいフェーズ', owner: '', start: s, end: pmAddDays(s, 13), status: '未着手' };
  },
  milestones: () => ({ title: '新しいマイルストーン', date: pmToday(), owner: '', done: false }),
  specs:      () => ({ title: '新しい仕様', category: '機能', detail: '', acceptance: '', priority: 'Should', status: '下書き', owner: '', version: 'v0.1' }),
  tasks:      () => ({ title: '新しいタスク', phaseId: (pmState.phases[0] || {}).id || '', assignee: '', due: pmToday(), progress: 0, status: '未着手' }),
  quality:    () => ({ phaseId: (pmState.phases[0] || {}).id || '', title: '新しいチェック項目', owner: '', done: false }),
  defects:    () => ({ title: '', severity: '軽微', assignee: '', found: pmToday(), status: '未対応' }),
  risks:      () => ({ title: '', impact: '中', likelihood: '中', response: '', owner: '', status: '監視中' }),
  coord:      () => ({ date: pmToday(), type: '依頼', title: '', detail: '', owner: '', due: pmAddDays(pmToday(), 7), status: '未対応' }),
  estimate:   () => ({ phaseId: (pmState.phases[0] || {}).id || '', title: '新しい作業', owner: '', days: 1, rate: 50000, note: '' }),
  changes:    () => ({ date: pmToday(), title: '', detail: '', days: 1, rate: 50000, impact: 0, status: '検討中' }),
};

function pmAddRow(list) {
  pmState[list].push({ id: pmUid(), ...PM_NEW_ROW[list]() });
  pmTouch();
  renderPM();
}
function pmDeleteRow(list, id) {
  if (!confirm('この行を削除しますか？')) return;
  pmState[list] = pmState[list].filter(r => r.id !== id);
  pmTouch();
  renderPM();
}

/** 入力の変更をデータに反映する（モーダル本体へのイベント委譲） */
function pmOnFieldEvent(e) {
  const el = e.target;
  // 見積もりの条件（予備費・消費税・予算など）
  if (el.dataset && el.dataset.estmeta) {
    const k = el.dataset.estmeta;
    pmState.estMeta[k] = el.type === 'number' ? Math.max(0, Number(el.value) || 0) : el.value;
    pmTouch();
    if (e.type === 'change') renderPM();
    return;
  }
  if (!el.dataset || !el.dataset.list) return;
  const row = pmState[el.dataset.list].find(r => r.id === el.dataset.id);
  if (!row) return;
  const key = el.dataset.key;

  if (el.type === 'checkbox')      row[key] = el.checked;
  else if (el.type === 'number')   row[key] = Math.max(0, Math.min(Number(el.dataset.max) || 100, Number(el.value) || 0));
  else                             row[key] = el.value;

  // 進捗と状態の整合
  if (el.dataset.list === 'tasks') {
    if (key === 'progress') {
      if (row.progress >= 100) row.status = '完了';
      else if (row.progress > 0 && row.status === '未着手') row.status = '進行中';
    }
    if (key === 'status' && row.status === '完了') row.progress = 100;
  }
  // 変更を「承認」にしたら調整事項ログに残す
  if (el.dataset.list === 'changes' && key === 'status' && e.type === 'change') estOnChangeStatus(row);
  // メンバーの氏名・役割を変えたら、担当者欄の表記も追従させる
  if (el.dataset.list === 'members' && e.type === 'change') pmSyncMemberRefs(row);

  pmTouch();

  // テキスト入力は再描画しない（フォーカスとクリックを奪わないため）
  if (e.type === 'change' && el.dataset.rerender) renderPM();
}

/* ============================================================
   Render
   ============================================================ */
function renderPM() {
  const body = document.getElementById('pm-body');
  if (pmEnsureEstimate(pmState)) pmSave();
  const renderers = {
    dash: renderPMDashboard, roadmap: renderPMRoadmap, spec: renderPMSpecs,
    task: renderPMTasks, quality: renderPMQuality, team: renderPMTeam,
    est: renderPMEstimate,
  };
  const scroll = body.scrollTop;
  body.innerHTML = renderers[pmTab]();
  body.scrollTop = scroll;

  const saved = document.getElementById('pm-saved-at');
  if (saved) {
    const d = new Date(pmState.meta.updatedAt);
    saved.textContent = `自動保存 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

function pmSection(title, icon, inner, note = '') {
  return `<section class="pm-section">
    <h3 class="pm-section__title"><i class="fa-solid ${icon}"></i> ${title}</h3>
    ${note ? `<p class="pm-note">${note}</p>` : ''}
    ${inner}
  </section>`;
}

/* ---------- ダッシュボード ---------- */
function renderPMDashboard() {
  const s        = pmState;
  const overall  = pmOverallProgress();
  const overdue  = pmOverdueTasks();
  const openC    = pmOpenCoord();
  const specOk   = s.specs.filter(x => x.status === '承認済').length;
  const qDone    = s.quality.filter(q => q.done).length;
  const openDef  = s.defects.filter(d => !['修正済', '確認済'].includes(d.status));
  const critical = openDef.filter(d => d.severity !== '軽微').length;
  const today    = pmToday();
  const soon     = pmAddDays(today, 14);

  const kpi = (label, value, sub, cls = '') =>
    `<div class="pm-kpi ${cls}"><span class="pm-kpi__label">${label}</span><strong class="pm-kpi__value">${value}</strong><span class="pm-kpi__sub">${sub}</span></div>`;

  const lastPhase = s.phases[s.phases.length - 1];
  const kpis = `<div class="pm-kpis">
    ${kpi('全体の進捗', overall + '%', `タスク ${s.tasks.filter(t => t.status === '完了').length} / ${s.tasks.length} 完了`)}
    ${kpi('期限切れタスク', overdue.length, overdue.length ? '対応が必要です' : '問題なし', overdue.length ? 'bad' : 'ok')}
    ${kpi('未完了の調整事項', openC.length, `うち期限切れ ${openC.filter(c => c.due && c.due < today).length}`, openC.some(c => c.due && c.due < today) ? 'warn' : '')}
    ${kpi('仕様の承認', s.specs.length ? Math.round(specOk / s.specs.length * 100) + '%' : '—', `${specOk} / ${s.specs.length} 承認済`)}
    ${kpi('品質ゲート', s.quality.length ? Math.round(qDone / s.quality.length * 100) + '%' : '—', `${qDone} / ${s.quality.length} 確認済`)}
    ${kpi('未解決の不具合', openDef.length, `致命・重大 ${critical}`, critical ? 'bad' : '')}
    ${kpi('完了予定', lastPhase ? pmFmtDate(lastPhase.end) : '—', lastPhase ? `残り ${Math.max(0, pmDiffDays(today, lastPhase.end))} 日` : '')}
    ${(() => { const et = estTotals(), eb = estBudgetStatus(et); return kpi('見積もり（税込）', estMan(et.finalTotal), eb.label + (et.pending.length ? ` / 検討中の変更 ${et.pending.length}件` : ''), eb.cls === 'idle' ? '' : eb.cls); })()}
  </div>`;

  const phaseRows = s.phases.map(p => {
    const h = pmPhaseHealth(p);
    const prog = pmPhaseProgress(p);
    return `<tr><td>${pmEsc(p.name)}</td><td>${pmFmtDate(p.start)} 〜 ${pmFmtDate(p.end)}</td><td>${pmEsc(p.owner || '—')}</td>
      <td><div class="pm-mini-bar"><span style="width:${prog}%"></span></div><small>${prog}%</small></td>
      <td><span class="pm-badge pm-badge-${h.cls}">${h.label}</span></td></tr>`;
  }).join('');

  const upcoming = [
    ...s.milestones.filter(m => !m.done && m.date >= today && m.date <= soon).map(m => ({ date: m.date, label: `◆ ${m.title}`, who: m.owner })),
    ...s.tasks.filter(t => t.status !== '完了' && t.due >= today && t.due <= soon).map(t => ({ date: t.due, label: t.title, who: t.assignee })),
    ...openC.filter(c => c.due >= today && c.due <= soon).map(c => ({ date: c.due, label: `【${c.type}】${c.title}`, who: c.owner })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const listHTML = (items, emptyText) => items.length
    ? `<ul class="pm-list">${items.map(i => `<li><span class="pm-list__date">${pmFmtDate(i.date)}</span><span>${pmEsc(i.label)}</span><span class="pm-list__who">${pmEsc(i.who || '')}</span></li>`).join('')}</ul>`
    : `<p class="pm-empty">${emptyText}</p>`;

  const alerts = [
    ...overdue.map(t => ({ date: t.due, label: `期限切れ: ${t.title}`, who: t.assignee })),
    ...openC.filter(c => c.due && c.due < today).map(c => ({ date: c.due, label: `期限切れの調整: ${c.title}`, who: c.owner })),
    ...openDef.filter(d => d.severity === '致命').map(d => ({ date: d.found, label: `致命的な不具合: ${d.title || '（無題）'}`, who: d.assignee })),
  ];

  return `
    ${kpis}
    ${pmSection('フェーズごとの状況', 'fa-heart-pulse',
      `<div class="pm-table-wrap"><table class="pm-table pm-table--read"><thead><tr><th>フェーズ</th><th>期間</th><th>責任者</th><th>進捗</th><th>状態</th></tr></thead><tbody>${phaseRows}</tbody></table></div>`,
      '「遅延リスク」は、経過日数に対してタスクの進捗が 20% 以上遅れているフェーズです。')}
    <div class="pm-grid-2">
      ${pmSection('要対応', 'fa-triangle-exclamation', listHTML(alerts, '要対応の項目はありません 👍'))}
      ${pmSection('今後 2 週間の予定', 'fa-calendar-days', listHTML(upcoming, '2 週間以内の予定はありません'))}
    </div>
    ${pmSection('週次レポート', 'fa-file-lines',
      `<div class="pm-btn-row">
         <button class="pm-btn" onclick="pmShowOutput(buildPMWeeklyReport(), '週次レポート')"><i class="fa-solid fa-wand-magic-sparkles"></i> 週次レポートを作成</button>
         <button class="pm-btn ghost" onclick="pmShowOutput(buildPMAgenda(), '定例会議アジェンダ')"><i class="fa-solid fa-list-check"></i> 定例アジェンダを作成</button>
       </div>
       <div id="pm-output"></div>`,
      '社内外のメンバーへの進捗共有用に、今の状況から文面を作ります。')}
  `;
}

/* ---------- ロードマップ ---------- */
function renderPMRoadmap() {
  const s = pmState;
  return `
    ${pmSection('ロードマップ', 'fa-chart-gantt', renderPMGantt())}
    ${pmSection('フェーズ', 'fa-layer-group', pmTable('phases', [
      { key: 'name',   label: 'フェーズ名', width: '22%' },
      { key: 'owner',  label: '責任者', type: 'select', options: pmMemberOptions },
      { key: 'start',  label: '開始', type: 'date' },
      { key: 'end',    label: '終了', type: 'date' },
      { key: 'status', label: '状態', type: 'select', options: PM_OPTIONS.phaseStatus, badge: true },
    ], { addLabel: 'フェーズを追加' }),
      `<button class="pm-link-btn" onclick="pmShiftAll()"><i class="fa-solid fa-arrows-left-right"></i> 全体の日程をずらす</button>`)}
    ${pmSection('マイルストーン', 'fa-flag-checkered', pmTable('milestones', [
      { key: 'title', label: 'マイルストーン', width: '36%' },
      { key: 'date',  label: '期日', type: 'date' },
      { key: 'owner', label: '責任者', type: 'select', options: pmMemberOptions },
      { key: 'done',  label: '達成', type: 'check' },
    ], { addLabel: 'マイルストーンを追加' }))}
  `;
}

function renderPMGantt() {
  const s = pmState;
  const dated = s.phases.filter(p => p.start && p.end);
  if (!dated.length) return '<p class="pm-empty">フェーズに開始日と終了日を入れるとチャートが表示されます</p>';

  const today = pmToday();
  let min = dated.reduce((m, p) => p.start < m ? p.start : m, dated[0].start);
  let max = dated.reduce((m, p) => p.end > m ? p.end : m, dated[0].end);
  s.milestones.forEach(m => { if (m.date) { if (m.date < min) min = m.date; if (m.date > max) max = m.date; } });
  const total = Math.max(1, pmDiffDays(min, max) + 1);
  const pos   = d => (pmDiffDays(min, d) / total * 100);

  // 月の目盛り
  const ticks = [];
  const d0 = new Date(min + 'T00:00:00');
  let t = new Date(d0.getFullYear(), d0.getMonth() + (d0.getDate() > 1 ? 1 : 0), 1);
  while (true) {
    const ts = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-01`;
    if (ts > max) break;
    ticks.push(`<span class="pm-gantt__tick" style="left:${pos(ts)}%">${t.getMonth() + 1}月</span>`);
    t = new Date(t.getFullYear(), t.getMonth() + 1, 1);
  }

  const rows = dated.map(p => {
    const h    = pmPhaseHealth(p);
    const left = pos(p.start);
    const w    = Math.max(1.2, (pmDiffDays(p.start, p.end) + 1) / total * 100);
    const prog = pmPhaseProgress(p);
    return `<div class="pm-gantt__row">
      <div class="pm-gantt__label" title="${pmEsc(p.name)}">${pmEsc(p.name)}</div>
      <div class="pm-gantt__track">
        <div class="pm-gantt__bar pm-gantt__bar--${h.cls}" style="left:${left}%;width:${w}%" title="${pmEsc(p.name)} ${pmFmtDate(p.start)}〜${pmFmtDate(p.end)}（${h.label} / ${prog}%）">
          <span class="pm-gantt__prog" style="width:${prog}%"></span>
        </div>
      </div>
    </div>`;
  }).join('');

  const ms = s.milestones.filter(m => m.date).map(m =>
    `<span class="pm-gantt__ms ${m.done ? 'done' : ''}" style="left:${pos(m.date)}%" title="◆ ${pmEsc(m.title)}（${pmFmtDate(m.date)}）"></span>`).join('');

  const todayLine = (today >= min && today <= max)
    ? `<span class="pm-gantt__today" style="left:${pos(today)}%"><em>今日</em></span>` : '';

  return `<div class="pm-gantt">
    <div class="pm-gantt__row pm-gantt__row--head"><div class="pm-gantt__label"></div><div class="pm-gantt__track">${ticks.join('')}</div></div>
    <div class="pm-gantt__body">
      ${rows}
      <div class="pm-gantt__row pm-gantt__row--ms"><div class="pm-gantt__label">マイルストーン</div><div class="pm-gantt__track">${ms}</div></div>
      <div class="pm-gantt__overlay"><div class="pm-gantt__label"></div><div class="pm-gantt__track">${todayLine}</div></div>
    </div>
    <div class="pm-gantt__legend">
      <span><i class="pm-dot ok"></i>順調</span><span><i class="pm-dot risk"></i>遅延リスク</span><span><i class="pm-dot late"></i>遅延</span><span><i class="pm-dot done"></i>完了</span><span><i class="pm-dot idle"></i>未開始</span><span>◆ マイルストーン</span>
    </div>
  </div>`;
}

function pmShiftAll() {
  const v = prompt('全フェーズ・マイルストーン・タスクの日程を何日ずらしますか？\n（前倒しはマイナス。例: 7 / -3）', '7');
  if (v === null) return;
  const n = parseInt(v, 10);
  if (!n) return;
  pmState.phases.forEach(p => { if (p.start) p.start = pmAddDays(p.start, n); if (p.end) p.end = pmAddDays(p.end, n); });
  pmState.milestones.forEach(m => { if (m.date) m.date = pmAddDays(m.date, n); });
  pmState.tasks.forEach(t => { if (t.due && t.status !== '完了') t.due = pmAddDays(t.due, n); });
  pmTouch();
  renderPM();
  showToast(`✅ 日程を ${n > 0 ? '+' : ''}${n} 日ずらしました`);
}

/* ---------- 仕様設計 ---------- */
function renderPMSpecs() {
  const s = pmState;
  const count = st => s.specs.filter(x => x.status === st).length;
  const summary = `<div class="pm-chips">
    ${PM_OPTIONS.specStatus.map(st => `<span class="pm-badge pm-badge-${pmBadgeCls(st)}">${st} ${count(st)}</span>`).join('')}
    <span class="pm-chips__sep"></span>
    ${PM_OPTIONS.priority.map(p => `<span class="pm-chip">${p} ${s.specs.filter(x => x.priority === p).length}</span>`).join('')}
  </div>`;

  return pmSection('仕様一覧', 'fa-file-signature',
    summary + pmTable('specs', [
      { key: 'title',      label: '仕様名', width: '15%' },
      { key: 'category',   label: '分類', type: 'select', options: PM_OPTIONS.specCategory },
      { key: 'detail',     label: '仕様の内容', type: 'textarea', width: '22%' },
      { key: 'acceptance', label: '受け入れ条件', type: 'textarea', width: '22%' },
      { key: 'priority',   label: '優先度', type: 'select', options: PM_OPTIONS.priority },
      { key: 'owner',      label: '担当', type: 'select', options: pmMemberOptions },
      { key: 'status',     label: '状態', type: 'select', options: PM_OPTIONS.specStatus, badge: true },
      { key: 'version',    label: '版', width: '60px' },
    ], { addLabel: '仕様を追加' }),
    '用件定義の回答から仕様の候補を作りました。「受け入れ条件」を具体的にし、関係者のレビューを通ったら「承認済」にします。承認済の仕様を変えるときは版を上げ、調整事項に記録してください。');
}

/* ---------- タスク ---------- */
function renderPMTasks() {
  const phaseOpts = () => pmState.phases.map(p => ({ value: p.id, label: p.name }));
  const overdueIds = new Set(pmOverdueTasks().map(t => t.id));
  const html = pmSection('タスク（WBS）', 'fa-list-check', pmTable('tasks', [
    { key: 'title',    label: 'タスク', width: '28%' },
    { key: 'phaseId',  label: 'フェーズ', type: 'select', options: phaseOpts },
    { key: 'assignee', label: '担当', type: 'select', options: pmMemberOptions },
    { key: 'due',      label: '期限', type: 'date' },
    { key: 'progress', label: '進捗%', type: 'number', width: '80px' },
    { key: 'status',   label: '状態', type: 'select', options: PM_OPTIONS.taskStatus, badge: true },
  ], { addLabel: 'タスクを追加' }),
    '進捗%を入れるとフェーズの進捗とダッシュボードに反映されます。期限を過ぎた未完了タスクは赤く表示されます。');
  // 期限切れ行に印を付ける
  return html.replace(/<tr data-id="([^"]+)">/g, (m, id) => overdueIds.has(id) ? `<tr data-id="${id}" class="pm-row-late">` : m);
}

/* ---------- 品質・リスク ---------- */
function renderPMQuality() {
  const phaseOpts = () => pmState.phases.map(p => ({ value: p.id, label: p.name }));
  const s = pmState;
  const gates = s.phases.map(p => {
    const items = s.quality.filter(q => q.phaseId === p.id);
    if (!items.length) return '';
    const done = items.filter(q => q.done).length;
    return `<span class="pm-chip ${done === items.length ? 'ok' : ''}">${pmEsc(p.name)} ${done}/${items.length}</span>`;
  }).join('');

  return `
    ${pmSection('品質ゲート（チェックリスト）', 'fa-clipboard-check',
      `<div class="pm-chips">${gates}</div>` + pmTable('quality', [
        { key: 'done',    label: '確認', type: 'check', width: '50px' },
        { key: 'phaseId', label: 'フェーズ', type: 'select', options: phaseOpts },
        { key: 'title',   label: '確認項目', width: '50%' },
        { key: 'owner',   label: '確認者', type: 'select', options: pmMemberOptions },
      ], { addLabel: 'チェック項目を追加' }),
      '各フェーズの終わりに、ここの項目がすべて確認できてから次へ進みます。')}
    ${pmSection('不具合管理', 'fa-bug', pmTable('defects', [
      { key: 'title',    label: '不具合の内容', width: '36%' },
      { key: 'severity', label: '重要度', type: 'select', options: PM_OPTIONS.severity, badge: true },
      { key: 'assignee', label: '担当', type: 'select', options: pmMemberOptions },
      { key: 'found',    label: '発見日', type: 'date' },
      { key: 'status',   label: '状態', type: 'select', options: PM_OPTIONS.defectStatus, badge: true },
    ], { addLabel: '不具合を登録' }))}
    ${pmSection('リスク', 'fa-shield-halved', pmTable('risks', [
      { key: 'title',      label: 'リスク', width: '24%' },
      { key: 'impact',     label: '影響', type: 'select', options: PM_OPTIONS.level, badge: true },
      { key: 'likelihood', label: '可能性', type: 'select', options: PM_OPTIONS.level, badge: true },
      { key: 'response',   label: '対策', type: 'textarea', width: '30%' },
      { key: 'owner',      label: '担当', type: 'select', options: pmMemberOptions },
      { key: 'status',     label: '状態', type: 'select', options: PM_OPTIONS.riskStatus, badge: true },
    ], { addLabel: 'リスクを追加' }))}
  `;
}

/* ---------- メンバー・調整 ---------- */
function renderPMTeam() {
  const s = pmState;
  const inside  = s.members.filter(m => m.side === '社内').length;
  const outside = s.members.filter(m => m.side === '社外').length;

  return `
    ${pmSection('メンバー（社内 / 社外）', 'fa-users',
      `<div class="pm-chips"><span class="pm-chip">社内 ${inside}名</span><span class="pm-chip">社外 ${outside}名</span></div>` +
      pmTable('members', [
        { key: 'name',    label: '氏名', width: '14%' },
        { key: 'role',    label: '役割', width: '18%' },
        { key: 'side',    label: '区分', type: 'select', options: PM_OPTIONS.side },
        { key: 'org',     label: '所属・会社', width: '14%' },
        { key: 'contact', label: '連絡先', width: '16%' },
        { key: 'resp',    label: '責任範囲', width: '22%' },
      ], { addLabel: 'メンバーを追加' }),
      '担当者の選択肢はここのメンバーから作られます。')}
    ${pmSection('調整事項ログ（依頼・確認・決定・課題）', 'fa-comments', pmTable('coord', [
      { key: 'date',   label: '起票日', type: 'date' },
      { key: 'type',   label: '種別', type: 'select', options: PM_OPTIONS.coordType },
      { key: 'title',  label: '件名', width: '18%' },
      { key: 'detail', label: '内容・決定事項', type: 'textarea', width: '24%' },
      { key: 'owner',  label: '担当', type: 'select', options: pmMemberOptions },
      { key: 'due',    label: '期限', type: 'date' },
      { key: 'status', label: '状態', type: 'select', options: PM_OPTIONS.coordStatus, badge: true },
    ], {
      addLabel: '調整事項を追加',
      rowAction: row => `<button class="pm-icon-btn" title="依頼文を作成" onclick="pmShowRequest('${row.id}')"><i class="fa-solid fa-envelope"></i></button>`,
    }),
      '口頭やチャットで決まったことも、ここに残しておくと後で揉めません。✉ ボタンで、その件の依頼文を作れます。')}
    ${pmSection('連絡文', 'fa-paper-plane',
      `<div class="pm-btn-row">
         <button class="pm-btn" onclick="pmShowOutput(buildPMAgenda(), '定例会議アジェンダ')"><i class="fa-solid fa-list-check"></i> 定例アジェンダを作成</button>
         <button class="pm-btn ghost" onclick="pmShowOutput(buildPMWeeklyReport(), '週次レポート')"><i class="fa-solid fa-file-lines"></i> 週次レポートを作成</button>
       </div>
       <div id="pm-output"></div>`)}
  `;
}

/* ============================================================
   文面の生成
   ============================================================ */
function pmShowOutput(text, title) {
  const el = document.getElementById('pm-output');
  if (!el) return;
  el.innerHTML = `<div class="pm-output">
    <div class="pm-output__head"><strong>${pmEsc(title)}</strong>
      <button class="pm-btn small" onclick="pmCopyOutput()"><i class="fa-solid fa-copy"></i> コピー</button></div>
    <textarea id="pm-output-text" class="pm-output__text" rows="14">${pmEsc(text)}</textarea>
  </div>`;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function pmCopyOutput() {
  const t = document.getElementById('pm-output-text');
  navigator.clipboard.writeText(t.value)
    .then(() => showToast('✅ コピーしました'))
    .catch(() => { t.select(); showToast('選択しました。Ctrl+C でコピーしてください'); });
}

function pmShowRequest(id) {
  const c = pmState.coord.find(x => x.id === id);
  if (!c) return;
  const m = pmState.members.find(mm => pmMemberLabel(mm) === c.owner);
  const to = m ? (m.name ? `${m.org ? m.org + ' ' : ''}${m.name} 様` : `${m.role} ご担当者様`) : 'ご担当者様';
  const pm = pmState.members[0];
  const from = pm ? (pm.name || pm.role) : 'プロジェクトマネージャー';
  const verb = { 依頼: 'ご対応', 確認: 'ご確認', 会議: 'ご出席', 決定: 'ご承認', 課題: 'ご相談' }[c.type] || 'ご対応';

  const text = `件名：【${pmState.meta.name}】${c.title || '（件名）'}について（${c.type === '決定' ? '決定事項のご連絡' : `${verb}のお願い`}）

${to}

お世話になっております。${from}です。
「${pmState.meta.name}」について、下記の件で${verb}をお願いいたします。

■ 件名
${c.title || '（件名）'}

■ 内容
${c.detail || '（内容を記入）'}

■ 期限
${c.due ? c.due.replace(/-/g, '/') : '（期限）'}

■ 関連する予定
${pmState.milestones.filter(ms => !ms.done).slice(0, 2).map(ms => `・${ms.title}（${ms.date.replace(/-/g, '/')}）`).join('\n') || '・特になし'}

ご不明な点があれば、お気軽にお知らせください。
よろしくお願いいたします。`;

  pmShowOutput(text, `依頼文：${c.title || '（無題）'}`);
}

function buildPMAgenda() {
  const s     = pmState;
  const today = pmToday();
  const soon  = pmAddDays(today, 14);
  const lines = [];
  lines.push(`# ${s.meta.name} 定例会議（${today.replace(/-/g, '/')}）`);
  lines.push('');
  lines.push(`参加者: ${s.members.map(pmMemberLabel).join('、')}`);
  lines.push('');
  lines.push('## 1. 全体の進捗');
  lines.push(`- 全体進捗: ${pmOverallProgress()}%`);
  s.phases.forEach(p => {
    const h = pmPhaseHealth(p);
    if (h.cls !== 'idle' && h.cls !== 'done') lines.push(`- ${p.name}: ${pmPhaseProgress(p)}%（${h.label}）`);
  });
  lines.push('');
  lines.push('## 2. 期限切れ・遅れているもの');
  const od = pmOverdueTasks();
  if (od.length) od.forEach(t => lines.push(`- [ ] ${t.title}（担当: ${t.assignee || '未設定'} / 期限: ${pmFmtDate(t.due)}）`));
  else lines.push('- なし');
  lines.push('');
  lines.push('## 3. 調整・決定が必要な事項');
  const oc = pmOpenCoord();
  if (oc.length) oc.forEach(c => lines.push(`- [ ] 【${c.type}】${c.title}（担当: ${c.owner || '未設定'} / 期限: ${pmFmtDate(c.due)}）`));
  else lines.push('- なし');
  lines.push('');
  lines.push('## 4. レビュー待ちの仕様');
  const rv = s.specs.filter(x => x.status === 'レビュー中' || x.status === '差し戻し');
  if (rv.length) rv.forEach(x => lines.push(`- ${x.title}（${x.status} / ${x.version}）`));
  else lines.push('- なし');
  lines.push('');
  lines.push('## 5. 品質・不具合');
  const od2 = s.defects.filter(d => !['修正済', '確認済'].includes(d.status));
  lines.push(`- 未解決の不具合: ${od2.length}件（致命 ${od2.filter(d => d.severity === '致命').length} / 重大 ${od2.filter(d => d.severity === '重大').length}）`);
  const rk = s.risks.filter(r => r.status !== '解消' && r.impact === '高');
  rk.forEach(r => lines.push(`- 高リスク: ${r.title}`));
  lines.push('');
  lines.push('## 6. 今後 2 週間の予定');
  const ms = s.milestones.filter(m => !m.done && m.date >= today && m.date <= soon);
  const tk = s.tasks.filter(t => t.status !== '完了' && t.due >= today && t.due <= soon);
  if (!ms.length && !tk.length) lines.push('- なし');
  ms.forEach(m => lines.push(`- ◆ ${m.title}（${pmFmtDate(m.date)}）`));
  tk.forEach(t => lines.push(`- ${t.title}（${t.assignee || '未設定'} / ${pmFmtDate(t.due)}）`));
  lines.push('');
  lines.push('## 7. 決定事項・宿題（会議中に記入）');
  lines.push('- ');
  return lines.join('\n');
}

function buildPMWeeklyReport() {
  const s     = pmState;
  const today = pmToday();
  const weekAgo = pmAddDays(today, -7);
  const next  = pmAddDays(today, 7);
  const lines = [];
  const overallHealth = s.phases.some(p => pmPhaseHealth(p).cls === 'late') ? '🔴 遅延あり'
    : (s.phases.some(p => pmPhaseHealth(p).cls === 'risk') || pmOverdueTasks().length) ? '🟡 注意' : '🟢 順調';

  lines.push(`# ${s.meta.name} 週次レポート（${today.replace(/-/g, '/')}）`);
  lines.push('');
  lines.push(`**全体の状態: ${overallHealth}　／　全体進捗: ${pmOverallProgress()}%**`);
  lines.push('');
  lines.push('## 今週の状況');
  s.phases.forEach(p => {
    const h = pmPhaseHealth(p);
    if (h.cls === 'idle') return;
    lines.push(`- ${p.name}（${pmFmtDate(p.start)}〜${pmFmtDate(p.end)}）: ${pmPhaseProgress(p)}% ${h.label}`);
  });
  lines.push('');
  lines.push('## 完了したこと');
  const done = s.tasks.filter(t => t.status === '完了' && t.due >= weekAgo);
  if (done.length) done.forEach(t => lines.push(`- ${t.title}`)); else lines.push('- （記入）');
  const msDone = s.milestones.filter(m => m.done);
  msDone.forEach(m => lines.push(`- ◆ ${m.title} 達成`));
  lines.push('');
  lines.push('## 来週の予定');
  const nx = s.tasks.filter(t => t.status !== '完了' && t.due <= next);
  if (nx.length) nx.forEach(t => lines.push(`- ${t.title}（${t.assignee || '未設定'} / ${pmFmtDate(t.due)}）`)); else lines.push('- （記入）');
  lines.push('');
  lines.push('## 課題・お願い');
  const oc = pmOpenCoord();
  if (oc.length) oc.forEach(c => lines.push(`- 【${c.type}】${c.title}（${c.owner || '未設定'} / 期限 ${pmFmtDate(c.due)}）`)); else lines.push('- なし');
  lines.push('');
  lines.push('## 品質');
  const qDone = s.quality.filter(q => q.done).length;
  lines.push(`- 品質ゲート: ${qDone} / ${s.quality.length} 確認済`);
  const od = s.defects.filter(d => !['修正済', '確認済'].includes(d.status));
  lines.push(`- 未解決の不具合: ${od.length}件`);
  lines.push(`- 仕様の承認: ${s.specs.filter(x => x.status === '承認済').length} / ${s.specs.length}`);
  return lines.join('\n');
}

/* ============================================================
   Markdown / JSON
   ============================================================ */
function buildPMMarkdown() {
  const s = pmState;
  const md = [];
  const tbl = (headers, rows) => {
    if (!rows.length) return '（なし）\n';
    const cell = v => String(v == null ? '' : v).replace(/\|/g, '\\|').replace(/\n/g, '<br>');
    return `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |\n` +
      rows.map(r => `| ${r.map(cell).join(' | ')} |`).join('\n') + '\n';
  };

  md.push(`# ${s.meta.name} プロジェクト計画書`);
  md.push(`> 作成日: ${pmToday()}　／　全体進捗: ${pmOverallProgress()}%　／　RequiBot で作成\n`);
  md.push('## 1. 体制');
  md.push(tbl(['氏名', '役割', '区分', '所属', '連絡先', '責任範囲'], s.members.map(m => [m.name || '（未設定）', m.role, m.side, m.org, m.contact, m.resp])));
  md.push('## 2. ロードマップ');
  md.push(tbl(['フェーズ', '開始', '終了', '責任者', '進捗', '状態'], s.phases.map(p => [p.name, p.start, p.end, p.owner, pmPhaseProgress(p) + '%', pmPhaseHealth(p).label])));
  md.push('### マイルストーン');
  md.push(tbl(['マイルストーン', '期日', '責任者', '達成'], s.milestones.map(m => [m.title, m.date, m.owner, m.done ? '✅' : '—'])));
  md.push('## 3. 仕様');
  md.push(tbl(['仕様名', '分類', '内容', '受け入れ条件', '優先度', '担当', '状態', '版'], s.specs.map(x => [x.title, x.category, x.detail, x.acceptance, x.priority, x.owner, x.status, x.version])));
  md.push('## 4. タスク（WBS）');
  md.push(tbl(['タスク', 'フェーズ', '担当', '期限', '進捗', '状態'], s.tasks.map(t => [t.title, pmPhaseName(t.phaseId), t.assignee, t.due, pmTaskProgress(t) + '%', t.status])));
  md.push('## 5. 品質ゲート');
  md.push(tbl(['確認', 'フェーズ', '確認項目', '確認者'], s.quality.map(q => [q.done ? '✅' : '☐', pmPhaseName(q.phaseId), q.title, q.owner])));
  md.push('## 6. 不具合');
  md.push(tbl(['内容', '重要度', '担当', '発見日', '状態'], s.defects.map(d => [d.title, d.severity, d.assignee, d.found, d.status])));
  md.push('## 7. リスク');
  md.push(tbl(['リスク', '影響', '可能性', '対策', '担当', '状態'], s.risks.map(r => [r.title, r.impact, r.likelihood, r.response, r.owner, r.status])));
  md.push('## 8. 調整事項ログ');
  md.push(tbl(['起票日', '種別', '件名', '内容', '担当', '期限', '状態'], s.coord.map(c => [c.date, c.type, c.title, c.detail, c.owner, c.due, c.status])));
  pmEnsureEstimate(s);
  md.push(buildEstimateMarkdown(tbl));
  return md.join('\n');
}

function pmSafeFileName() {
  return (pmState.meta.name || 'project').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
}
function pmDownload(content, filename, type) {
  const blob = new Blob([content], { type });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function pmDownloadMarkdown() {
  pmDownload(buildPMMarkdown(), `プロジェクト計画_${pmSafeFileName()}_${pmToday().replace(/-/g, '')}.md`, 'text/markdown;charset=utf-8');
  showToast('✅ 計画書（Markdown）を保存しました');
}
function pmExportJSON() {
  // 回答も同梱しておくと、受け取った人がトップ画面から案件ごと追加できる
  const payload = { ...pmState, requibot: { answers, currentIndex } };
  pmDownload(JSON.stringify(payload, null, 2), `requibot_pm_${pmSafeFileName()}_${pmToday().replace(/-/g, '')}.json`, 'application/json');
  showToast('✅ 共有用ファイル（JSON）を保存しました');
}
function pmImportJSON() {
  document.getElementById('pm-import-file').click();
}
function pmOnImportFile(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const lists = ['members', 'phases', 'milestones', 'specs', 'tasks', 'quality', 'defects', 'risks', 'coord'];
      if (!data || !data.meta || !lists.every(k => Array.isArray(data[k]))) throw new Error('format');
      if (data.mode && data.mode !== currentMode) {
        showToast('❌ 種類（Webサイト / アプリ）が違う案件のファイルです。トップ画面の「ファイルから追加」を使ってください');
        return;
      }
      if (!confirm(`「${data.meta.name || '（無題）'}」の管理データを、この案件に読み込みます。\n今の管理データは置き換わります。よろしいですか？`)) return;
      delete data.requibot;
      lists.forEach(k => data[k].forEach(r => { if (!r.id) r.id = pmUid(); }));
      data.meta.name = pmState.meta.name;   // 案件名はこの案件のまま
      pmState = data;
      pmTouch();
      document.getElementById('pm-project-name').value = pmState.meta.name || '';
      renderPM();
      showToast('✅ 読み込みました');
    } catch (e) {
      showToast('❌ RequiBot の共有ファイルではないようです');
    }
  };
  reader.readAsText(file);
}

/* ============================================================
   Init
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  const body = document.getElementById('pm-body');
  if (!body) return;
  body.addEventListener('input',  pmOnFieldEvent);
  body.addEventListener('change', pmOnFieldEvent);
});
