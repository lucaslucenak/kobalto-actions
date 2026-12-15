const fs = require('fs');
const os = require('os');
const path = require('path');

const FALLBACK = { bg: '#0b0e11', primary: '#fcd535', ink: '#ffffff', onPrimary: '#181a20', accent: '#0ecb81' };

function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function readColors(markdown) {
  const colors = {};
  const block = /^colors:\s*\n((?:[ \t]+[\w-]+:\s*["']?#[0-9a-fA-F]{6}["']?\s*\n?)+)/m.exec(markdown || '');
  if (!block) return colors;
  for (const line of block[1].split('\n')) {
    const m = /^\s+([\w-]+):\s*["']?(#[0-9a-fA-F]{6})["']?/.exec(line);
    if (m) colors[m[1]] = m[2].toLowerCase();
  }
  return colors;
}

function extractPalette(markdown) {
  const c = readColors(markdown);
  const first = (keys) => keys.map((k) => c[k]).find(Boolean);

  const bg = first(['canvas-dark', 'surface-black', 'canvas', 'background', 'canvas-parchment']) || FALLBACK.bg;
  const primary = first(['primary', 'accent', 'brand']) || FALLBACK.primary;
  const dark = luminance(bg) < 0.4;
  const ink = dark
    ? first(['on-dark', 'body-on-dark']) || '#ffffff'
    : first(['ink', 'body']) || '#111111';
  const onPrimary = luminance(primary) > 0.45 ? first(['on-primary-dark', 'ink']) || '#111111' : '#ffffff';
  const safeOnPrimary = luminance(primary) > 0.45 ? (luminance(onPrimary) < 0.3 ? onPrimary : '#111111') : '#ffffff';
  const accent =
    first(['trading-up', 'accent-turquoise', 'info', 'primary-on-dark', 'secondary', 'accent']) || FALLBACK.accent;
  return { bg, primary, ink, onPrimary: safeOnPrimary, accent, dark };
}

function summarizeDesignMarkdown(designName, designMarkdown) {
  const palette = extractPalette(designMarkdown);
  const cleanExcerpt = String(designMarkdown || '')
    .replace(/\r/g, '')
    .trim()
    .slice(0, 1200);

  return {
    palette,
    summary: `Estilo sorteado: ${designName || 'Editorial Kobalto'}
Paleta extraída: fundo ${palette.bg}, primária ${palette.primary}, texto ${palette.ink}, destaque ${palette.accent}.
Referência DESIGN.MD:
${cleanExcerpt || '(use alto contraste editorial moderno)'}`,
  };
}

function buildCoverImagePrompt({
  title,
  category,
  lines,
  highlightIndex,
  theme,
  designName,
  designMarkdown,
  language = 'pt',
}) {
  const isEnglish = String(language).toLowerCase() === 'en';
  const headlineLines = (Array.isArray(lines) && lines.length > 0 ? lines : [title || 'KOBALTO'])
    .map((l) => String(l || '').toUpperCase().trim())
    .filter(Boolean)
    .slice(0, 4);
  const safeHighlightIdx =
    Number.isInteger(highlightIndex) && highlightIndex >= 0 && highlightIndex < headlineLines.length
      ? highlightIndex
      : Math.min(1, headlineLines.length - 1);
  const highlightedLine = headlineLines[safeHighlightIdx] || headlineLines[0];
  const { summary } = summarizeDesignMarkdown(designName, designMarkdown);

  const languageRule = isEnglish
    ? 'INGLÊS (English, ortografia 100% correta, sem erros tipográficos)'
    : 'PORTUGUÊS DO BRASIL (100% correto com todos os acentos e cedilhas: Á, É, Í, Ó, Ú, Ã, Õ, Ç, Ê, Ô)';

  return `Crie uma capa editorial em formato widescreen 16:9 de altíssimo impacto visual para a agência Kobalto.

TEMA DO CONTEÚDO:
- Título: ${title || headlineLines.join(' ')}
- Categoria: ${category || 'Notícias'}
- Assunto visual (tema): ${theme || 'retail'}

TEXTO OBRIGATÓRIO NA CAPA (à esquerda, tipografia display bold em CAIXA ALTA, idioma ${languageRule}, exatamente como escrito abaixo, leitura imediata mesmo em miniatura):
${headlineLines.map((line, i) => `Linha ${i + 1}${i === safeHighlightIdx ? ' [DESTAQUE EM PILL/FAIXA CONTRASTANTE]' : ''}: "${line}"`).join('\n')}

Linha em destaque visual: "${highlightedLine}" (dentro de uma faixa ou pill arredondada contrastante usando a cor primária/destaque da paleta).

ILUSTRAÇÃO / ELEMENTOS VISUAIS (à direita, equilibrando a composição sem cobrir o texto):
- Ilustração editorial moderna, estilo sticker vetorial/UI 2.5D nítido e limpo diretamente relacionada ao assunto "${title || theme}" (ex.: interface de smartphone, notificações, ícones de carrinho/loja, gráficos de margem, Pix, WhatsApp, selos ou elementos visuais concretos do tema).
- Inclua detalhes sutis de profundidade (textura leve, brilho suave ou grid discreto conforme o DESIGN.MD), sem poluir a legibilidade.

DIRETRIZES VISUAIS DO DESIGN.MD SORTEADO:
${summary}

REGRAS CRÍTICAS:
- NÃO invente, traduza nem altere nenhuma palavra da headline; escreva exatamente as linhas fornecidas acima.
- NÃO coloque marcas d'água, assinaturas, logos aleatórios ou fotos genéricas de pessoas em escritório/aperto de mão.
- Composição limpa, margens respirando bem, contraste forte entre texto e fundo.`;
}

async function generateCoverWithNanoBanana(params) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada para geração de capa.');

  const envModel = (process.env.GEMINI_IMAGE_MODEL || '').trim();
  const models = Array.from(
    new Set([envModel, 'gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image'].filter(Boolean)),
  );

  const prompt = buildCoverImagePrompt(params);
  const requestBody = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig: {
        aspectRatio: '16:9',
        imageSize: '1K',
      },
    },
  };

  let lastError;
  let sawBillingError = false;

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });
        const body = await res.json();
        if (!res.ok) {
          const err = new Error(`Gemini Image HTTP ${res.status} (${model}): ${JSON.stringify(body.error || body)}`);
          err.status = res.status;
          if (res.status === 403 || res.status === 429) sawBillingError = true;
          throw err;
        }

        const parts = body.candidates?.[0]?.content?.parts || [];
        const imagePart = parts.find((p) => (p.inlineData || p.inline_data)?.data);
        const inline = imagePart?.inlineData || imagePart?.inline_data;
        if (!inline?.data) {
          throw new Error(`Modelo ${model} não retornou imagem inlineData.`);
        }

        const mimeType = inline.mimeType || inline.mime_type || 'image/png';
        const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? '.jpg' : '.png';
        const target =
          params.outPath ||
          path.join(os.tmpdir(), `kobalto-cover-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${ext}`);

        fs.writeFileSync(target, Buffer.from(inline.data, 'base64'));
        return { path: target, model, mimeType, palette: extractPalette(params.designMarkdown) };
      } catch (err) {
        lastError = err;
        console.warn(`[cover] ${model} tentativa ${attempt} falhou: ${err.message}`);
        if (err.status === 404) {
          break;
        }
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 10000 * attempt));
        }
      }
    }
  }

  if (sawBillingError) {
    throw new Error(
      `${lastError.message} — Dica: os modelos Nano Banana (gemini-3.1-flash-lite-image) exigem conta de faturamento (Billing) ativa no Google AI Studio (~US$ 0,033 por imagem).`,
    );
  }
  throw lastError;
}

const ICONS = {
  whatsapp: (p, a, i) => `
    <path d="M40 60 H220 a30 30 0 0 1 30 30 V170 a30 30 0 0 1 -30 30 H120 L70 245 V200 H40 a30 30 0 0 1 -30 -30 V90 a30 30 0 0 1 30 -30z" fill="${p}" stroke="${i}" stroke-width="10" stroke-linejoin="round"/>
    <circle cx="80" cy="130" r="13" fill="${i}"/><circle cx="130" cy="130" r="13" fill="${i}"/><circle cx="180" cy="130" r="13" fill="${i}"/>`,
  pix: (p, a, i) => `
    <rect x="55" y="55" width="150" height="150" rx="28" transform="rotate(45 130 130)" fill="${a}" stroke="${i}" stroke-width="10"/>
    <path d="M85 105 L130 150 L175 105" fill="none" stroke="${i}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M85 160 L130 115 L175 160" fill="none" stroke="${p}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 20)"/>`,
  instagram: (p, a, i) => `
    <rect x="10" y="40" width="240" height="160" rx="16" fill="${a}" stroke="${i}" stroke-width="10"/>
    <rect x="95" y="205" width="70" height="14" rx="7" fill="${i}"/>
    <path d="M110 85 L110 155 L170 120z" fill="${p}" stroke="${i}" stroke-width="8" stroke-linejoin="round"/>`,
  google: (p, a, i) => `
    <path d="M130 10 C80 10 45 48 45 95 C45 150 130 245 130 245 C130 245 215 150 215 95 C215 48 180 10 130 10z" fill="${p}" stroke="${i}" stroke-width="10" stroke-linejoin="round"/>
    <path d="M85 88 H175 L168 66 H92z" fill="${a}" stroke="${i}" stroke-width="6" stroke-linejoin="round"/>
    <rect x="92" y="88" width="76" height="46" fill="${i}"/><rect x="118" y="106" width="24" height="28" fill="${p}"/>`,
  ecommerce: (p, a, i) => `
    <path d="M15 40 H55 L85 160 H205 L235 75 H70" fill="none" stroke="${i}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M70 75 H235 L205 160 H85z" fill="${p}" opacity="0.95"/>
    <circle cx="105" cy="205" r="20" fill="${a}" stroke="${i}" stroke-width="8"/><circle cx="190" cy="205" r="20" fill="${a}" stroke="${i}" stroke-width="8"/>`,
  ai: (p, a, i) => `
    <rect x="45" y="70" width="170" height="130" rx="34" fill="${p}" stroke="${i}" stroke-width="10"/>
    <circle cx="100" cy="135" r="16" fill="${i}"/><circle cx="160" cy="135" r="16" fill="${i}"/>
    <line x1="130" y1="70" x2="130" y2="35" stroke="${i}" stroke-width="10" stroke-linecap="round"/><circle cx="130" cy="28" r="12" fill="${a}" stroke="${i}" stroke-width="6"/>
    <path d="M225 25 l9 24 24 9 -24 9 -9 24 -9 -24 -24 -9 24 -9z" fill="${a}"/>`,
  retail: (p, a, i) => `
    <path d="M55 80 H205 L225 235 H35z" fill="${p}" stroke="${i}" stroke-width="10" stroke-linejoin="round"/>
    <path d="M90 100 V70 a40 40 0 0 1 80 0 V100" fill="none" stroke="${i}" stroke-width="12" stroke-linecap="round"/>
    <circle cx="130" cy="165" r="30" fill="${a}" stroke="${i}" stroke-width="8"/>
    <path d="M118 165 L128 176 L146 154" fill="none" stroke="${i}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`,
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function buildHtml({ lines, highlightIndex, theme, palette }) {
  const { bg, primary, ink, onPrimary, accent } = palette;
  const iconFn = ICONS[theme] || ICONS.retail;
  const linesHtml = lines
    .map((l, idx) =>
      idx === highlightIndex
        ? `<div class="line"><span class="pill">${escapeHtml(l)}</span></div>`
        : `<div class="line"><span>${escapeHtml(l)}</span></div>`,
    )
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Anton&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:1200px;height:675px;background:${bg};overflow:hidden}
  .canvas{position:relative;width:1200px;height:675px;background:${bg};
    background-image:radial-gradient(circle at 85% 20%, ${primary}22 0, transparent 45%), radial-gradient(circle at 10% 95%, ${accent}1f 0, transparent 40%);}
  .head{position:absolute;left:56px;top:56px;width:720px;height:563px;display:flex;flex-direction:column;justify-content:center;
    font-family:'Anton',Impact,'Arial Black','Liberation Sans',sans-serif;font-weight:900;text-transform:uppercase;color:${ink};line-height:1.04;letter-spacing:.01em}
  .line{white-space:nowrap;margin:4px 0}
  .pill{display:inline-block;background:${primary};color:${onPrimary};padding:0 .22em;border-radius:.2em}
  .icon{position:absolute;right:48px;top:140px;width:360px;height:360px}
  .icon svg{width:100%;height:100%;filter:drop-shadow(0 12px 0 rgba(0,0,0,.18))}
  .spark{position:absolute;right:70px;top:90px;width:60px;height:60px}
</style></head><body><div class="canvas">
  <div class="head" id="head">${linesHtml}</div>
  <div class="icon"><svg viewBox="0 0 260 260">${iconFn(primary, accent, ink)}</svg></div>
  <svg class="spark" viewBox="0 0 60 60"><path d="M30 2 L36 24 L58 30 L36 36 L30 58 L24 36 L2 30 L24 24z" fill="${primary}"/></svg>
</div></body></html>`;
}

async function renderCoverHtml({ lines, highlightIndex, theme, designMarkdown, outPath }) {
  const { chromium } = require('playwright');
  const palette = extractPalette(designMarkdown);
  const html = buildHtml({ lines, highlightIndex, theme, palette });
  const target = outPath || path.join(os.tmpdir(), `kobalto-cover-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`);

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 675 } });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(async () => {
      try {
        await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 6000))]);
      } catch {}
      const head = document.getElementById('head');
      const maxW = head.clientWidth;
      const maxH = head.clientHeight;
      let size = 150;
      head.style.fontSize = size + 'px';
      while (size > 28) {
        const widest = Math.max(...Array.from(head.querySelectorAll('.line')).map((el) => el.scrollWidth));
        const total = Array.from(head.querySelectorAll('.line')).reduce((s, el) => s + el.getBoundingClientRect().height + 8, 0);
        if (widest <= maxW && total <= maxH) break;
        size -= 2;
        head.style.fontSize = size + 'px';
      }
    });
    await page.screenshot({ path: target, type: 'png' });
  } finally {
    await browser.close();
  }
  return { path: target, model: 'html', palette };
}

async function renderCover(params) {
  if (String(process.env.COVER_MODE || '').toLowerCase() === 'html') {
    return renderCoverHtml(params);
  }
  return generateCoverWithNanoBanana(params);
}

module.exports = { renderCover, extractPalette, buildCoverImagePrompt };
