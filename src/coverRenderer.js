const fs = require('fs');
const os = require('os');
const path = require('path');
const { callGeminiJson } = require('./geminiWriter');

const FALLBACK = { bg: '#0b0e11', primary: '#fcd535', ink: '#ffffff', onPrimary: '#181a20', accent: '#0ecb81' };

const KNOWN_FONT_NAMES = [
  'Inter',
  'Plus Jakarta Sans',
  'Space Grotesk',
  'JetBrains Mono',
  'Fira Code',
  'Geist',
  'Geist Mono',
  'SF Pro Display',
  'SF Pro Text',
  'SF Mono',
  'Montserrat',
  'Poppins',
  'Manrope',
  'DM Sans',
  'Outfit',
  'Playfair Display',
  'Roboto',
  'Roboto Mono',
  'Lato',
  'Open Sans',
  'Work Sans',
  'Sora',
  'Syne',
  'Anton',
  'Bricolage Grotesque',
];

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

function extractDesignTokens(markdown) {
  if (!markdown || typeof markdown !== 'string') {
    return { palette: [], fonts: [] };
  }

  const hexMatches = markdown.match(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g) || [];
  const paletteSet = new Set();

  for (const rawHex of hexMatches) {
    const clean = rawHex.toLowerCase();
    if (clean.length === 4) {
      paletteSet.add(`#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`);
    } else {
      paletteSet.add(clean);
    }
    if (paletteSet.size >= 12) break;
  }

  const fontSet = new Set();
  const fontLineRegex =
    /(?:font-family|heading|display|body|mono|typography|fonte)\s*[:=]\s*['"]?([A-Za-z0-9\s\-+]+?)(?:['",;\n|]|$)/gim;
  let match;
  while ((match = fontLineRegex.exec(markdown)) !== null) {
    const candidate = match[1].replace(/^(sans-serif|serif|monospace|system-ui)$/i, '').trim();
    if (candidate && candidate.length >= 3 && candidate.length <= 40) {
      fontSet.add(candidate);
    }
  }

  const lowerMd = markdown.toLowerCase();
  for (const known of KNOWN_FONT_NAMES) {
    if (lowerMd.includes(known.toLowerCase())) {
      fontSet.add(known);
    }
  }

  return {
    palette: Array.from(paletteSet),
    fonts: Array.from(fontSet).slice(0, 8),
  };
}

function extractPalette(markdown) {
  const c = readColors(markdown);
  const first = (keys) => keys.map((k) => c[k]).find(Boolean);
  const tokens = extractDesignTokens(markdown);

  let bg = first(['canvas-dark', 'surface-black', 'canvas', 'background', 'canvas-parchment']);
  if (!bg && tokens.palette.length > 0) {
    bg = tokens.palette[0];
  }
  bg = bg || FALLBACK.bg;

  const dark = luminance(bg) < 0.4;
  let primary = first(['primary', 'accent', 'brand']);
  if (!primary && tokens.palette.length > 1) {
    primary =
      tokens.palette.find((hex) => hex !== bg && Math.abs(luminance(hex) - luminance(bg)) > 0.2) || tokens.palette[1];
  }
  primary = primary || FALLBACK.primary;

  const ink = dark
    ? first(['on-dark', 'body-on-dark']) || '#ffffff'
    : first(['ink', 'body']) || '#111111';
  const onPrimary = luminance(primary) > 0.45 ? first(['on-primary-dark', 'ink']) || '#111111' : '#ffffff';
  const safeOnPrimary = luminance(primary) > 0.45 ? (luminance(onPrimary) < 0.3 ? onPrimary : '#111111') : '#ffffff';
  const accent =
    first(['trading-up', 'accent-turquoise', 'info', 'primary-on-dark', 'secondary', 'accent']) ||
    tokens.palette.find((hex) => hex !== bg && hex !== primary) ||
    FALLBACK.accent;

  return { bg, primary, ink, onPrimary: safeOnPrimary, accent, dark };
}

function describeHexColorName(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return 'tom editorial neutro';
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;

  if (d === 0 || (d < 0.08 && l < 0.15)) {
    if (l < 0.08) return 'preto fosco profundo';
    if (l < 0.18) return 'grafite escuro acetinado';
    if (l < 0.4) return 'chumbo escuro';
    if (l < 0.72) return 'cinza neutro suave';
    if (l < 0.92) return 'off-white claro minimalista';
    return 'branco puro luminoso';
  }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  if (s < 0.14) {
    if (l < 0.2) return 'carvão escuro frio';
    if (l < 0.5) return 'ardósia médio';
    if (l < 0.85) return 'cinza gelo claro';
    return 'branco perolado limpo';
  }

  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;

  const tone = l < 0.3 ? 'escuro intenso' : l > 0.68 ? 'luminoso suave' : 'vibrante';

  if (h < 18 || h >= 345) return `vermelho coral ${tone}`;
  if (h < 42) return `laranja âmbar ${tone}`;
  if (h < 68) return `amarelo dourado ${tone}`;
  if (h < 155) return `verde esmeralda ${tone}`;
  if (h < 195) return `ciano turquesa ${tone}`;
  if (h < 252) return `azul cobalto ${tone}`;
  if (h < 292) return `roxo violeta ${tone}`;
  return `magenta rosado ${tone}`;
}

function sanitizeBriefText(text) {
  return String(text || '')
    .replace(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g, ' ')
    .replace(/\b(?:rgba?|hsla?)\s*\([^)]*\)/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:px|rem|em|vh|vw|%)\b/gi, ' ')
    .replace(/\b(?:border-radius|corner-radius|radius|backdrop-filter|box-shadow|font-family|hexadecimal|hex|rgba?|hsla?|tailwind|css)\b/gi, ' ')
    .replace(/\bdesign\.md\b/gi, ' ')
    .replace(/\b2\.5\s*d\b/gi, 'tridimensional estilizado')
    .replace(/\b(?:kobalto|binance|retail|performance)\b/gi, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeArtBriefForImageModel(brief) {
  if (typeof brief === 'string') {
    return sanitizeBriefText(brief);
  }
  if (!brief || typeof brief !== 'object') {
    return {
      backgroundAndAtmosphere: '',
      colorPaletteVisual: '',
      typographyAndHighlight: '',
      heroVisualScene: '',
      composition: '',
    };
  }
  return {
    backgroundAndAtmosphere: sanitizeBriefText(brief.backgroundAndAtmosphere),
    colorPaletteVisual: sanitizeBriefText(brief.colorPaletteVisual),
    typographyAndHighlight: sanitizeBriefText(brief.typographyAndHighlight),
    heroVisualScene: sanitizeBriefText(brief.heroVisualScene),
    composition: sanitizeBriefText(brief.composition),
  };
}

function extractVisualAestheticSummary(markdown) {
  const raw = String(markdown || '').replace(/\r/g, ' ');
  const cleaned = sanitizeBriefText(
    raw
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/---[\s\S]*?---/g, ' ')
      .replace(/[#*`>|_[\]]+/g, ' '),
  );
  return cleaned.slice(0, 600);
}

function buildFallbackArtBrief({ title, visualConcept, designMarkdown, lines, highlightIndex }) {
  const palette = extractPalette(designMarkdown);
  const tokens = extractDesignTokens(designMarkdown);
  const bgName = describeHexColorName(palette.bg);
  const primaryName = describeHexColorName(palette.primary);
  const accentName = describeHexColorName(palette.accent);
  const inkName = palette.dark ? 'branco nítido de alto contraste' : 'preto grafite de alto contraste';
  const fontsNote =
    tokens.fonts.length > 0
      ? `com inspiração tipográfica display condensada geométrica sem serifa (${tokens.fonts.slice(0, 2).join(', ')})`
      : 'com tipografia display condensada em caixa alta de altíssimo contraste';

  const safeLines = (Array.isArray(lines) && lines.length > 0 ? lines : [title || 'EDITORIAL'])
    .map((l) => String(l || '').trim())
    .filter(Boolean);
  const safeIdx =
    Number.isInteger(highlightIndex) && highlightIndex >= 0 && highlightIndex < safeLines.length
      ? highlightIndex
      : Math.min(1, safeLines.length - 1);
  const highlighted = safeLines[safeIdx] || safeLines[0];

  const aestheticHint = extractVisualAestheticSummary(designMarkdown);
  const rawScene =
    visualConcept && visualConcept.trim()
      ? visualConcept.trim()
      : `objeto ou ícone editorial concreto e imediatamente reconhecível representando "${title || 'estratégia digital'}", integrado à atmosfera e iluminação do ambiente`;

  return sanitizeArtBriefForImageModel({
    backgroundAndAtmosphere: `Fundo predominante em ${bgName}${aestheticHint ? `, seguindo atmosfera: ${aestheticHint.slice(0, 220)}` : ', com iluminação de estúdio limpa e profundidade suave'}`,
    colorPaletteVisual: `Fundo em ${bgName}, cor de destaque principal em ${primaryName} e acento secundário em ${accentName}`,
    typographyAndHighlight: `Manchete principal em ${inkName}, ${fontsNote}; destacar fortemente apenas a linha "${highlighted}" usando barra sólida ou bloco em ${primaryName} com texto de alto contraste`,
    heroVisualScene: `${rawScene}, renderizado com acabamento e paleta coerentes ao estilo visual (proibido usar cubos ou prismas abstratos genéricos sem relação com o tema, pilhas de notas de dinheiro, calculadoras, recibos, calendários, sacolas de presente ou gráficos com números)`,
    composition:
      'Layout assimétrico widescreen 16:9 com margem interna segura generosa em todas as quatro bordas. O bloco de título deve começar bem recuado da borda esquerda e caber confortavelmente na metade esquerda da arte, sem nenhuma letra cortada ou encostando nas laterais. O elemento visual protagonista fica equilibrado na metade direita com bordas limpas',
  });
}

async function buildArtDirectionBrief({
  title,
  lines,
  highlightIndex,
  visualConcept,
  designMarkdown,
  language = 'pt',
}) {
  const fallback = buildFallbackArtBrief({
    title,
    visualConcept,
    designMarkdown,
    lines,
    highlightIndex,
  });

  if (!String(process.env.GEMINI_API_KEY || '').trim()) {
    return fallback;
  }

  const headlineLines = (Array.isArray(lines) && lines.length > 0 ? lines : [title || 'EDITORIAL'])
    .map((l) => String(l || '').toUpperCase().trim())
    .filter(Boolean)
    .slice(0, 4);
  const safeHighlightIdx =
    Number.isInteger(highlightIndex) && highlightIndex >= 0 && highlightIndex < headlineLines.length
      ? highlightIndex
      : Math.min(1, headlineLines.length - 1);
  const highlightedLine = headlineLines[safeHighlightIdx] || headlineLines[0];

  const prompt = `Você é um Diretor de Arte sênior especializado em capas editoriais de altíssimo nível para publicação digital (${String(language).toLowerCase() === 'en' ? 'idioma inglês' : 'português do Brasil'}).

Sua tarefa é LER INTEGRALMENTE o guia de estilo abaixo e TRADUZI-LO em um briefing visual cinematográfico para um modelo gerador de imagens, descrevendo atmosfera, iluminação, materiais, superfícies, cores por NOME NATURAL e cena visual coesa.

GUIA DE ESTILO DE REFERÊNCIA (leia o espírito visual inteiro, mas NÃO copie códigos nem specs técnicas):
"""
${String(designMarkdown || '').slice(0, 6000)}
"""

CONTEÚDO DA CAPA:
- Título editorial: ${title || headlineLines.join(' ')}
- Linhas da headline: ${headlineLines.join(' / ')}
- Linha que recebe o destaque visual principal: "${highlightedLine}"
- Conceito sugerido para a cena: ${visualConcept || '(propor metáfora visual editorial sofisticada para o tema)'}

REGRAS INEGOCIÁVEIS DE SAÍDA:
1. PROIBIDO incluir códigos hexadecimais (#FFFFFF, #f6465d etc.), valores CSS (rgba, rgb, px, radius, border-radius, rem, blur), nomes técnicos (2.5D, tailwind, DESIGN.md) ou nomes de marcas/metadados externos. Converta TODAS as cores para descrições visuais ricas em palavras (ex.: "preto carvão fosco profundo", "amarelo ouro vibrante", "azul cobalto translúcido").
2. OBJETOS TEMÁTICOS CONCRETOS (NADA DE CUBOS ABSTRATOS): proponha objetos, símbolos ou cenas concretas, imediatamente reconhecíveis e diretamente ligadas ao assunto do artigo (ex.: lupa estilizada sobre card de busca, etiqueta fiscal sobre vitrine digital, megafone editorial, escudo sobre carrinho de compras, balança de equilíbrio comercial), renderizados com o acabamento, luz e paleta do guia de estilo — sem texto ou números desenhados dentro dos objetos. PROIBIDO usar cubos, blocos ou prismas abstratos genéricos sem relação com o tema. PROIBIDO também notas de dinheiro/Real empilhadas, calculadoras, boletos, comprovantes de papel, sacolinhas de presente genéricas, calendários, setas com números falsos ou smartphones genéricos.
3. NÃO invente cabeçalhos, logos, badges ou textos extras além da headline.
4. MARGEM SEGURA OBRIGATÓRIA: em "composition", descreva o bloco de título bem recuado da borda esquerda e contido na metade esquerda, com amplo respiro em todas as quatro bordas para nunca cortar letras.

RESPONDA APENAS com um objeto JSON válido com estas 5 chaves em texto visual corrido:
{
  "backgroundAndAtmosphere": "descrição do fundo, luz, gradientes e textura da cena",
  "colorPaletteVisual": "paleta traduzida 100% para nomes naturais de cores e contrastes",
  "typographyAndHighlight": "estilo da tipografia da manchete e exatamente como destacar a linha '${highlightedLine}'",
  "heroVisualScene": "cena visual protagonista refinada na mesma estética do guia de estilo",
  "composition": "enquadramento editorial widescreen 16:9 e respiro entre título e cena"
}`;

  try {
    const { data } = await callGeminiJson(prompt, {
      temperature: 0.45,
      maxOutputTokens: 1200,
    });

    if (
      data &&
      typeof data === 'object' &&
      data.backgroundAndAtmosphere &&
      data.heroVisualScene
    ) {
      return sanitizeArtBriefForImageModel({
        backgroundAndAtmosphere: data.backgroundAndAtmosphere || fallback.backgroundAndAtmosphere,
        colorPaletteVisual: data.colorPaletteVisual || fallback.colorPaletteVisual,
        typographyAndHighlight: data.typographyAndHighlight || fallback.typographyAndHighlight,
        heroVisualScene: data.heroVisualScene || fallback.heroVisualScene,
        composition: data.composition || fallback.composition,
      });
    }
  } catch (err) {
    console.warn(`[cover] Diretor de Arte fallback acionado: ${err.message}`);
  }

  return fallback;
}

function buildTranslateCoverPrompt({ lines, highlightIndex, language = 'en' }) {
  const isEnglish = String(language).toLowerCase() === 'en';
  const headlineLines = (Array.isArray(lines) && lines.length > 0 ? lines : ['EDITORIAL'])
    .map((l) => String(l || '').toUpperCase().trim())
    .filter(Boolean)
    .slice(0, 4);
  const safeHighlightIdx =
    Number.isInteger(highlightIndex) && highlightIndex >= 0 && highlightIndex < headlineLines.length
      ? highlightIndex
      : Math.min(1, headlineLines.length - 1);
  const languageRule = isEnglish
    ? 'INGLÊS (English, ortografia 100% exata)'
    : 'PORTUGUÊS DO BRASIL (100% exato com todos os acentos e cedilhas)';

  return `Esta é a capa editorial original. Edite-a APENAS para traduzir o texto da manchete para ${languageRule}, mantendo 100% fiel todo o restante da imagem.

NOVO TEXTO EXATO PERMITIDO NA IMAGEM (substitua integralmente o texto anterior, mantendo o mesmo alinhamento, peso tipográfico e destaque visual):
${headlineLines.map((line, i) => `${i + 1}. "${line}"${i === safeHighlightIdx ? '  <-- [MANTER DESTAQUE VISUAL PRINCIPAL]' : ''}`).join('\n')}

REGRAS OBRIGATÓRIAS:
- PRESERVE exatamente o mesmo fundo, paleta de cores, iluminação, elementos visuais/objetos da direita e estilo gráfico da imagem anexada.
- NÃO altere, remova nem invente novos objetos ou cenários.
- MANTENHA margem interna segura generosa em todas as quatro bordas: nenhuma letra pode encostar na borda esquerda ou ser cortada. Reduza levemente o tamanho da fonte se necessário para caber com folga na metade esquerda.
- NÃO deixe nenhum resquício do texto antigo em português.
- NÃO adicione logos, cabeçalhos, badges, marcas d'água, bordas decorativas ou dobras de canto de página.`;
}

function buildCoverImagePrompt({
  title,
  lines,
  highlightIndex,
  visualConcept,
  designMarkdown,
  language = 'pt',
  artBrief,
}) {
  const isEnglish = String(language).toLowerCase() === 'en';
  const headlineLines = (Array.isArray(lines) && lines.length > 0 ? lines : [title || 'EDITORIAL'])
    .map((l) => String(l || '').toUpperCase().trim())
    .filter(Boolean)
    .slice(0, 4);
  const safeHighlightIdx =
    Number.isInteger(highlightIndex) && highlightIndex >= 0 && highlightIndex < headlineLines.length
      ? highlightIndex
      : Math.min(1, headlineLines.length - 1);
  const highlightedLine = headlineLines[safeHighlightIdx] || headlineLines[0];

  const resolvedBrief = sanitizeArtBriefForImageModel(
    artBrief ||
      buildFallbackArtBrief({
        title,
        visualConcept,
        designMarkdown,
        lines: headlineLines,
        highlightIndex: safeHighlightIdx,
      }),
  );

  const languageRule = isEnglish
    ? 'INGLÊS (ortografia 100% exata)'
    : 'PORTUGUÊS DO BRASIL (100% exato com todos os acentos e cedilhas: Á, É, Í, Ó, Ú, Ã, Õ, Ç, Ê, Ô)';

  return `Crie uma capa editorial widescreen 16:9 de altíssimo padrão de design, limpa, expressiva e com acabamento de estúdio.

ÚNICO TEXTO PERMITIDO EM TODA A IMAGEM (escreva EXATAMENTE as linhas abaixo em CAIXA ALTA, idioma ${languageRule}, tipografia display bold impecável e legível):
${headlineLines.map((line, i) => `${i + 1}. "${line}"${i === safeHighlightIdx ? '  <-- [DESTAQUE VISUAL PRINCIPAL]' : ''}`).join('\n')}

DIREÇÃO DE ARTE VISUAL:
- Fundo e atmosfera: ${resolvedBrief.backgroundAndAtmosphere}
- Paleta visual de cores: ${resolvedBrief.colorPaletteVisual}
- Tipografia e destaque: ${resolvedBrief.typographyAndHighlight} (destaque especificamente a linha "${highlightedLine}")
- Cena e elemento protagonista: ${resolvedBrief.heroVisualScene}
- Composição: ${resolvedBrief.composition}

CONTRATO RÍGIDO DE PUREZA VISUAL E ENQUADRAMENTO (OBRIGATÓRIO):
- MARGEM INTERNA SEGURA (SAFE AREA): deixe ampla folga vazia em todas as quatro bordas da imagem. A manchete deve começar bem recuada para dentro da borda esquerda e ficar totalmente contida na metade esquerda, sem nenhuma letra cortada ou próxima do limite lateral.
- NÃO desenhe NENHUM outro texto fora das ${headlineLines.length} linha(s) listadas acima.
- PROIBIDO adicionar barras de topo, logos, monogramas, marcas d'água, tags de categoria, badges, carimbos, assinaturas, créditos ou dobras de canto de página.
- PROIBIDO imprimir valores técnicos, códigos de cor, símbolos com números soltos, setas com números, moedas com valores, recibos ou rótulos decorativos ilegíveis.
- PROIBIDO usar cubos, blocos ou prismas cinzas abstratos sem relação direta com o assunto do artigo.
- PROIBIDO usar colagens genéricas de notas de dinheiro empilhadas, calculadoras, boletos de papel, sacolas de presente ou calendários.
- Garanta contraste absoluto entre a manchete e o fundo, com margens limpas e respiro visual elegante.`;
}

async function generateCoverWithNanoBanana(params) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada para geração de capa.');

  const envModel = (process.env.GEMINI_IMAGE_MODEL || '').trim();
  const models = Array.from(
    new Set([envModel, 'gemini-3-pro-image-preview', 'gemini-3.1-flash-image-preview', 'gemini-3.1-flash-image'].filter(Boolean)),
  );

  let requestParts;
  if (params.sourceImagePath && fs.existsSync(params.sourceImagePath)) {
    const ext = path.extname(params.sourceImagePath).toLowerCase();
    const sourceMime =
      ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/png';
    const sourceBase64 = fs.readFileSync(params.sourceImagePath).toString('base64');
    requestParts = [
      { inlineData: { mimeType: sourceMime, data: sourceBase64 } },
      { text: buildTranslateCoverPrompt(params) },
    ];
  } else {
    const artBrief = await buildArtDirectionBrief(params);
    const prompt = buildCoverImagePrompt({ ...params, artBrief });
    requestParts = [{ text: prompt }];
  }

  const requestBody = {
    contents: [{ role: 'user', parts: requestParts }],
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
      `${lastError.message} — Dica: os modelos Nano Banana (gemini-3-pro-image-preview) exigem conta de faturamento (Billing) ativa no Google AI Studio (~US$ 0,134 por imagem em 1K/2K).`,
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

module.exports = {
  renderCover,
  extractPalette,
  extractDesignTokens,
  buildCoverImagePrompt,
  buildTranslateCoverPrompt,
  sanitizeArtBriefForImageModel,
  buildArtDirectionBrief,
  buildFallbackArtBrief,
};
