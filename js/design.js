/**
 * design.js — RequiBot 設計書自動生成エンジン
 * 用件定義の回答を解析して、設計書ドキュメントを構築する
 *
 * Web用:  サイトマップ / 情報設計 / 画面一覧 / 機能仕様 / 技術スペック / WBS
 * App用:  システム構成 / 画面一覧 / 情報設計・画面遷移 / 機能仕様 / データモデル / API設計 / WBS
 */

/* ============================================================
   設計書モーダル制御
   ============================================================ */
function openDesignModal() {
  document.getElementById('design-modal').classList.add('open');
  switchDesignTab('preview');
}

function closeDesignModal() {
  document.getElementById('design-modal').classList.remove('open');
}

function onDesignOverlayClick(e) {
  if (e.target === document.getElementById('design-modal')) closeDesignModal();
}

function switchDesignTab(tab) {
  ['preview', 'md'].forEach(t => {
    document.getElementById('dtab-' + t).classList.toggle('active', t === tab);
    document.getElementById('dpanel-' + t).classList.toggle('hidden', t !== tab);
  });
  if (tab === 'preview') renderDesignPreview();
  if (tab === 'md')      document.getElementById('design-md-content').textContent = buildDesignMarkdown();
}

/* ============================================================
   設計書プレビュー描画
   ============================================================ */
function renderDesignPreview() {
  const container = document.getElementById('design-preview-pages');
  container.innerHTML = '';

  const pages = buildDesignPageDOMs();
  const displayW = Math.min(560, container.offsetWidth - 32 || 500);
  const scale    = displayW / 794;

  pages.forEach((pageEl, i) => {
    pageEl.style.transform       = `scale(${scale})`;
    pageEl.style.transformOrigin = 'top left';

    const wrap = document.createElement('div');
    wrap.className  = 'pdf-page-preview';
    wrap.title      = `ページ ${i + 1}`;
    wrap.style.width    = displayW + 'px';
    wrap.style.height   = Math.round(1123 * scale) + 'px';
    wrap.style.overflow = 'hidden';
    wrap.appendChild(pageEl);
    container.appendChild(wrap);
  });
}

/* ============================================================
   設計書 PDF ダウンロード
   ============================================================ */
async function downloadDesignPDF() {
  const btn = document.getElementById('btn-download-design-pdf');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 生成中...';

  try {
    const { jsPDF } = window.jspdf;
    const pdf   = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pages = buildDesignPageDOMs();
    const root  = document.getElementById('pdf-render-root');
    root.innerHTML = '';

    for (let i = 0; i < pages.length; i++) {
      const pageEl = pages[i];
      root.appendChild(pageEl);
      const canvas = await html2canvas(pageEl, {
        scale: 2, useCORS: true, allowTaint: true,
        logging: false, backgroundColor: '#ffffff',
      });
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const imgW    = 210;
      const imgH    = (canvas.height / canvas.width) * imgW;
      if (i > 0) pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, 0, imgW, imgH);
      root.removeChild(pageEl);
    }

    const modeStr = currentMode === 'web' ? 'Webサイト' : 'アプリシステム';
    const today   = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    pdf.save(`設計書_${projectFileName()}_${today}.pdf`);
    showToast('✅ 設計書PDFをダウンロードしました');
  } catch (err) {
    console.error(err);
    showToast('❌ PDF生成に失敗しました');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-download"></i> 設計書PDFをダウンロード';
  }
}

function copyDesignMarkdown() {
  const text = document.getElementById('design-md-content').textContent;
  navigator.clipboard.writeText(text).then(() => {
    showToast('✅ 設計書Markdownをコピーしました');
  }).catch(() => showToast('❌ コピーに失敗しました'));
}

/* ============================================================
   設計書ページ DOM 構築（メインエンジン）
   ============================================================ */
function buildDesignPageDOMs() {
  const accent = '#085b73';
  const light  = '#deeff3';
  const today  = new Date().toLocaleDateString('ja-JP');
  const title  = currentMode === 'web' ? 'Webサイト 設計書' : 'アプリ / システム 設計書';

  const sections = currentMode === 'web'
    ? buildWebDesignSections()
    : buildAppDesignSections();

  const pages = [];

  // ── 表紙 ──────────────────────────────────────────────────
  const cover = makeDesignPage();
  cover.innerHTML = buildDesignCoverHTML(title, today, accent, sections);
  pages.push(cover);

  // ── セクションページ ──────────────────────────────────────
  sections.forEach((sec, si) => {
    const page = makeDesignPage();
    page.innerHTML = buildDesignSectionHTML(sec, si, sections.length + 1, accent, light);
    pages.push(page);
  });

  return pages;
}

/* ============================================================
   ページ DOM ファクトリ
   ============================================================ */
function makeDesignPage() {
  const el = document.createElement('div');
  el.className = 'pp-page';
  el.style.cssText = `
    width:794px; min-height:1123px; background:#fff;
    font-family:'Zen Kaku Gothic New','Space Grotesk',sans-serif;
    font-size:11px; color:#1e2235;
    position:relative; overflow:hidden; box-sizing:border-box;
  `;
  return el;
}

/* ============================================================
   表紙 HTML
   ============================================================ */
function buildDesignCoverHTML(title, today, accent, sections) {
  const modeLabel = currentMode === 'web' ? 'Webサイト' : 'アプリ / システム';
  const tocItems  = sections.map((s, i) =>
    `<li><span style="color:${accent};font-weight:700;">${i + 1}.</span> ${s.title}</li>`
  ).join('');

  return `
    <div style="display:flex;flex-direction:column;min-height:1123px;">
      <div style="background:${accent};padding:40px 44px 36px;color:#fff;">
        <div style="font-size:13px;font-weight:800;letter-spacing:-.02em;opacity:.7;margin-bottom:6px;">RequiBot</div>
        <h1 style="font-size:30px;font-weight:900;line-height:1.2;margin:0 0 10px;">${title}</h1>
        <div style="display:inline-block;background:rgba(255,255,255,.18);border-radius:99px;padding:4px 14px;font-size:10px;font-weight:600;">${modeLabel} — 設計書</div>
      </div>
      <div style="padding:32px 44px 0;flex:1;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:28px;">
          ${metaRow('作成日', today)}
          ${metaRow('ドキュメント種別', '設計書')}
          ${metaRow('対象システム種別', modeLabel)}
          ${metaRow('ページ数', sections.length + 1 + ' ページ')}
        </div>
        <div style="background:${accent}0d;border-radius:10px;padding:18px 22px;">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:${accent};margin-bottom:12px;">目次</div>
          <ol style="padding-left:0;list-style:none;display:grid;gap:7px;">
            ${tocItems}
          </ol>
        </div>
        <div style="margin-top:22px;padding:14px 18px;background:#f8f9fc;border-radius:8px;border-left:3px solid ${accent};">
          <div style="font-size:9.5px;font-weight:700;color:${accent};margin-bottom:6px;">📌 このドキュメントについて</div>
          <div style="font-size:9.5px;color:#4b5563;line-height:1.7;">
            本設計書は RequiBot での用件定義チャット回答をもとに自動生成されました。<br>
            実際の開発に使用する際は、内容を精査・加筆した上でご利用ください。
          </div>
        </div>
      </div>
      <div style="padding:10px 44px;border-top:2px solid ${accent}18;display:flex;justify-content:space-between;font-size:9px;color:#9ca3b8;margin-top:auto;">
        <span>RequiBot — 設計書自動生成</span>
        <span>1 / ${sections.length + 1}</span>
      </div>
    </div>`;
}

function metaRow(label, value) {
  return `
    <div style="background:#f8f9fc;border-radius:8px;padding:10px 14px;">
      <div style="font-size:9px;color:#9ca3b8;font-weight:500;margin-bottom:3px;">${label}</div>
      <div style="font-size:11px;font-weight:600;color:#1e2235;">${_esc(value)}</div>
    </div>`;
}

/* ============================================================
   セクションページ HTML
   ============================================================ */
function buildDesignSectionHTML(sec, si, total, accent, light) {
  const contentHTML = sec.content.map(block => renderDesignBlock(block, accent, light)).join('');
  return `
    <div style="display:flex;flex-direction:column;min-height:1123px;">
      <div style="background:${accent};padding:14px 44px;display:flex;align-items:center;gap:12px;color:#fff;">
        <span style="width:26px;height:26px;border-radius:50%;background:rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0;">${si + 1}</span>
        <span style="font-size:15px;font-weight:700;">${_esc(sec.title)}</span>
      </div>
      <div style="padding:20px 44px;flex:1;display:flex;flex-direction:column;gap:16px;">
        ${contentHTML}
      </div>
      <div style="padding:10px 44px;border-top:2px solid ${accent}18;display:flex;justify-content:space-between;font-size:9px;color:#9ca3b8;margin-top:auto;">
        <span>${sec.title}</span>
        <span>${si + 2} / ${total}</span>
      </div>
    </div>`;
}

/* ============================================================
   ブロックレンダラー
   type: 'table' | 'list' | 'kv' | 'note' | 'matrix' | 'heading'
   ============================================================ */
function renderDesignBlock(block, accent, light) {
  switch (block.type) {

    case 'heading':
      return `<div style="font-size:12px;font-weight:800;color:${accent};margin-top:4px;padding-bottom:5px;border-bottom:2px solid ${accent}30;">${_esc(block.text)}</div>`;

    case 'note':
      return `<div style="background:${light};border-left:3px solid ${accent};padding:10px 14px;border-radius:0 6px 6px 0;font-size:10px;color:#374151;line-height:1.7;">${_esc(block.text)}</div>`;

    case 'list':
      return `
        <div>
          ${block.title ? `<div style="font-size:10px;font-weight:700;color:#4b5563;margin-bottom:6px;">${_esc(block.title)}</div>` : ''}
          <ul style="padding-left:0;list-style:none;display:grid;gap:4px;">
            ${block.items.map(item => `
              <li style="display:flex;gap:6px;align-items:flex-start;font-size:10px;color:#374151;line-height:1.6;">
                <span style="color:${accent};font-weight:700;flex-shrink:0;">•</span>
                <span>${_esc(item)}</span>
              </li>`).join('')}
          </ul>
        </div>`;

    case 'kv':
      return `
        <div>
          ${block.title ? `<div style="font-size:10px;font-weight:700;color:#4b5563;margin-bottom:8px;">${_esc(block.title)}</div>` : ''}
          <div style="display:grid;gap:4px;">
            ${block.items.map(([k, v]) => `
              <div style="display:grid;grid-template-columns:160px 1fr;gap:8px;font-size:10px;">
                <div style="font-weight:600;color:${accent};background:${light};padding:5px 8px;border-radius:4px;">${_esc(k)}</div>
                <div style="color:#374151;padding:5px 8px;background:#f8f9fc;border-radius:4px;">${_esc(v)}</div>
              </div>`).join('')}
          </div>
        </div>`;

    case 'table':
      return `
        <div style="overflow:hidden;border-radius:8px;border:1px solid #e4e7f0;">
          ${block.title ? `<div style="background:${accent};color:#fff;padding:7px 12px;font-size:10px;font-weight:700;">${_esc(block.title)}</div>` : ''}
          <table style="width:100%;border-collapse:collapse;font-size:9.5px;">
            <thead>
              <tr style="background:${light};">
                ${block.headers.map(h => `<th style="padding:6px 10px;text-align:left;font-weight:700;color:${accent};border-bottom:1px solid #e4e7f0;">${_esc(h)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${block.rows.map((row, ri) => `
                <tr style="background:${ri % 2 === 1 ? '#f8f9fc' : '#fff'};">
                  ${row.map(cell => `<td style="padding:5px 10px;border-bottom:1px solid #e4e7f0;color:#374151;line-height:1.5;">${_esc(cell)}</td>`).join('')}
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;

    case 'matrix':
      // 優先度マトリクス（機能要件表）
      return `
        <div style="overflow:hidden;border-radius:8px;border:1px solid #e4e7f0;">
          ${block.title ? `<div style="background:${accent};color:#fff;padding:7px 12px;font-size:10px;font-weight:700;">${_esc(block.title)}</div>` : ''}
          <table style="width:100%;border-collapse:collapse;font-size:9.5px;">
            <thead>
              <tr style="background:${light};">
                ${block.headers.map(h => `<th style="padding:6px 10px;text-align:left;font-weight:700;color:${accent};border-bottom:1px solid #e4e7f0;">${_esc(h)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${block.rows.map((row, ri) => {
                const prio = row[2] || '';
                const bg   = prio === 'Must'   ? '#fef2f2'
                           : prio === 'Should' ? '#fffbeb'
                           : prio === 'Nice'   ? '#f0fdf4'
                           : (ri % 2 === 1 ? '#f8f9fc' : '#fff');
                const tc   = prio === 'Must'   ? '#dc2626'
                           : prio === 'Should' ? '#d97706'
                           : prio === 'Nice'   ? '#16a34a'
                           : '#374151';
                return `<tr style="background:${bg};">
                  ${row.map((cell, ci) => {
                    const style = ci === 2
                      ? `padding:5px 10px;font-weight:700;color:${tc};border-bottom:1px solid #e4e7f0;`
                      : `padding:5px 10px;border-bottom:1px solid #e4e7f0;color:#374151;line-height:1.5;`;
                    return `<td style="${style}">${_esc(cell)}</td>`;
                  }).join('')}
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`;

    case 'tree':
      // 階層図（サイトマップ・画面階層）
      return `
        <div style="border:1px solid #e4e7f0;border-radius:8px;overflow:hidden;">
          ${block.title ? `<div style="background:${accent};color:#fff;padding:7px 12px;font-size:10px;font-weight:700;">${_esc(block.title)}</div>` : ''}
          <div style="padding:10px 14px;display:grid;gap:3px;">
            ${block.nodes.map(n => `
              <div style="display:flex;align-items:center;gap:6px;padding-left:${n.depth * 22}px;font-size:10px;line-height:1.6;">
                ${n.depth > 0 ? `<span style="color:${accent}80;font-family:monospace;">└</span>` : ''}
                <span style="padding:3px 10px;border-radius:4px;${n.depth === 0
                  ? `background:${accent};color:#fff;font-weight:700;`
                  : n.depth === 1
                    ? `background:${light};color:${accent};font-weight:700;border:1px solid ${accent}30;`
                    : `background:#f8f9fc;color:#374151;border:1px solid #e4e7f0;`}">${_esc(n.label)}</span>
                ${n.note ? `<span style="font-size:9px;color:#9ca3b8;">${_esc(n.note)}</span>` : ''}
              </div>`).join('')}
          </div>
        </div>`;

    case 'flow':
      // 導線・画面遷移（A → B → C）
      return `
        <div>
          ${block.title ? `<div style="font-size:10px;font-weight:700;color:#4b5563;margin-bottom:8px;">${_esc(block.title)}</div>` : ''}
          <div style="display:grid;gap:8px;">
            ${block.flows.map((f, fi) => `
              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;background:#f8f9fc;border:1px solid #e4e7f0;border-radius:6px;padding:8px 10px;">
                <span style="font-size:9px;font-weight:700;color:${accent};margin-right:4px;">${_esc(f.name || ('導線' + (fi + 1)))}</span>
                ${f.steps.map((st, si) => `
                  ${si > 0 ? `<span style="color:${accent};font-weight:700;font-size:10px;">→</span>` : ''}
                  <span style="font-size:9.5px;padding:3px 9px;border-radius:99px;${si === f.steps.length - 1
                    ? `background:${accent};color:#fff;font-weight:700;`
                    : `background:#fff;color:#374151;border:1px solid ${accent}40;`}">${_esc(st)}</span>`).join('')}
              </div>`).join('')}
          </div>
        </div>`;

    default:
      return '';
  }
}

/* ============================================================
   Web サイト用 設計セクション生成
   ============================================================ */
function buildWebDesignSections() {
  const a = answers;
  const sections = [];

  // ── 1. プロジェクト概要 ──────────────────────────────────
  sections.push({
    title: 'プロジェクト概要',
    content: [
      { type: 'kv', title: 'プロジェクト基本情報', items: [
        ['サイト種別',   a.site_type       || '（未入力）'],
        ['目的',         a.primary_goal    || '（未入力）'],
        ['副次目的',     a.secondary_goals || '（未入力）'],
        ['成功指標',     a.kgi             || '（未入力）'],
        ['背景・経緯',   a.background      || '（未入力）'],
        ['意思決定者',   a.stakeholders    || '（未入力）'],
      ]},
      { type: 'note', text: '※ この概要は用件定義チャットの回答をもとに自動生成されています。' },
    ]
  });

  // ── 2. ターゲット定義 ────────────────────────────────────
  sections.push({
    title: 'ターゲット定義',
    content: [
      { type: 'kv', title: 'ユーザー像', items: [
        ['メインターゲット', a.primary_audience  || '（未入力）'],
        ['サブターゲット',   a.secondary_audience|| '（未入力）'],
        ['主要デバイス',     a.user_device        || '（未入力）'],
        ['ITリテラシー',     a.user_literacy      || '（未入力）'],
      ]},
      { type: 'heading', text: 'ペルソナ要約' },
      { type: 'note', text: a.primary_audience || 'メインターゲット未入力' },
    ]
  });

  // ── 3. サイトマップ / ページ構成 ─────────────────────────
  const rawPages   = a.page_list    || '';
  const pageNames  = rawPages.split(/[,、\n]+/).map(p => p.trim()).filter(Boolean);
  const priorityP  = a.priority_pages || '（未入力）';

  sections.push({
    title: 'サイトマップ / ページ構成',
    content: [
      { type: 'table', title: 'ページ一覧', headers: ['No', 'ページ名', '優先度', '備考'],
        rows: pageNames.length > 0
          ? pageNames.map((p, i) => [
              String(i + 1),
              p,
              priorityP.includes(p) ? '🔴 高' : '⚪ 標準',
              '',
            ])
          : [['—', '（ページ未入力）', '—', '—']]
      },
      { type: 'kv', title: 'CTAとユーザーフロー', items: [
        ['メインCTA',    a.cta             || '（未入力）'],
        ['更新頻度',     a.update_frequency|| '（未入力）'],
        ['多言語対応',   a.multilang        || 'なし'],
      ]},
    ]
  });

  // ── 3.5 情報設計 ─────────────────────────────────────────
  sections.push(...buildWebIASection(a, pageNames));

  // ── 4. 機能仕様 ──────────────────────────────────────────
  const formFeats = (a.forms || '').split(/[,、\n]+/).map(f => f.trim()).filter(Boolean);
  sections.push({
    title: '機能仕様',
    content: [
      { type: 'matrix', title: '機能要件一覧', headers: ['機能名', '概要', '優先度'],
        rows: [
          ...formFeats.map(f  => [f,  '入力・送信機能', 'Must']),
          ...(a.ecommerce && a.ecommerce !== '決済機能は不要' ? [[a.ecommerce, 'EC / 決済機能', 'Must']] : []),
          ...(a.member && a.member !== '不要（非ログイン型）' ? [[a.member, '会員・ログイン機能', 'Should']] : []),
          ...(a.integrations ? a.integrations.split(/[,、\n]+/).filter(Boolean).map(v => [v.trim(), '外部ツール連携', 'Should']) : []),
          ...(a.seo_priority && !a.seo_priority.includes('重視しない') ? [['SEO最適化', 'メタタグ・構造化データ等', 'Must']] : []),
          ...(a.analytics ? a.analytics.split(/[,、\n]+/).filter(Boolean).map(v => [v.trim(), '計測・分析', 'Should']) : []),
        ].length > 0
          ? [
              ...formFeats.map(f => [f, '入力・送信機能', 'Must']),
              ...(a.ecommerce && a.ecommerce !== '決済機能は不要' ? [[a.ecommerce, 'EC / 決済機能', 'Must']] : []),
              ...(a.member && a.member !== '不要（非ログイン型）' ? [[a.member, '会員・ログイン機能', 'Should']] : []),
              ...(a.integrations ? a.integrations.split(/[,、\n]+/).filter(Boolean).map(v => [v.trim(), '外部ツール連携', 'Should']) : []),
              ['SEO基本設定', 'タイトル・メタ・OGP・sitemap.xml', 'Must'],
              ...(a.analytics ? a.analytics.split(/[,、\n]+/).filter(Boolean).map(v => [v.trim(), '計測・分析', 'Should']) : []),
              ['レスポンシブ対応', '全主要デバイスで表示最適化', 'Must'],
            ]
          : [['—', '（未入力）', '—']],
      },
    ]
  });

  // ── 5. デザイン仕様 ──────────────────────────────────────
  sections.push({
    title: 'デザイン仕様',
    content: [
      { type: 'kv', title: 'デザイン方針', items: [
        ['トーン・テイスト',   a.design_tone      || '（未入力）'],
        ['参考サイト',         a.design_refs       || '（未入力）'],
        ['ブランドアセット',   a.brand_assets      || '（未入力）'],
        ['アニメーション',     a.animation        || '（未入力）'],
        ['アクセシビリティ',   a.accessibility     || '特に要件なし'],
      ]},
      { type: 'heading', text: 'デザインチェックリスト' },
      { type: 'list', items: [
        'カラーパレット定義（プライマリ・セカンダリ・テキスト・背景）',
        'タイポグラフィスケール（見出し H1〜H4 / 本文 / キャプション）',
        'コンポーネントライブラリ（ボタン・カード・フォーム・ナビ）',
        'レスポンシブブレークポイント（SP 375px / Tab 768px / PC 1280px）',
        'ダークモード対応要否の確認',
        `アクセシビリティ: ${a.accessibility || '確認中'}`,
      ]},
    ]
  });

  // ── 6. 技術スペック ──────────────────────────────────────
  sections.push({
    title: '技術スペック',
    content: [
      { type: 'kv', title: 'インフラ・技術構成', items: [
        ['CMS / フレームワーク', a.cms       || '（未入力）'],
        ['ホスティング',         a.hosting   || '（未入力）'],
        ['ドメイン・SSL',        'HTTPS 必須 / SSL証明書取得'],
        ['アクセス解析',         a.analytics || '未設定'],
        ['外部連携',             a.integrations || 'なし'],
        ['セキュリティ',         a.security_web || 'HTTPS / プライバシーポリシー'],
      ]},
      { type: 'table', title: '非機能要件', headers: ['項目', '要件', '備考'],
        rows: [
          ['表示速度',     'LCP 2.5秒以内（Core Web Vitals）', 'Google PageSpeed 90↑ 目標'],
          ['スマホ対応',   a.user_device || 'レスポンシブ必須', ''],
          ['SEO',          a.seo_priority || '基本設定', ''],
          ['集客',         a.traffic_channels || '未定', ''],
          ['保守',         a.maintenance || '未定', ''],
          ['多言語',       a.multilang || '日本語のみ', ''],
        ]
      },
    ]
  });

  // ── 7. WBS / スケジュール ─────────────────────────────────
  sections.push({
    title: 'WBS / 開発スケジュール',
    content: [
      { type: 'kv', title: 'プロジェクト条件', items: [
        ['公開希望日',   a.deadline        || '未定'],
        ['予算',         a.budget          || '未定'],
        ['体制',         a.team_structure  || '未定'],
        ['フェーズ2',    a.post_launch     || 'なし'],
      ]},
      { type: 'table', title: '標準WBS（参考）', headers: ['フェーズ', 'タスク', '担当', '目安期間'],
        rows: [
          ['Phase 1: 要件整理',    '用件定義・情報整理・ワイヤーフレーム承認', 'PM + クライアント', '1〜2週'],
          ['Phase 2: デザイン',    'デザイン制作・修正・最終承認',             'デザイナー',        '2〜3週'],
          ['Phase 3: コーディング','HTML/CSS実装・CMS組み込み・JS実装',        'エンジニア',        '2〜4週'],
          ['Phase 4: コンテンツ',  'テキスト・画像の入稿・最終調整',           'ディレクター + クライアント','1〜2週'],
          ['Phase 5: テスト',      '動作確認・クロスブラウザテスト・SEO確認',  'QA + エンジニア',  '1週'],
          ['Phase 6: 公開',        '本番デプロイ・DNS切り替え・Analytics設定', 'エンジニア',        '1〜2日'],
        ]
      },
    ]
  });

  return sections;
}

/* ============================================================
   アプリ / システム用 設計セクション生成
   ============================================================ */
function buildAppDesignSections() {
  const a = answers;
  const sections = [];

  // ── 1. プロジェクト概要 ──────────────────────────────────
  sections.push({
    title: 'プロジェクト概要',
    content: [
      { type: 'kv', title: 'プロジェクト基本情報', items: [
        ['システム種別',   a.app_type     || '（未入力）'],
        ['解決する課題',   a.primary_goal || '（未入力）'],
        ['成功指標',       a.kgi          || '（未入力）'],
        ['スコープ',       a.scope        || '（未入力）'],
        ['背景・経緯',     a.background   || '（未入力）'],
        ['現状運用',       a.current_ops  || '（未入力）'],
        ['意思決定者',     a.stakeholders || '（未入力）'],
      ]},
      { type: 'note', text: '※ 本設計書は用件定義チャットの回答を解析して自動生成されました。実際の開発に使用する際は内容を精査・加筆してください。' },
    ]
  });

  // ── 2. ユーザー・権限設計 ───────────────────────────────
  const roles = (a.user_roles || '').split(/[,、\n]+/).map(r => r.trim()).filter(Boolean);
  sections.push({
    title: 'ユーザー・権限設計',
    content: [
      { type: 'table', title: 'ユーザーロール定義', headers: ['ロール名', '概要', '主な権限', '認証方式'],
        rows: roles.length > 0
          ? roles.map((r, i) => [r, '—', i === 0 ? '全操作' : i === roles.length - 1 ? '閲覧のみ' : '一部操作', a.auth_method || 'メール+PW'])
          : [['一般ユーザー', 'エンドユーザー', '全操作', a.auth_method || '—'],
             ['管理者',       'システム管理',   '全操作＋管理', a.auth_method || '—']]
      },
      { type: 'kv', title: '認証・権限の設計方針', items: [
        ['認証方式',       a.auth_method    || '（未入力）'],
        ['権限管理',       a.permission     || '（未入力）'],
        ['想定規模',       a.user_scale     || '（未入力）'],
        ['オンボーディング', a.onboarding   || '（未入力）'],
      ]},
    ]
  });

  // ── 3. 機能仕様 ──────────────────────────────────────────
  const mustFeats   = (a.must_features   || '').split(/[,、\n]+/).filter(Boolean).map(f => [f.trim(), 'Must']);
  const shouldFeats = (a.should_features || '').split(/[,、\n]+/).filter(Boolean).map(f => [f.trim(), 'Should']);
  const niceFeats   = (a.nice_features   || '').split(/[,、\n]+/).filter(Boolean).map(f => [f.trim(), 'Nice']);
  const adminFeats  = (a.admin_features  || '').split(/[,、\n]+/).filter(Boolean).map(f => [f.trim(), 'Must']);
  const allFeats    = [...mustFeats, ...shouldFeats, ...niceFeats];

  sections.push({
    title: '機能仕様',
    content: [
      { type: 'matrix', title: '機能要件一覧（MoSCoW優先度）',
        headers: ['機能名', '概要', '優先度'],
        rows: allFeats.length > 0
          ? allFeats.map(([f, p]) => [f, '—', p])
          : [['（機能未入力）', '—', '—']]
      },
      ...(adminFeats.length > 0 ? [{
        type: 'table', title: '管理機能一覧',
        headers: ['機能名', '概要', '優先度'],
        rows: adminFeats.map(([f]) => [f, '管理・運用機能', 'Must']),
      }] : []),
    ]
  });

  // ── 4. 画面一覧 ──────────────────────────────────────────
  sections.push({
    title: '画面一覧',
    content: [
      { type: 'kv', title: 'UI / UX 方針', items: [
        ['プラットフォーム', a.platform_ux    || '（未入力）'],
        ['デザインシステム', a.design_system  || '（未入力）'],
        ['UX優先ポイント',   a.ux_priority    || '（未入力）'],
      ]},
      { type: 'table', title: '主要画面一覧（参考）', headers: ['No', '画面名', '説明', '主なコンポーネント'],
        rows: deriveScreenList(a),
      },
    ]
  });

  // ── 4.5 情報設計・画面遷移 ───────────────────────────────
  sections.push(...buildAppIASection(a));

  // ── 5. データモデル ──────────────────────────────────────
  const entities = (a.core_entities || '').split(/[,、\n]+/).map(e => e.trim()).filter(Boolean);
  sections.push({
    title: 'データモデル',
    content: [
      { type: 'table', title: 'エンティティ一覧', headers: ['エンティティ名', '主な属性（例）', '関連エンティティ', '備考'],
        rows: entities.length > 0
          ? entities.map(e => [e, '—', '—', ''])
          : [['（エンティティ未入力）', '—', '—', '']]
      },
      { type: 'kv', title: 'データ設計方針', items: [
        ['リレーション',     a.data_relations  || '（未入力）'],
        ['データ量',         a.data_volume     || '（未入力）'],
        ['データ移行',       a.data_migration  || '（未入力）'],
        ['保存ポリシー',     a.data_retention  || '（未入力）'],
      ]},
    ]
  });

  // ── 6. API設計 ───────────────────────────────────────────
  sections.push({
    title: 'API 設計方針',
    content: [
      { type: 'kv', title: 'API基本方針', items: [
        ['外部API連携',     a.external_apis     || 'なし'],
        ['自社API公開',     a.api_policy        || '（未入力）'],
        ['既存システム連携', a.existing_systems  || 'なし'],
      ]},
      { type: 'table', title: '主要APIエンドポイント（参考）', headers: ['メソッド', 'エンドポイント', '概要', '認証'],
        rows: deriveApiEndpoints(a, entities),
      },
      { type: 'note', text: '上記エンドポイントは用件定義の回答から推定したものです。実際の設計時には詳細を確定してください。' },
    ]
  });

  // ── 7. 非機能要件 ────────────────────────────────────────
  sections.push({
    title: '非機能要件',
    content: [
      { type: 'table', title: '非機能要件一覧', headers: ['項目', '要件', '備考'],
        rows: [
          ['可用性',         a.availability     || '未定', 'SLA目標値を設定すること'],
          ['パフォーマンス', a.performance      || '未定', 'APMツールによる計測推奨'],
          ['スケーラビリティ', a.scalability    || '未定', 'クラウド構成に依存'],
          ['DR / バックアップ', a.disaster_recovery || '未定', 'RTO・RPO要定義'],
          ['監視・ログ',     a.monitoring       || '未定', 'アラート体制の整備'],
          ['セキュリティ',   a.security_measures || '標準対応', 'OWASP Top10 準拠推奨'],
          ['法規制',         a.compliance       || '個人情報保護法', ''],
          ['個人情報範囲',   a.data_classification || '未定', ''],
        ]
      },
    ]
  });

  // ── 8. 技術スタック ──────────────────────────────────────
  sections.push({
    title: '技術スタック',
    content: [
      { type: 'table', title: '採用技術一覧', headers: ['レイヤー', '技術 / サービス', '選定理由'],
        rows: [
          ['フロントエンド',   a.frontend_tech || '（未定）', ''],
          ['バックエンド',     a.backend_tech  || '（未定）', ''],
          ['データベース',     a.database      || '（未定）', ''],
          ['インフラ',         a.infra         || '（未定）', ''],
          ['外部API',          a.external_apis || 'なし',     ''],
          ['認証',             a.auth_method   || '（未定）', ''],
        ]
      },
    ]
  });

  // ── 9. WBS / スケジュール ─────────────────────────────────
  sections.push({
    title: 'WBS / 開発スケジュール',
    content: [
      { type: 'kv', title: 'スケジュール・体制', items: [
        ['MVPリリース目標',       a.mvp_deadline      || '未定'],
        ['フルリリース目標',      a.full_deadline     || '未定'],
        ['予算',                  a.budget            || '未定'],
        ['開発体制',              a.dev_team          || '未定'],
        ['保守・運用',            a.maintenance_ops   || '未定'],
      ]},
      { type: 'table', title: '標準WBS（参考）', headers: ['フェーズ', 'タスク', '担当', '目安期間'],
        rows: [
          ['Phase 1: 要件定義',   '要件の詳細化・仕様書確定',                      'PM + PdM',          '2〜3週'],
          ['Phase 2: 設計',       'アーキテクチャ・DB・API・画面設計',             'TechLead + Design',  '2〜3週'],
          ['Phase 3: 環境構築',   'インフラ・CI/CD・開発環境整備',                 'インフラ',          '1〜2週'],
          ['Phase 4: 開発 MVP',   'コア機能実装・ユニットテスト',                  'エンジニア全員',    '4〜8週'],
          ['Phase 5: テスト',     '結合テスト・E2Eテスト・セキュリティテスト',     'QA + エンジニア',   '2〜3週'],
          ['Phase 6: MVP公開',    'ステージング→本番デプロイ・監視設定',           'インフラ',          '1週'],
          ['Phase 7: フル開発',   'Phase 2以降機能の追加開発',                     'エンジニア全員',    '継続的'],
        ]
      },
    ]
  });

  return sections;
}

/* ============================================================
   画面リスト推定（App用）
   ============================================================ */
function deriveScreenList(a) {
  const given = iaSplitList(iaGiven(a.screen_list));
  if (given.length > 0) {
    return given.map((name, i) => [String(i + 1), name, iaScreenPurpose(name), iaScreenParts(name)]);
  }
  const screens = [
    ['1', 'ログイン画面',         'ユーザー認証', 'フォーム・ソーシャルログインボタン'],
    ['2', '新規登録画面',         '会員登録',     'フォーム・バリデーション'],
    ['3', 'ダッシュボード',       '統計・概要表示', 'カード・グラフ・通知'],
    ['4', '一覧画面',             'データ一覧表示', 'テーブル・検索・フィルター'],
    ['5', '詳細 / 編集画面',      '詳細確認・編集', 'フォーム・モーダル'],
    ['6', 'プロフィール / 設定',  'ユーザー設定',   'フォーム・画像アップロード'],
  ];
  if (a.admin_features) {
    screens.push(['7', '管理画面',   'システム管理', 'ユーザー管理・ログ・設定']);
  }
  if (a.external_apis && a.external_apis.includes('決済')) {
    screens.push(['8', '決済画面', '支払い処理', '決済フォーム・確認画面']);
  }
  return screens;
}

/* ============================================================
   APIエンドポイント推定（App用）
   ============================================================ */
function deriveApiEndpoints(a, entities) {
  const auth = a.auth_method ? '要認証' : '不要';
  const rows = [
    ['POST',   '/api/auth/login',    'ログイン',       '不要'],
    ['POST',   '/api/auth/register', '新規ユーザー登録', '不要'],
    ['DELETE', '/api/auth/logout',   'ログアウト',      auth],
    ['GET',    '/api/users/me',      '自分の情報取得',  auth],
    ['PATCH',  '/api/users/me',      'プロフィール更新', auth],
  ];
  entities.slice(0, 3).forEach(entity => {
    const slug = entity.replace(/\s/g, '-').toLowerCase();
    rows.push(['GET',    `/api/${slug}`,      `${entity}一覧取得`, auth]);
    rows.push(['POST',   `/api/${slug}`,      `${entity}作成`,     auth]);
    rows.push(['GET',    `/api/${slug}/:id`,  `${entity}詳細取得`, auth]);
    rows.push(['PATCH',  `/api/${slug}/:id`,  `${entity}更新`,     auth]);
    rows.push(['DELETE', `/api/${slug}/:id`,  `${entity}削除`,     auth]);
  });
  return rows;
}

/* ============================================================
   設計書 Markdown ビルダー
   ============================================================ */
function buildDesignMarkdown() {
  const today    = new Date().toLocaleDateString('ja-JP');
  const title    = currentMode === 'web' ? 'Webサイト 設計書' : 'アプリ / システム 設計書';
  const sections = currentMode === 'web' ? buildWebDesignSections() : buildAppDesignSections();

  let md = `# ${title}\n\n`;
  md += `> 作成日: ${today}  \n`;
  md += `> 自動生成: RequiBot\n\n---\n\n`;

  sections.forEach((sec, si) => {
    md += `## ${si + 1}. ${sec.title}\n\n`;
    sec.content.forEach(block => {
      switch (block.type) {
        case 'heading':
          md += `### ${block.text}\n\n`; break;
        case 'note':
          md += `> ${block.text}\n\n`; break;
        case 'list':
          if (block.title) md += `**${block.title}**\n\n`;
          block.items.forEach(item => { md += `- ${item}\n`; });
          md += '\n'; break;
        case 'kv':
          if (block.title) md += `**${block.title}**\n\n`;
          block.items.forEach(([k, v]) => { md += `- **${k}**: ${v}\n`; });
          md += '\n'; break;
        case 'tree':
          if (block.title) md += `**${block.title}**\n\n`;
          md += '```\n';
          block.nodes.forEach(n => {
            md += (n.depth > 0 ? '  '.repeat(n.depth - 1) + '└ ' : '') + n.label + (n.note ? `  （${n.note}）` : '') + '\n';
          });
          md += '```\n\n'; break;
        case 'flow':
          if (block.title) md += `**${block.title}**\n\n`;
          block.flows.forEach((f, fi) => { md += `- ${f.name || ('導線' + (fi + 1))}: ${f.steps.join(' → ')}\n`; });
          md += '\n'; break;
        case 'table':
        case 'matrix':
          if (block.title) md += `**${block.title}**\n\n`;
          md += '| ' + block.headers.join(' | ') + ' |\n';
          md += '| ' + block.headers.map(() => '---').join(' | ') + ' |\n';
          block.rows.forEach(row => { md += '| ' + row.join(' | ') + ' |\n'; });
          md += '\n'; break;
      }
    });
  });
  return md;
}

/* ============================================================
   情報設計（IA）— 回答から階層図・ナビ・導線・ページ別の中身・URL案を組み立てる
   「おまかせ」や未回答の項目は、ほかの回答から自動で案を作る
   ============================================================ */

/** 「おまかせ」や空欄なら '' を返す */
function iaGiven(v) {
  if (!v) return '';
  const t = String(v).trim();
  if (!t || t.includes('おまかせ')) return '';
  return t;
}

/** 箇条書きを配列に。withSlash=true なら「 / 」区切りも分ける */
function iaSplitList(v, withSlash = true) {
  if (!v) return [];
  const re = withSlash ? /\s+[\/／]\s+|[,、\n]+/ : /[,、\n]+/;
  return v.split(re)
    .map(x => x.replace(/^[\s\-・*•]+/, '').trim())
    .filter(Boolean);
}

/** 「>」でつないだ行から、[{label, depth, note}] の木を作る */
function iaParseHierarchy(text) {
  const root = { label: '', children: [] };
  text.split(/\n+/).forEach(line => {
    const parts = line.split(/\s*(?:>|＞|›)\s*/).map(x => x.trim()).filter(Boolean);
    let node = root;
    parts.forEach(label => {
      let child = node.children.find(c => c.label === label);
      if (!child) { child = { label, children: [] }; node.children.push(child); }
      node = child;
    });
  });
  return root.children;
}

function iaFlatten(children, depth, out) {
  children.forEach(c => {
    out.push({ label: c.label, depth, note: c.note || '' });
    iaFlatten(c.children || [], depth + 1, out);
  });
  return out;
}

/** 同じページ・画面を指しているか（「サービス」と「サービス / 製品紹介」なども同じとみなす） */
function iaSame(x, y, kindOf) {
  const nx = x.replace(/\s/g, ''), ny = y.replace(/\s/g, '');
  if (nx === ny || nx.includes(ny) || ny.includes(nx)) return true;
  if (!kindOf) return false;
  const kx = kindOf(x), ky = kindOf(y);
  return !!kx.kind && kx.kind !== 'other' && kx.kind !== 'legal' && kx.kind === ky.kind;
}

function iaTreeHas(children, label, kindOf) {
  return children.some(c => iaSame(c.label, label, kindOf) || iaTreeHas(c.children || [], label, kindOf));
}

/** 導線の行を [{name, steps}] に */
function iaParseFlows(text) {
  return text.split(/\n+/)
    .map(line => line.split(/\s*(?:→|->|⇒|＞)\s*/).map(x => x.trim()).filter(Boolean))
    .filter(steps => steps.length > 0)
    .map((steps, i) => ({ name: '導線' + (i + 1), steps }));
}

function iaDedupe(arr) {
  return arr.filter((x, i) => x && arr.indexOf(x) === i);
}

/* ------------------------------------------------------------
   Web：ページの種類ごとの既定値
   ------------------------------------------------------------ */
const IA_PAGE_KINDS = [
  { kind: 'legal',    re: /プライバシー|個人情報|規約|privacy|terms/i, url: '/privacy',  purpose: '法的事項の明示',           content: '個人情報の取り扱い・利用規約・お問い合わせ先' },
  { kind: 'top',      re: /トップ|ホーム|home/i,                     url: '/',         purpose: 'サイト全体の入口・第一印象', content: 'キャッチコピー・サービス概要・強み・実績・お知らせ・CTA' },
  { kind: 'about',    re: /会社|企業|about|私たち|ブランド/i,           url: '/about',    purpose: '信頼感の獲得',               content: '代表挨拶・ミッション・会社情報・沿革・アクセス' },
  { kind: 'price',    re: /料金|価格|プラン|price/i,                  url: '/pricing',  purpose: '比較・検討の後押し',         content: 'プラン比較表・含まれる内容・よくある質問・CTA' },
  { kind: 'service',  re: /サービス|製品|商品|プロダクト|service/i,     url: '/service',  purpose: '提供価値の理解',             content: '特徴・できること・導入の流れ・料金の目安・事例への導線' },
  { kind: 'works',    re: /実績|事例|works|ケース/i,                  url: '/works',    purpose: '成果の証明',                 content: '事例一覧（業種・課題・成果）・詳細ページへの導線' },
  { kind: 'voice',    re: /声|レビュー|voice|評判/i,                  url: '/voice',    purpose: '第三者の評価で安心させる',   content: 'お客様のコメント・写真・利用シーン' },
  { kind: 'faq',      re: /faq|よくある|質問/i,                      url: '/faq',      purpose: '不安・疑問の解消',           content: 'カテゴリ別の質問と回答・問い合わせへの導線' },
  { kind: 'news',     re: /ブログ|お知らせ|ニュース|news|blog|コラム|記事/i, url: '/news', purpose: '更新情報・集客',            content: '記事一覧・カテゴリ・タグ・関連記事' },
  { kind: 'recruit',  re: /採用|求人|recruit|キャリア/i,               url: '/recruit',  purpose: '応募の獲得',                 content: '仕事内容・社員インタビュー・募集要項・エントリー' },
  { kind: 'download', re: /資料|ダウンロード|download/i,              url: '/download', purpose: 'リード獲得',                 content: '資料の概要・入力フォーム' },
  { kind: 'contact',  re: /問い合わせ|問合せ|contact|相談|予約/i,       url: '/contact',  purpose: 'ゴール（コンバージョン）',   content: '入力フォーム・電話番号・営業時間・送信完了ページ' },
];

function iaPageKind(name) {
  if (/規約|terms/i.test(name) && !/プライバシー|privacy/i.test(name)) {
    return { kind: 'legal', url: '/terms', purpose: '法的事項の明示', content: '利用規約の全文' };
  }
  return IA_PAGE_KINDS.find(k => k.re.test(name))
    || { kind: 'other', url: '', purpose: '—', content: '—' };
}

function iaSlug(name, i) {
  const k = iaPageKind(name);
  if (k.url && k.url !== '/') return k.url;
  const ascii = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return '/' + (ascii || 'page-' + (i + 1));
}

/* ------------------------------------------------------------
   Web：情報設計セクション
   ------------------------------------------------------------ */
function buildWebIASection(a, pageNames) {
  const pages   = pageNames.length > 0 ? pageNames : ['トップ'];
  const topName = pages.find(p => iaPageKind(p).kind === 'top') || 'トップ';
  const legal   = pages.filter(p => iaPageKind(p).kind === 'legal');
  const main    = pages.filter(p => p !== topName && iaPageKind(p).kind !== 'legal');
  const goal    = a.cta || (main.find(p => iaPageKind(p).kind === 'contact')) || 'お問い合わせ';

  // ── 階層 ───────────────────────────────────────────
  let children;
  const structure = iaGiven(a.ia_structure);
  if (structure && /[>＞›]/.test(structure)) {
    children = iaParseHierarchy(structure)
      .flatMap(c => iaPageKind(c.label).kind === 'top' ? c.children : [c]);   // 「トップ > …」はトップを外す
    main.forEach(p => { if (!iaTreeHas(children, p, iaPageKind)) children.push({ label: p, children: [] }); });
  } else {
    children = main.map(p => ({ label: p, children: [] }));
  }
  legal.forEach(p => { if (!iaTreeHas(children, p, iaPageKind)) children.push({ label: p, note: 'フッターのみ', children: [] }); });
  const nodes = [{ label: topName, depth: 0, note: '' }, ...iaFlatten(children, 1, [])];
  const deep  = nodes.some(n => n.depth >= 2);

  // ── ナビ ───────────────────────────────────────────
  const navGiven = iaGiven(a.global_nav);
  const firstLevel = children.filter(c => !c.note).map(c => c.label);
  const navItems = navGiven
    ? navGiven
    : firstLevel.filter(p => iaPageKind(p).kind !== 'contact').slice(0, 5).join(' ／ ') || '（ページ未入力）';
  const footerGiven = iaGiven(a.footer_nav);
  const footer = footerGiven || iaDedupe([...firstLevel, ...legal]).join(' ／ ') || '（ページ未入力）';

  // ── 導線 ───────────────────────────────────────────
  let flows = iaGiven(a.user_flows) ? iaParseFlows(a.user_flows) : [];
  if (flows.length === 0) {
    const entry    = iaSplitList(a.traffic_channels)[0] || '検索・SNS';
    const priority = iaSplitList(a.priority_pages)[0];
    const service  = main.find(p => iaPageKind(p).kind === 'service');
    const works    = main.find(p => iaPageKind(p).kind === 'works');
    flows.push({ name: '主導線（自動提案）', steps: iaDedupe([entry, topName, priority || service, goal]) });
    if (works) flows.push({ name: '比較・検討（自動提案）', steps: iaDedupe([entry, works, service, goal]) });
  }

  // ── ページ別の中身 ─────────────────────────────────
  const contentGiven = {};
  iaGiven(a.page_contents).split(/\n+/).forEach(line => {
    const m = line.match(/^\s*(.+?)\s*[：:]\s*(.+)$/);
    if (m) contentGiven[m[1]] = m[2];
  });
  const findContent = name => {
    const key = Object.keys(contentGiven).find(k => name.includes(k) || k.includes(name));
    return key ? contentGiven[key] : '';
  };
  const contentRows = [topName, ...main].slice(0, 14).map(p => {
    const k = iaPageKind(p);
    const cta = k.kind === 'contact' ? '送信完了ページへ' : goal;
    return [p, k.purpose, findContent(p) || k.content, cta];
  });

  // ── URL ───────────────────────────────────────────
  const urlRows = [];
  const childSeg = (name, parentUrl) => {
    const k = iaPageKind(name);
    const seg = k.url && k.url !== '/' ? k.url.slice(1) : '';
    if (seg && '/' + seg !== parentUrl && !parentUrl.endsWith('/' + seg)) return seg;
    const ascii = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return ascii.length >= 2 ? ascii : '（英語のスラッグ）';
  };
  const walk = (list, parentUrl, depth) => list.forEach((c, i) => {
    const url = depth === 1 ? iaSlug(c.label, i) : parentUrl + '/' + childSeg(c.label, parentUrl);
    urlRows.push([c.label, url, depth + '階層目']);
    walk(c.children || [], url, depth + 1);
  });
  urlRows.push([topName, '/', 'トップ']);
  walk(children, '', 1);

  const urlPolicy = iaGiven(a.url_naming);
  const usedAuto = !structure || !navGiven || !iaGiven(a.user_flows) || Object.keys(contentGiven).length === 0;

  // A4 1ページに収まるよう、2ページに分ける
  return [{
    title: '情報設計（サイトマップ・ナビ・導線）',
    content: [
      ...(usedAuto ? [{ type: 'note', text: '「おまかせ」または未回答の項目は、ページ一覧・CTA・集客チャネルの回答から自動で案を作っています。制作前に関係者で確認してください。' }] : []),
      { type: 'tree', title: 'サイトマップ（階層図）', nodes },
      { type: 'kv', title: 'ナビゲーション', items: [
        ['グローバルナビ',     navItems],
        ['ナビ右端のボタン',   goal],
        ['フッター',           footer],
        ['パンくずリスト',     deep ? '2階層目以降のページに表示' : '不要（階層が浅いため）'],
      ]},
      { type: 'flow', title: '主要な導線', flows },
    ],
  }, {
    title: '情報設計（ページ別の中身・URL）',
    content: [
      { type: 'table', title: 'ページ別の目的と掲載情報', headers: ['ページ', '目的', '主な掲載情報', '置くCTA'], rows: contentRows },
      { type: 'table', title: 'URL設計（案）', headers: ['ページ', 'URL', '階層'], rows: urlRows },
      { type: 'kv', title: 'URL・名称のルール', items: [
        ['方針', urlPolicy || '英小文字の短い単語・ハイフン区切り（例：/service、/about）'],
        ...(urlPolicy.includes('既存') ? [['移行時の注意', '旧URLから新URLへ 301 リダイレクトを設定し、対応表を作成する']] : []),
        ['メニュー名', 'ナビ・パンくず・ページ見出しで同じ呼び方にそろえる'],
      ]},
    ],
  }];
}

/* ------------------------------------------------------------
   App：画面の種類ごとの既定値
   ------------------------------------------------------------ */
const IA_SCREEN_KINDS = [
  { re: /ログイン|サインイン|login/i,          group: 'auth',  purpose: 'ユーザー認証',     parts: 'フォーム・ソーシャルログインボタン' },
  { re: /登録|サインアップ|signup/i,           group: 'auth',  purpose: '会員登録',         parts: 'フォーム・バリデーション' },
  { re: /パスワード|認証/i,                    group: 'auth',  purpose: 'アカウント復旧・認証', parts: 'フォーム・メール送信' },
  { re: /管理|admin/i,                        group: 'admin', purpose: 'システム管理',     parts: 'テーブル・権限設定・ログ' },
  { re: /ダッシュボード|ホーム|home/i,          group: 'main',  purpose: '概要の把握',       parts: 'カード・グラフ・通知' },
  { re: /一覧|検索|結果|リスト/i,               group: 'main',  purpose: 'データの一覧・絞り込み', parts: 'リスト / テーブル・検索・フィルター' },
  { re: /詳細/i,                              group: 'main',  purpose: '詳細の確認',       parts: '詳細表示・アクションボタン' },
  { re: /編集|作成|新規|入力/i,                 group: 'main',  purpose: '入力・編集',       parts: 'フォーム・保存ボタン' },
  { re: /カート/i,                            group: 'main',  purpose: '購入前の確認',     parts: '商品リスト・数量・合計金額' },
  { re: /購入|決済|支払|申し込み|申込/i,          group: 'main',  purpose: '手続き・支払い',   parts: '入力フォーム・確認画面' },
  { re: /完了/i,                              group: 'main',  purpose: '完了の通知',       parts: '完了メッセージ・次の操作への導線' },
  { re: /設定|プロフィール|アカウント/i,          group: 'settings', purpose: 'ユーザー設定', parts: 'フォーム・画像アップロード' },
  { re: /通知|お知らせ/i,                      group: 'main',  purpose: '通知の確認',       parts: '通知リスト・既読管理' },
];

function iaScreenKind(name) {
  return IA_SCREEN_KINDS.find(k => k.re.test(name)) || { group: 'main', purpose: '—', parts: '—' };
}
function iaScreenPurpose(name) { return iaScreenKind(name).purpose; }
function iaScreenParts(name)   { return iaScreenKind(name).parts; }

/* ------------------------------------------------------------
   App：情報設計・画面遷移セクション
   ------------------------------------------------------------ */
function buildAppIASection(a) {
  const screens = deriveScreenList(a).map(r => r[1]);
  const isMobile = /スマホ|iOS|Android/i.test(a.app_type || '') || /スマホ|ネイティブ/i.test(a.platform_ux || '');
  const nav = iaGiven(a.nav_pattern) || (isMobile ? '下部タブバー（スマホアプリの標準）' : '左サイドバー（業務システム・SaaSの標準）');

  // ── 階層 ───────────────────────────────────────────
  let children;
  const hier = iaGiven(a.screen_hierarchy);
  if (hier && /[>＞›]/.test(hier)) {
    children = iaParseHierarchy(hier);
    screens.forEach(s => { if (!iaTreeHas(children, s)) children.push({ label: s, children: [] }); });
  } else {
    const groups = { auth: [], main: [], settings: [], admin: [] };
    screens.forEach(s => groups[iaScreenKind(s).group].push({ label: s, children: [] }));
    children = [];
    if (groups.auth.length)  children.push({ label: '認証（ログイン前）', children: groups.auth });
    if (groups.main.length || groups.settings.length) {
      const mainNode = { label: 'メイン（ログイン後）', children: groups.main };
      if (groups.settings.length) mainNode.children.push({ label: '設定', children: groups.settings.filter(s => s.label !== '設定') });
      children.push(mainNode);
    }
    if (groups.admin.length) children.push({ label: '管理（管理者のみ）', children: groups.admin });
  }
  const nodes = [{ label: 'アプリ全体', depth: 0, note: nav.replace(/（.*?）/, '') }, ...iaFlatten(children, 1, [])];

  // ── 画面遷移 ───────────────────────────────────────
  let flows = iaGiven(a.key_flows) ? iaParseFlows(a.key_flows) : [];
  if (flows.length === 0) {
    const pick = re => screens.find(s => re.test(s));
    const signup = pick(/登録/), login = pick(/ログイン/), home = pick(/ダッシュボード|ホーム/);
    const list = pick(/一覧|検索/), detail = pick(/詳細/), edit = pick(/編集|作成/) || pick(/詳細 \/ 編集/);
    if (signup || login) flows.push({ name: '初回利用（自動提案）', steps: iaDedupe([signup, login, home || screens[0]]) });
    flows.push({ name: '主要操作（自動提案）', steps: iaDedupe([home, list, detail, edit, '保存・完了']) });
    const pay = pick(/決済|購入/);
    if (pay) flows.push({ name: '購入（自動提案）', steps: iaDedupe([list, detail, pick(/カート/), pay, '完了']) });
    flows = flows.filter(f => f.steps.length > 1);
  }

  // ── 画面遷移表 ─────────────────────────────────────
  const nextOf = name => {
    const nx = [];
    flows.forEach(f => f.steps.forEach((st, i) => {
      if ((st === name || st.includes(name) || name.includes(st)) && f.steps[i + 1]) nx.push(f.steps[i + 1]);
    }));
    return iaDedupe(nx).join('、') || '—';
  };
  const roleOf = name => {
    const g = iaScreenKind(name).group;
    return g === 'auth' ? '未ログイン' : g === 'admin' ? '管理者' : 'ログインユーザー';
  };
  const transRows = screens.map(s => [s, nextOf(s), roleOf(s)]);

  const usedAuto = !iaGiven(a.screen_list) || !hier || !iaGiven(a.key_flows) || !iaGiven(a.nav_pattern);

  // A4 1ページに収まるよう、2ページに分ける
  return [{
    title: '情報設計（ナビ・画面の階層）',
    content: [
      ...(usedAuto ? [{ type: 'note', text: '「おまかせ」または未回答の項目は、機能要件・ユーザー権限・アプリの種類の回答から自動で案を作っています。設計前に関係者で確認してください。' }] : []),
      { type: 'kv', title: 'ナビゲーション方針', items: [
        ['ナビゲーションの形', nav],
        ['権限ごとの表示',     a.role_screens || a.permission || '（未入力）'],
        ['空・エラー・読み込み中', iaGiven(a.empty_error_states) || '空の状態は次の操作を案内／エラーは再試行と問い合わせ導線／読み込み中はスケルトン表示'],
      ]},
      { type: 'tree', title: '画面の階層図', nodes },
    ],
  }, {
    title: '情報設計（画面遷移）',
    content: [
      { type: 'flow', title: '主要な画面遷移', flows },
      { type: 'table', title: '画面遷移表', headers: ['画面', '主な遷移先', '表示する権限'], rows: transRows },
    ],
  }];
}
