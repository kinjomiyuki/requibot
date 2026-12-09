/**
 * estimate.js — RequiBot プロジェクト管理「見積もり」タブ
 *
 *   見積もり明細 : 工程ごとの作業・担当・工数（人日）・単価。用件定義の回答から自動で作る
 *   合計         : 小計 + 予備費 + 消費税。用件定義で聞いた予算と比べる
 *   変更管理     : 追加・変更の工数と金額、日程への影響。承認すると調整事項ログに「決定」として残る
 *   出力         : 見積書（概算）と、変更見積もりの相談文
 *
 * pm.js の pmState に estimate / changes / estMeta を足して保存する。
 */

const EST_CHANGE_STATUS = ['検討中', '承認', '見送り'];

/** 役割名から 1 人日あたりの単価（円）の目安を決める */
function estRateFor(role) {
  const r = role || '';
  if (/テックリード/.test(r)) return 70000;
  if (/マネージャー|ディレクター|オーナー/.test(r)) return 60000;
  if (/エンジニア|バックエンド|フロント/.test(r)) return 60000;
  if (/デザイナー/.test(r)) return 50000;
  if (/QA|テスト/.test(r)) return 40000;
  return 50000;
}

/** 「30〜100万円」「300万円〜」「〜30万円」などを { min, max }（円）にする。未定は null */
function estParseBudget(text) {
  if (!text || /未定|まだ/.test(text)) return null;
  const t = text.replace(/,/g, '');
  const nums = [...t.matchAll(/(\d+(?:\.\d+)?)\s*(億|万)?/g)]
    .filter(m => m[1])
    .map(m => Number(m[1]) * (m[2] === '億' ? 1e8 : 1e4));
  if (!nums.length) return null;
  const startsOpen = /^\s*[〜~]/.test(t);
  const endsOpen   = /[〜~]\s*（?[^〜~\d]*$/.test(t) && !startsOpen && nums.length === 1;
  if (nums.length >= 2) return { min: nums[0], max: nums[1] };
  if (startsOpen) return { min: 0, max: nums[0] };
  if (endsOpen)   return { min: nums[0], max: null };
  return { min: nums[0], max: nums[0] };
}

function estYen(n) {
  return '¥' + Math.round(n || 0).toLocaleString('ja-JP');
}
function estMan(n) {
  const v = (n || 0) / 1e4;
  return (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('ja-JP') + '万円';
}
function estAmount(row) {
  return (Number(row.days) || 0) * (Number(row.rate) || 0);
}

/* ============================================================
   用件定義の回答から明細を作る
   ============================================================ */
function estSeed(state) {
  const a     = answers || {};
  const isWeb = state.mode === 'web';
  const items = [];
  const phaseBy = kw => (state.phases.find(p => p.name.includes(kw)) || state.phases[0] || {}).id || '';
  const memberFor = kw => {
    const m = state.members.find(mm => mm.role.includes(kw)) || state.members[0];
    return m ? pmMemberLabel(m) : '';
  };
  const add = (phaseKw, title, roleKw, days, note = '') => {
    if (!days || days <= 0) return;
    const owner = memberFor(roleKw);
    const role  = (state.members.find(m => pmMemberLabel(m) === owner) || {}).role || roleKw;
    items.push({ id: pmUid(), phaseId: phaseBy(phaseKw), title, owner, days: Math.round(days * 2) / 2, rate: estRateFor(role), note });
  };
  const has = v => v && !/不要|特になし|使わない|^なし|^未定/.test(v);

  if (isWeb) {
    const pages = pmSplitList(a.page_list).length || 6;
    add('要件定義', '要件定義・用件定義書の作成', 'マネージャー', 3);
    add('ワイヤー', 'サイトマップ・情報設計', 'ディレクター', 2);
    add('ワイヤー', `ワイヤーフレーム（${pages}ページ）`, 'ディレクター', Math.max(2, pages * 0.5));
    add('デザイン', 'デザインコンセプト・トップページ', 'デザイナー', 4);
    if (pages > 1) add('デザイン', `下層ページデザイン（${pages - 1}ページ）`, 'デザイナー', Math.max(1, (pages - 1) * 1));
    add('実装', '開発環境の準備・共通部のコーディング', 'エンジニア', 3);
    add('実装', `各ページのコーディング（${pages}ページ）`, 'エンジニア', Math.max(2, pages * 0.8));
    if (has(a.forms))        add('実装', 'フォームの実装', 'エンジニア', 2, a.forms);
    if (has(a.cms))          add('実装', 'CMS の構築・更新画面', 'エンジニア', 4, a.cms);
    if (has(a.ecommerce))    add('実装', 'EC / 決済の実装', 'エンジニア', 10, a.ecommerce);
    if (has(a.member))       add('実装', '会員機能の実装', 'エンジニア', 8, a.member);
    if (has(a.integrations)) add('実装', '外部サービス連携', 'エンジニア', 2, a.integrations);
    add('コンテンツ', 'コンテンツの流し込み', 'ディレクター', Math.max(1, pages * 0.3), '原稿・画像はご支給いただく想定');
    add('テスト', 'ブラウザ / 端末テスト・修正', 'QA', Math.max(2, pages * 0.4));
    add('公開', '公開作業・DNS / SSL・計測設定', 'エンジニア', 1);
  } else {
    const screens  = (typeof deriveScreenList === 'function' ? deriveScreenList(a) : []).length || 6;
    const must     = pmSplitList(a.must_features);
    const should   = pmSplitList(a.should_features);
    const admin    = pmSplitList(a.admin_features);
    // 「決済（Stripe / PayPay 等）」のような括弧の中の区切りでは分けない
    const apis     = (a.external_apis || '').split(/[、,，\n]+/).map(x => x.trim()).filter(x => x && !/^(なし|特になし|不要|未定)/.test(x));
    const entities = pmSplitList(a.core_entities).length || 3;
    add('要件定義', '要件定義・用件定義書の作成', 'マネージャー', 5);
    add('基本設計', 'システム構成・技術選定', 'テックリード', 3);
    add('基本設計', `画面設計・UI デザイン（${screens}画面）`, 'デザイナー', Math.max(3, screens * 1));
    add('詳細設計', `API・データベース設計（${entities}エンティティ）`, 'テックリード', 2 + entities * 0.5);
    add('MVP', '開発環境・CI・認証などの共通基盤', 'バックエンド', 5);
    if (must.length && must.length <= 8) must.forEach(f => add('MVP', `Must: ${f}`, 'バックエンド', 3));
    else add('MVP', must.length ? `Must 機能（${must.length}件）` : 'Must 機能', 'バックエンド', Math.max(6, must.length * 3));
    if (should.length) add('MVP', `Should 機能（${should.length}件）`, 'バックエンド', should.length * 2, should.join('、'));
    if (admin.length)  add('MVP', `管理機能（${admin.length}件）`, 'バックエンド', admin.length * 2, admin.join('、'));
    apis.forEach(x => add('MVP', `外部連携: ${x}`, 'バックエンド', 3));
    add('MVP', `画面の実装（${screens}画面）`, 'フロントエンド', Math.max(4, screens * 1.5));
    const devDays = items.filter(i => i.phaseId === phaseBy('MVP')).reduce((s, i) => s + i.days, 0);
    add('結合テスト', '結合テスト・不具合修正', 'QA', Math.max(5, devDays * 0.2));
    add('受入', '受入テストの支援', 'マネージャー', 2);
    add('リリース', '本番環境構築・監視設定・リリース', 'テックリード', 3);
  }

  const work = items.reduce((s, i) => s + i.days, 0);
  add('要件定義', '進行管理・ディレクション（全体の約 10%）', 'マネージャー', Math.max(2, work * 0.1), '定例・調整・品質管理');

  const budgetText = a.budget || '';
  return {
    estimate: items,
    changes:  [],
    estMeta:  { contingency: 10, tax: 10, budgetText, validDays: 30 },
  };
}

/** 見積もりのデータが無い案件（前の版で作った案件・読み込んだファイル）に足す */
function pmEnsureEstimate(state) {
  if (!state) return false;
  if (Array.isArray(state.estimate) && Array.isArray(state.changes) && state.estMeta) return false;
  const seed = estSeed(state);
  if (!Array.isArray(state.estimate)) state.estimate = seed.estimate;
  if (!Array.isArray(state.changes))  state.changes  = seed.changes;
  if (!state.estMeta)                 state.estMeta  = seed.estMeta;
  return true;
}

/** 見積もりだけを回答から作り直す */
function estRegenerate() {
  if (!confirm('見積もり明細を、用件定義の回答から作り直します。\n手で編集した明細は消えます（変更管理は残ります）。よろしいですか？')) return;
  const seed = estSeed(pmState);
  pmState.estimate = seed.estimate;
  pmState.estMeta.budgetText = seed.estMeta.budgetText;
  pmTouch();
  renderPM();
  showToast('✅ 見積もり明細を作り直しました');
}

/* ============================================================
   集計
   ============================================================ */
function estTotals(state = pmState) {
  const m        = state.estMeta || { contingency: 10, tax: 10 };
  const days     = state.estimate.reduce((s, r) => s + (Number(r.days) || 0), 0);
  const subtotal = state.estimate.reduce((s, r) => s + estAmount(r), 0);
  const reserve  = Math.round(subtotal * (Number(m.contingency) || 0) / 100);
  const net      = subtotal + reserve;
  const tax      = Math.round(net * (Number(m.tax) || 0) / 100);
  const approved = state.changes.filter(c => c.status === '承認');
  const pending  = state.changes.filter(c => c.status === '検討中');
  const chNet    = approved.reduce((s, c) => s + estAmount(c), 0);
  const chDays   = approved.reduce((s, c) => s + (Number(c.days) || 0), 0);
  const chImpact = approved.reduce((s, c) => s + (Number(c.impact) || 0), 0);
  const finalNet = net + chNet;
  return {
    days, subtotal, reserve, net, tax, total: net + tax,
    approved, pending, chNet, chDays, chImpact,
    pendingNet: pending.reduce((s, c) => s + estAmount(c), 0),
    finalNet, finalTotal: finalNet + Math.round(finalNet * (Number(m.tax) || 0) / 100),
  };
}

/** 予算との比較: { label, cls, text } */
function estBudgetStatus(t = estTotals()) {
  const b = estParseBudget((pmState.estMeta || {}).budgetText);
  if (!b) return { label: '予算未定', cls: 'idle', text: '予算が決まっていません。この見積もりをもとに上限を決めてもらいましょう。' };
  const v = t.finalNet;
  const range = b.max ? `${estMan(b.min)}〜${estMan(b.max)}` : `${estMan(b.min)}〜`;
  if (b.max && v > b.max) return { label: '予算超過', cls: 'bad', text: `税抜 ${estMan(v)} は、予算（${range}）の上限を ${estMan(v - b.max)} 超えています。範囲を絞るか、段階的に作る案を出しましょう。` };
  if (b.max && v > b.max * 0.9) return { label: '上限に近い', cls: 'warn', text: `税抜 ${estMan(v)} は、予算（${range}）の上限の 90% を超えています。追加・変更の余裕がほとんどありません。` };
  if (v < b.min) return { label: '予算より少ない', cls: 'ok', text: `税抜 ${estMan(v)} は、予算（${range}）の下限より少なめです。抜けている作業がないか確かめましょう。` };
  return { label: '予算内', cls: 'ok', text: `税抜 ${estMan(v)} は、予算（${range}）の範囲内です。` };
}

/* ============================================================
   画面
   ============================================================ */
function renderPMEstimate() {
  const s = pmState;
  const t = estTotals();
  const b = estBudgetStatus(t);
  const m = s.estMeta;

  const kpi = (label, value, sub, cls = '') =>
    `<div class="pm-kpi ${cls}"><span class="pm-kpi__label">${label}</span><strong class="pm-kpi__value">${value}</strong><span class="pm-kpi__sub">${sub}</span></div>`;
  const kpis = `<div class="pm-kpis">
    ${kpi('見積もり（税抜）', estMan(t.net), `小計 ${estMan(t.subtotal)} + 予備費 ${estMan(t.reserve)}`)}
    ${kpi('見積もり（税込）', estMan(t.total), `消費税 ${m.tax}%`)}
    ${kpi('工数の合計', `${Math.round(t.days * 10) / 10}人日`, `約 ${Math.round(t.days / 20 * 10) / 10} 人月`)}
    ${kpi('予算との比較', b.label, pmEsc(m.budgetText || '予算の回答なし'), b.cls)}
    ${kpi('承認済みの変更', (t.chNet ? '+' : '') + estMan(t.chNet), `${t.approved.length}件 / 日程 +${t.chImpact}日`, t.chNet ? 'warn' : '')}
    ${kpi('変更後の合計（税込）', estMan(t.finalTotal), t.pending.length ? `検討中 ${t.pending.length}件（+${estMan(t.pendingNet)}）` : '検討中の変更なし')}
  </div>`;

  // 工程ごとの内訳
  const byPhase = new Map();
  s.estimate.forEach(r => {
    const k = r.phaseId || '';
    const v = byPhase.get(k) || { days: 0, amount: 0 };
    v.days += Number(r.days) || 0; v.amount += estAmount(r);
    byPhase.set(k, v);
  });
  const order = [...s.phases.map(p => p.id), ''].filter(id => byPhase.has(id));
  const phaseRows = order.map(id => {
    const v   = byPhase.get(id);
    const pct = t.subtotal ? Math.round(v.amount / t.subtotal * 100) : 0;
    return `<tr><td>${id ? pmEsc(pmPhaseName(id)) : '（工程なし）'}</td><td class="pm-num">${Math.round(v.days * 10) / 10}</td>
      <td class="pm-num">${estYen(v.amount)}</td>
      <td><div class="pm-mini-bar"><span style="width:${pct}%"></span></div><small>${pct}%</small></td></tr>`;
  }).join('');

  const metaInput = (key, label, unit, attrs = 'min="0" max="100" step="1"') =>
    `<label class="pm-est-meta"><span>${label}</span><input type="number" class="pm-input pm-input--num" ${attrs} value="${pmEsc(m[key])}" data-estmeta="${key}"><span>${unit}</span></label>`;

  return `
    ${kpis}
    <p class="pm-est-status pm-badge-${b.cls}"><i class="fa-solid fa-scale-balanced"></i> ${pmEsc(b.text)}</p>
    ${pmSection('見積もりの条件', 'fa-sliders',
      `<div class="pm-est-metas">
        ${metaInput('contingency', '予備費', '%')}
        ${metaInput('tax', '消費税', '%')}
        ${metaInput('validDays', '見積もりの有効期限', '日', 'min="1" max="365" step="1"')}
        <label class="pm-est-meta pm-est-meta--wide"><span>予算</span><input type="text" class="pm-input" value="${pmEsc(m.budgetText)}" data-estmeta="budgetText" placeholder="例: 100〜300万円"></label>
      </div>`,
      '予備費は、仕様の細かな揺れや手戻りに備える分です（目安 10〜20%）。予算は用件定義の回答から入れています。')}
    ${pmSection('工程ごとの内訳', 'fa-chart-pie',
      `<div class="pm-table-wrap"><table class="pm-table pm-table--read"><thead><tr><th>工程</th><th>人日</th><th>金額（税抜・予備費前）</th><th>割合</th></tr></thead><tbody>${phaseRows || '<tr><td colspan="4" class="pm-empty">まだありません</td></tr>'}</tbody></table></div>`)}
    ${pmSection('見積もり明細', 'fa-calculator',
      pmTable('estimate', [
        { key: 'phaseId', label: '工程', type: 'select', width: '13%', options: () => [{ value: '', label: '（工程なし）' }, ...s.phases.map(p => ({ value: p.id, label: p.name }))] },
        { key: 'title',   label: '作業', width: '26%' },
        { key: 'owner',   label: '担当', type: 'select', width: '15%', options: pmMemberOptions },
        { key: 'days',    label: '工数（人日）', type: 'number', max: 999, step: 0.5, width: '90px' },
        { key: 'rate',    label: '単価（円/人日）', type: 'number', max: 9999999, step: 5000, width: '110px' },
        { key: 'amount',  label: '金額', type: 'calc', calc: r => estYen(estAmount(r)) },
        { key: 'note',    label: 'メモ・前提', width: '14%' },
      ], { addLabel: '明細を追加' }) +
      `<table class="pm-est-sum">
        <tr><th>小計</th><td>${estYen(t.subtotal)}</td></tr>
        <tr><th>予備費（${m.contingency}%）</th><td>${estYen(t.reserve)}</td></tr>
        <tr><th>合計（税抜）</th><td>${estYen(t.net)}</td></tr>
        <tr><th>消費税（${m.tax}%）</th><td>${estYen(t.tax)}</td></tr>
        <tr class="pm-est-sum__total"><th>合計（税込）</th><td>${estYen(t.total)}</td></tr>
      </table>
      <button class="pm-link-btn" onclick="estRegenerate()"><i class="fa-solid fa-rotate"></i> 用件定義の回答から明細を作り直す</button>`,
      '用件定義の回答（ページ数・機能・連携など）から工数を出した概算です。単価は役割ごとの目安なので、自社の単価に直してください。')}
    ${pmSection('変更管理（追加・変更の見積もり）', 'fa-code-compare',
      pmTable('changes', [
        { key: 'date',   label: '起票日', type: 'date' },
        { key: 'title',  label: '変更の内容', width: '17%' },
        { key: 'detail', label: '理由・詳細', type: 'textarea', width: '17%' },
        { key: 'days',   label: '工数（人日）', type: 'number', max: 999, step: 0.5, width: '80px' },
        { key: 'rate',   label: '単価', type: 'number', max: 9999999, step: 5000, width: '100px' },
        { key: 'amount', label: '金額（税抜）', type: 'calc', calc: r => estYen(estAmount(r)) },
        { key: 'impact', label: '日程（+日）', type: 'number', max: 365, step: 1, width: '70px' },
        { key: 'status', label: '状態', type: 'select', options: EST_CHANGE_STATUS, badge: true, width: '96px' },
      ], {
        addLabel: '変更を登録',
        rowAction: row => `<button class="pm-icon-btn" title="お客さまへの相談文を作成" onclick="estShowChangeRequest('${row.id}')"><i class="fa-solid fa-envelope"></i></button>`,
      }),
      '追加や変更の依頼は、すぐに引き受けずにここで工数・金額・日程への影響を出してから相談します。✉ で相談文を作れます。「承認」にすると調整事項ログに「決定」として記録されます。')}
    ${pmSection('見積書', 'fa-file-invoice-dollar',
      `<div class="pm-btn-row">
         <button class="pm-btn" onclick="pmShowOutput(buildEstimateDoc(), '御見積書（概算）')"><i class="fa-solid fa-wand-magic-sparkles"></i> 見積書を作成</button>
         <button class="pm-btn ghost" onclick="pmShowOutput(buildEstimateDoc(true), '御見積書（変更反映後）')"><i class="fa-solid fa-code-compare"></i> 変更を反映した見積書を作成</button>
       </div>
       <div id="pm-output"></div>`,
      '明細・条件・前提をまとめた文面を作ります。コピーしてメールや見積書のひな形に貼れます。')}
  `;
}

/* ============================================================
   変更の承認 → 調整事項ログに残す（pm.js の pmOnFieldEvent から呼ぶ）
   ============================================================ */
function estOnChangeStatus(row) {
  if (row.status !== '承認' || row.coordId) return;
  const amt = estAmount(row);
  const tax = Math.round(amt * (Number(pmState.estMeta.tax) || 0) / 100);
  const pm  = pmState.members[0];
  const id  = pmUid();
  pmState.coord.push({
    id, date: pmToday(), type: '決定',
    title: `変更承認: ${row.title || '（無題）'}`,
    detail: `追加工数 ${row.days || 0}人日 / 追加金額 ${estYen(amt)}（税込 ${estYen(amt + tax)}）/ 日程への影響 +${row.impact || 0}日` + (row.detail ? `\n${row.detail}` : ''),
    owner: pm ? pmMemberLabel(pm) : '', due: pmToday(), status: '完了',
  });
  row.coordId = id;
  showToast('✅ 調整事項ログに「決定」として記録しました');
}

/* ============================================================
   文面
   ============================================================ */
function estPayerAndSender() {
  const client = pmState.members.find(m => m.side === '社外' && /発注|オーナー|意思決定/.test(m.role))
    || pmState.members.find(m => m.side === '社外');
  const to = client ? (client.org ? `${client.org} 御中` : (client.name ? `${client.name} 様` : 'ご担当者様')) : 'ご担当者様';
  const pm = pmState.members[0];
  return { to, from: pm ? (pm.name || pm.role) : 'プロジェクトマネージャー' };
}

function buildEstimateDoc(withChanges = false) {
  const s = pmState, m = s.estMeta, t = estTotals();
  const isWeb = s.mode === 'web';
  const { to } = estPayerAndSender();
  const today = pmToday();
  const L = [];
  const row = (...c) => `| ${c.join(' | ')} |`;

  L.push(`# 御見積書（概算）`);
  L.push('');
  L.push(`${to}`);
  L.push('');
  L.push(`- 件名: ${s.meta.name}`);
  L.push(`- 発行日: ${today.replace(/-/g, '/')}`);
  L.push(`- 有効期限: ${pmAddDays(today, Number(m.validDays) || 30).replace(/-/g, '/')}`);
  L.push('');
  const net = withChanges ? t.finalNet : t.net;
  const total = withChanges ? t.finalTotal : t.total;
  L.push(`## お見積金額　${estYen(total)}（税込）`);
  L.push(`（税抜 ${estYen(net)}　消費税 ${estYen(total - net)}）`);
  L.push('');
  L.push('## 内訳');
  L.push(row('工程', '作業', '工数（人日）', '単価', '金額'));
  L.push(row('---', '---', '---:', '---:', '---:'));
  s.estimate.forEach(r => L.push(row(r.phaseId ? pmPhaseName(r.phaseId) : '—', String(r.title || '').replace(/\|/g, '／'), r.days || 0, estYen(r.rate), estYen(estAmount(r)))));
  L.push(row('', '**小計**', `**${Math.round(t.days * 10) / 10}**`, '', `**${estYen(t.subtotal)}**`));
  L.push(row('', `予備費（${m.contingency}%）`, '', '', estYen(t.reserve)));
  if (withChanges && t.approved.length) {
    t.approved.forEach(c => L.push(row('変更', `${String(c.title || '').replace(/\|/g, '／')}（承認 ${pmFmtDate(c.date)}）`, c.days || 0, estYen(c.rate), estYen(estAmount(c)))));
  }
  L.push(row('', '**合計（税抜）**', '', '', `**${estYen(net)}**`));
  L.push(row('', `消費税（${m.tax}%）`, '', '', estYen(total - net)));
  L.push(row('', '**合計（税込）**', '', '', `**${estYen(total)}**`));
  L.push('');
  L.push('## 前提条件');
  L.push('- 本見積もりは用件定義時点の概算です。仕様の確定後に再見積もりします。');
  if (isWeb) L.push('- 原稿・画像・ロゴなどの素材はご支給いただく想定です。');
  L.push('- デザイン・仕様の修正は、各工程 2 回までを想定しています。');
  L.push('- 記載のない作業や、仕様の追加・変更は別途お見積もりとなります。');
  L.push('- サーバー・ドメイン・外部サービスの利用料は含みません。');
  const last = s.phases[s.phases.length - 1];
  if (s.phases.length && last) L.push(`- 想定期間: ${s.phases[0].start.replace(/-/g, '/')} 〜 ${last.end.replace(/-/g, '/')}${withChanges && t.chImpact ? `（承認済みの変更で +${t.chImpact}日）` : ''}`);
  return L.join('\n');
}

function estShowChangeRequest(id) {
  const c = pmState.changes.find(x => x.id === id);
  if (!c) return;
  const { to, from } = estPayerAndSender();
  const amt  = estAmount(c);
  const tax  = Math.round(amt * (Number(pmState.estMeta.tax) || 0) / 100);
  const t    = estTotals();
  const after = t.finalNet + (c.status === '承認' ? 0 : amt);
  const lastMs = pmState.milestones.filter(m => !m.done).slice(-1)[0];

  const text = `件名：【${pmState.meta.name}】仕様変更に伴うお見積もりのご相談（${c.title || '変更'}）

${to}

お世話になっております。${from}です。
「${pmState.meta.name}」について、ご依頼いただいた下記の変更のお見積もりをお送りします。
お手数ですが、進めてよいかご判断をお願いいたします。

■ 変更の内容
${c.title || '（変更の内容）'}
${c.detail ? c.detail + '\n' : ''}
■ 追加の費用
追加工数：${c.days || 0}人日
追加金額：${estYen(amt)}（税抜）／ ${estYen(amt + tax)}（税込）
変更後の合計：${estYen(after)}（税抜）

■ 日程への影響
${Number(c.impact) ? `全体の完了が ${c.impact}日 後ろにずれる見込みです。${lastMs ? `（現在の「${lastMs.title}」予定：${lastMs.date.replace(/-/g, '/')}）` : ''}` : '全体の日程には影響しない見込みです。'}

■ ご判断のお願い
次のいずれかでお返事をいただけますと幸いです。
1. この内容で進める
2. 今回は見送り、公開後に改めて検討する
3. 範囲を絞って再見積もりする

ご不明な点があれば、お気軽にお知らせください。
よろしくお願いいたします。`;

  pmShowOutput(text, `変更の相談文：${c.title || '（無題）'}`);
}

/** 計画書（Markdown）用 */
function buildEstimateMarkdown(tbl) {
  const s = pmState, t = estTotals(), m = s.estMeta;
  const md = [];
  md.push('## 9. 見積もり');
  md.push(`> 合計 ${estYen(t.total)}（税込）／ 税抜 ${estYen(t.net)}（予備費 ${m.contingency}% 込み）／ 工数 ${Math.round(t.days * 10) / 10}人日 ／ 予算: ${m.budgetText || '未定'}（${estBudgetStatus(t).label}）\n`);
  md.push(tbl(['工程', '作業', '担当', '工数（人日）', '単価', '金額', 'メモ'],
    s.estimate.map(r => [r.phaseId ? pmPhaseName(r.phaseId) : '—', r.title, r.owner, r.days, estYen(r.rate), estYen(estAmount(r)), r.note])));
  md.push('## 10. 変更管理');
  md.push(tbl(['起票日', '変更の内容', '理由・詳細', '追加工数', '追加金額（税抜）', '日程への影響', '状態'],
    s.changes.map(c => [c.date, c.title, c.detail, `${c.days || 0}人日`, estYen(estAmount(c)), `+${c.impact || 0}日`, c.status])));
  if (t.approved.length) md.push(`> 承認済みの変更を反映した合計: ${estYen(t.finalTotal)}（税込）\n`);
  return md.join('\n');
}
