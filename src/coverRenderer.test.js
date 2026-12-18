const test = require('node:test');
const assert = require('node:assert/strict');
const {
  sanitizeArtBriefForImageModel,
  buildCoverImagePrompt,
  buildTranslateCoverPrompt,
  buildFallbackArtBrief,
} = require('./coverRenderer');

test('sanitizeArtBriefForImageModel remove códigos HEX, CSS, medidas px, 2.5D e marcas vazadas', () => {
  const dirty = {
    backgroundAndAtmosphere:
      'Fundo escuro #0b0e11 com card rgba(255, 255, 255, 0.14), border-radius 16px radius e estilo 2.5D.',
    colorPaletteVisual: 'Acentos #f6465d, #0ecb81 e #fff em estilo Binance DESIGN.md.',
    typographyAndHighlight: 'Logo Kobalto Performance | Retail com fonte Inter.',
    heroVisualScene: 'Prisma translúcido moderno sem 2.5D nem #181a20.',
    composition: 'Margin 24px com 16px radius e shadow box-shadow.',
  };

  const clean = sanitizeArtBriefForImageModel(dirty);
  const combined = Object.values(clean).join(' ');

  assert.doesNotMatch(combined, /#[0-9a-fA-F]{3,6}\b/);
  assert.doesNotMatch(combined, /rgba?\s*\(/i);
  assert.doesNotMatch(combined, /\b\d+(?:\.\d+)?\s*(?:px|rem|em)\b/i);
  assert.doesNotMatch(combined, /\b(?:border-radius|radius)\b/i);
  assert.doesNotMatch(combined, /\b2\.5\s*d\b/i);
  assert.doesNotMatch(combined, /\bdesign\.md\b/i);
  assert.doesNotMatch(combined, /\b(?:kobalto|binance|retail|performance)\b/i);
  assert.match(clean.heroVisualScene, /Prisma translúcido moderno/);
});

test('buildCoverImagePrompt não vaza specs do DESIGN.md nem categoria/tema e preserva exatamente a headline', () => {
  const pollutedDesignMd = `
---
colors:
  canvas-dark: "#0b0e11"
  primary: "#fcd535"
  trading-up: "#0ecb81"
  danger: "#f6465d"
---
# Binance Glass Dark UI
- Card glassmorphism: rgba(255, 255, 255, 0.14), 16px radius, 2.5D elevation.
- Tokens: #f6465d, #0ecb81, #fcd535.
`;

  const prompt = buildCoverImagePrompt({
    title: 'Inadimplência no Natal: Proteja seu Caixa',
    category: 'Performance',
    theme: 'retail',
    designName: 'Binance Dark',
    lines: ['INADIMPLÊNCIA NO NATAL:', 'PROTEJA SEU CAIXA'],
    highlightIndex: 1,
    visualConcept: 'escultura minimalista de prisma dourado protegido por cúpula fosca',
    designMarkdown: pollutedDesignMd,
    language: 'pt',
  });

  assert.ok(prompt.includes('"INADIMPLÊNCIA NO NATAL:"'));
  assert.ok(prompt.includes('"PROTEJA SEU CAIXA"'));

  assert.doesNotMatch(prompt, /#[0-9a-fA-F]{3,6}\b/);
  assert.doesNotMatch(prompt, /rgba?\s*\(/i);
  assert.doesNotMatch(prompt, /\b\d+(?:\.\d+)?px\b/i);
  assert.doesNotMatch(prompt, /\bradius\b/i);
  assert.doesNotMatch(prompt, /\b2\.5\s*d\b/i);
  assert.doesNotMatch(prompt, /\b(?:kobalto|binance|performance|retail|design\.md)\b/i);
});

test('buildFallbackArtBrief descreve cores por nome visual sem códigos hexadecimais', () => {
  const brief = buildFallbackArtBrief({
    title: '13º na Conta Sexta: R$ 98 Bilhões Vão para o Consumo',
    lines: ['13º NA CONTA SEXTA:', 'R$ 98 BILHÕES', 'VÃO PARA O CONSUMO'],
    highlightIndex: 1,
    designMarkdown: `
---
colors:
  canvas: "#ffffff"
  primary: "#ff007a"
  accent: "#0071e3"
---`,
  });

  assert.match(brief.backgroundAndAtmosphere, /branco|off-white/i);
  assert.match(brief.colorPaletteVisual, /magenta/i);
  assert.match(brief.colorPaletteVisual, /azul/i);
  assert.doesNotMatch(JSON.stringify(brief), /#[0-9a-fA-F]{3,6}\b/);
});

test('buildCoverImagePrompt exige margem segura (safe area) e proíbe cubos abstratos', () => {
  const prompt = buildCoverImagePrompt({
    title: 'Nova taxa de 5% nas plataformas',
    lines: ['NOVA TAXA DE 5%', 'NAS PLATAFORMAS'],
    highlightIndex: 1,
    visualConcept: 'etiqueta fiscal estilizada sobre uma vitrine digital limpa',
    designMarkdown: '---\ncolors:\n  canvas: "#ffffff"\n  primary: "#0071e3"\n---',
    language: 'pt',
  });

  assert.match(prompt, /MARGEM INTERNA SEGURA/i);
  assert.match(prompt, /cubos, blocos ou prismas/i);
  assert.match(prompt, /dobras de canto de página/i);
});

test('buildTranslateCoverPrompt preserva arte original e especifica exatamente o texto em inglês', () => {
  const prompt = buildTranslateCoverPrompt({
    lines: ['NEW DIGITAL TAX', 'WILL RAISE YOUR', 'AD UNIT COSTS'],
    highlightIndex: 2,
    language: 'en',
  });

  assert.ok(prompt.includes('"NEW DIGITAL TAX"'));
  assert.ok(prompt.includes('"AD UNIT COSTS"'));
  assert.match(prompt, /PRESERVE exatamente o mesmo fundo/i);
  assert.match(prompt, /margem interna segura/i);
  assert.match(prompt, /NÃO deixe nenhum resquício do texto antigo/i);
});
