/**
 * pdf.js — RequiBot PDF 生成エンジン
 * jsPDF + html2canvas を使ってA4 PDF を生成する
 */

/* pdf.js 内専用ユーティリティ */
function _esc(str) {
  return String(str)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;');
}

/* ============================================================
   定数
   ============================================================ */
const PDF_CONFIG = {
  pageW:  210,   // mm (A4)
  pageH:  297,   // mm (A4)
  margin: 14,    // mm
  headerH: 32,   // mm ヘッダー領域高さ
  footerH: 10,   // mm フッター領域高さ
};

/* ============================================================
   エクスポートモーダル制御
   ============================================================ */
function openExportModal() {
  const modal = document.getElementById('export-modal');
  modal.classList.add('open');
  // デフォルトは PDF タブ
  switchExportTab('pdf');
}

function closeExportModal() {
  document.getElementById('export-modal').classList.remove('open');
}

function onExportOverlayClick(e) {
  if (e.target === document.getElementById('export-modal')) closeExportModal();
}

function switchExportTab(tab) {
  document.getElementById('tab-pdf').classList.toggle('active', tab === 'pdf');
  document.getElementById('tab-md').classList.toggle('active',  tab === 'md');
  document.getElementById('panel-pdf').classList.toggle('hidden', tab !== 'pdf');
  document.getElementById('panel-md').classList.toggle('hidden',  tab !== 'md');

  if (tab === 'pdf') {
    renderPDFPreview();
  } else {
    document.getElementById('export-content').textContent = buildMarkdown();
  }
}

/* ============================================================
   PDF プレビュー生成
   ============================================================ */
function renderPDFPreview() {
  const container = document.getElementById('pdf-preview-pages');
  container.innerHTML = '';

  const pages = buildPDFPageDOMs();

  // ページ内幅に合わせてスケールを計算（794px → 表示幅）
  const displayW = Math.min(560, container.offsetWidth - 32 || 500);
  const scale    = displayW / 794;

  pages.forEach((pageEl, i) => {
    // ページ DOM にスケールを適用
    pageEl.style.transform       = `scale(${scale})`;
    pageEl.style.transformOrigin = 'top left';

    const wrap = document.createElement('div');
    wrap.className  = 'pdf-page-preview';
    wrap.title      = `ページ ${i + 1}`;
    // ラッパーのサイズをスケール後に合わせる
    wrap.style.width  = displayW + 'px';
    wrap.style.height = Math.round(1123 * scale) + 'px';
    wrap.style.overflow = 'hidden';

    wrap.appendChild(pageEl);
    container.appendChild(wrap);
  });
}

/* ============================================================
   DOM ページ構築
   ============================================================ */
function buildPDFPageDOMs() {
  const mode      = currentMode;
  const cfg       = QUESTIONS[mode];
  const sections  = cfg.sections;
  const today     = new Date().toLocaleDateString('ja-JP');
  const modeLabel = mode === 'web' ? 'Webサイト' : 'アプリ / システム';
  const accentColor = '#0b7a99';
  const accentLight = '#dcf1f6';

  // ── ページごとのコンテンツを準備 ──────────────────────────
  // セクションごとにまとめたデータ構造を作る
  const sectionBlocks = sections.map(sec => {
    const qs = questionList.filter(q => q.section === sec.id && answers[q.key]);
    return { label: sec.label, items: qs };
  }).filter(b => b.items.length > 0);

  const pages = [];

  // ── ページ1: 表紙 ─────────────────────────────────────────
  const cover = makePage(accentColor);
  cover.innerHTML = `
    <div class="pp-cover">
      <div class="pp-cover__header" style="background:${accentColor};">
        <div class="pp-cover__logo">RequiBot</div>
        <div class="pp-cover__badge">${modeLabel}</div>
      </div>
      <div class="pp-cover__body">
        <h1 class="pp-cover__title">${cfg.title}</h1>
        <p class="pp-cover__subtitle">用件定義書</p>
        <div class="pp-cover__meta">
          <div class="pp-cover__meta-row">
            <span class="pp-cover__meta-label">作成日</span>
            <span class="pp-cover__meta-value">${today}</span>
          </div>
          <div class="pp-cover__meta-row">
            <span class="pp-cover__meta-label">種別</span>
            <span class="pp-cover__meta-value">${modeLabel}</span>
          </div>
          <div class="pp-cover__meta-row">
            <span class="pp-cover__meta-label">セクション数</span>
            <span class="pp-cover__meta-value">${sectionBlocks.length} セクション</span>
          </div>
          <div class="pp-cover__meta-row">
            <span class="pp-cover__meta-label">回答済み項目</span>
            <span class="pp-cover__meta-value">${Object.keys(answers).length} / ${questionList.length} 問</span>
          </div>
        </div>
      </div>
      <div class="pp-cover__toc">
        <div class="pp-cover__toc-title" style="color:${accentColor};">目次</div>
        <ol class="pp-cover__toc-list">
          ${sectionBlocks.map((b, i) => `<li>${b.label}</li>`).join('')}
        </ol>
      </div>
      <div class="pp-footer" style="border-top:2px solid ${accentColor}20;">
        <span>RequiBot — 用件定義チャットツール</span>
        <span>1 / ${sectionBlocks.length + 1}</span>
      </div>
    </div>
  `;
  pages.push(cover);

  // ── セクションページ ─────────────────────────────────────
  sectionBlocks.forEach((block, si) => {
    const page = makePage(accentColor);
    const itemsHTML = block.items.map(q => {
      const label = q.text.split('\n')[0].replace(/\*\*/g, '');
      const val   = _esc(answers[q.key]).replace(/\n/g, '<br>');
      return `
        <div class="pp-item">
          <div class="pp-item__q">${label}</div>
          <div class="pp-item__a" style="background:${accentLight}; border-left:3px solid ${accentColor};">${val}</div>
        </div>
      `;
    }).join('');

    page.innerHTML = `
      <div class="pp-section-page">
        <div class="pp-sec-header" style="background:${accentColor};">
          <span class="pp-sec-header__num">${si + 1}</span>
          <span class="pp-sec-header__label">${block.label}</span>
        </div>
        <div class="pp-sec-body">
          ${itemsHTML}
        </div>
        <div class="pp-footer" style="border-top:2px solid ${accentColor}20;">
          <span>${cfg.title}</span>
          <span>${si + 2} / ${sectionBlocks.length + 1}</span>
        </div>
      </div>
    `;
    pages.push(page);
  });

  return pages;
}

/* ============================================================
   ページ DOM ファクトリ
   ============================================================ */
function makePage(accent) {
  const el = document.createElement('div');
  el.className = 'pp-page';
  el.style.cssText = `
    width: 794px;
    min-height: 1123px;
    background: #fff;
    font-family: 'Zen Kaku Gothic New', 'Space Grotesk', sans-serif;
    font-size: 11px;
    color: #1e2235;
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
  `;
  return el;
}

/* ============================================================
   PDF ダウンロード
   ============================================================ */
async function downloadPDF() {
  const btn = document.getElementById('btn-download-pdf');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 生成中...';

  try {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    const pages = buildPDFPageDOMs();

    // 一時的にオフスクリーンに配置してレンダリング
    const root = document.getElementById('pdf-render-root');
    root.innerHTML = '';

    for (let i = 0; i < pages.length; i++) {
      const pageEl = pages[i];
      root.appendChild(pageEl);

      const canvas = await html2canvas(pageEl, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff',
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const imgW    = PDF_CONFIG.pageW;
      const imgH    = (canvas.height / canvas.width) * imgW;

      if (i > 0) pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, 0, imgW, imgH);

      root.removeChild(pageEl);
    }

    const mode      = currentMode === 'web' ? 'Webサイト' : 'アプリシステム';
    const today     = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const filename  = `用件定義書_${projectFileName()}_${today}.pdf`;
    pdf.save(filename);

    showToast('✅ PDFをダウンロードしました');
  } catch (err) {
    console.error(err);
    showToast('❌ PDF生成に失敗しました: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-download"></i> PDFをダウンロード';
  }
}

/* ============================================================
   Markdown ビルダー (chat.js から移植・強化)
   ============================================================ */
function buildMarkdown() {
  const mode      = currentMode;
  const cfg       = QUESTIONS[mode];
  const sections  = cfg.sections;
  const today     = new Date().toLocaleDateString('ja-JP');
  const modeLabel = mode === 'web' ? 'Webサイト' : 'アプリ / システム';

  let md = '';
  md += `# ${cfg.title}\n\n`;
  md += `> 作成日: ${today}  \n`;
  md += `> 種別: ${modeLabel}\n\n`;
  md += `---\n\n`;

  sections.forEach(sec => {
    const qs = questionList.filter(q => q.section === sec.id);
    if (!qs.some(q => answers[q.key])) return;

    md += `## ${sec.label}\n\n`;
    qs.forEach(q => {
      if (!answers[q.key]) return;
      const label = q.text.split('\n')[0].replace(/\*\*/g, '');
      md += `### ${label}\n`;
      md += `${answers[q.key]}\n\n`;
    });
  });

  const unanswered = questionList.filter(q => !answers[q.key]);
  if (unanswered.length > 0) {
    md += `---\n\n## ⚠️ 未回答の項目\n\n`;
    unanswered.forEach(q => {
      const label = q.text.split('\n')[0].replace(/\*\*/g, '');
      md += `- ${label}\n`;
    });
    md += '\n';
  }

  return md;
}

function copyToClipboard() {
  const text = document.getElementById('export-content').textContent;
  navigator.clipboard.writeText(text).then(() => {
    showToast('✅ クリップボードにコピーしました');
  }).catch(() => {
    showToast('❌ コピーに失敗しました');
  });
}
