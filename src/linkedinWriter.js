const { callGeminiJson } = require('./geminiWriter');

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripUrls(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\bwww\.\S+/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function injectLink(commentText, postUrl) {
  const base = String(commentText || '').trim();
  if (!postUrl) return base;
  if (/\[LINK\]/i.test(base)) {
    return base.replace(/\[LINK\]/gi, postUrl);
  }
  return base ? `${base}\n\n${postUrl}` : postUrl;
}

function buildLinkedinPrompt(article) {
  const plainBody = stripHtml(article.contentHtml).slice(0, 6500);

  return `Você é especialista em LinkedIn Growth e Content Strategy para a agência Kobalto e para o perfil pessoal de Lucas Lucena.
Adapte o artigo abaixo para 2 postagens nativas independentes e localizadas (NUNCA tradução literal, NUNCA misture idiomas).

ARTIGO ORIGINAL:
- Título: ${article.title}
- Categoria: ${article.category}
- Resumo: ${article.excerpt}
- Conteúdo:
"""
${plainBody}
"""

REGRAS DO ALGORITMO DO LINKEDIN (obrigatórias nas 2 versões):
1. GANCHO (2 primeiras linhas): até 210 caracteres no total. Crie um loop de curiosidade forte (quebra de senso comum, dor financeira ou dado cru) sem entregar tudo logo na abertura.
2. TAMANHO E FORMATAÇÃO (Dwell Time): 1.200 a 1.500 caracteres cada post. Parágrafos de no máximo 1 a 2 linhas, com linhas em branco entre blocos. Use lista estruturada (•, → ou 1., 2., 3.).
3. OTIMIZAÇÃO PARA SALVAMENTOS (Saves): entregue um checklist auditável, regra de decisão ou passo a passo prático completo no próprio feed.
4. ZERO LINKS NO CORPO: NUNCA coloque URL (http, https, www, domínio) em enPost ou ptPost. O link vai apenas no Primeiro Comentário com o placeholder [LINK].
5. HASHTAGS: apenas 2 a 3 hashtags específicas no final (nada de tags genéricas).
6. CTA QUALIFICADO: termine com uma pergunta estratégica ou técnica específica que gere comentários reais (nunca "curta e compartilhe").
7. PONTUAÇÃO: evite travessão (—). Use frases curtas e quebras limpas.

PERFIL 1 — VERSÃO EM INGLÊS ("enPost" + "enFirstComment" — Perfil Pessoal: Lucas Lucena):
- Público: Recrutadores, Performance Marketing Managers, Heads of Growth, fundadores de agências e decisores na Austrália (Brisbane/QLD) e mercado global.
- Voz: 1ª pessoa do singular ("I", "my"), como Performance Marketing Specialist & Media Buyer com background em Ciência da Computação e ex-Backend Developer.
- Vocabulário global natural: Paid Media, Paid Search/PPC, Paid Social, ROAS, CPA/CPL, Full-Funnel Tracking, Server-Side Tracking, CRO, Creative Testing. NUNCA use "paid traffic".
- PROIBIDO (EN): "delve", "dive in", "crucial", "vital", "robust", "game-changer", "ever-evolving landscape", "marketing landscape", "leverage", "skyrocket", "unlock", "it's important to note", "in today's fast-paced world", "I'm thrilled to announce", "I'm excited to share".

PERFIL 2 — VERSÃO EM PORTUGUÊS ("ptPost" + "ptFirstComment" — Company Page: Kobalto):
- Público: Empresários, diretores comerciais e decisores de empresas e e-commerces no Brasil.
- Voz: 1ª pessoa do plural ("Nós", "Na Kobalto", "Aqui na agência").
- Foco em lucro líquido, margem, caixa, CAC, LTV, tracking e vendas sem desperdício.
- PROIBIDO (PT): "mergulhar", "crucial", "vital", "robusto", "cenário em constante evolução", "paisagem do marketing", "alavancar", "impulsionar", "revolucionário", "divisor de águas", "é importante notar", "em um mundo onde", "vale ressaltar", "não é segredo para ninguém".

CAPA EM INGLÊS:
- "enCoverHeadlineLines": 3 ou 4 linhas curtas em CAIXA ALTA em INGLÊS (máximo 4 palavras por linha, ortografia perfeita, impacto editorial forte ligado ao tema do post em inglês).
- "enCoverHighlightIndex": índice base 0 da linha em destaque na capa em inglês.

RESPONDA APENAS com 1 objeto JSON válido:
{
  "enPost": "...",
  "enFirstComment": "texto curto contextualizando o clique + [LINK]",
  "ptPost": "...",
  "ptFirstComment": "texto curto contextualizando o clique + [LINK]",
  "enCoverHeadlineLines": ["...", "...", "..."],
  "enCoverHighlightIndex": 1
}`;
}

async function generateLinkedinKitForArticle(article, postUrl) {
  const { data, model } = await callGeminiJson(buildLinkedinPrompt(article), {
    temperature: 0.6,
    maxOutputTokens: 4096,
  });

  const cleanDash = (s) => String(s || '').replace(/\u2014/g, ',');
  const enPost = stripUrls(cleanDash(data?.enPost));
  const ptPost = stripUrls(cleanDash(data?.ptPost));

  if (!enPost || !ptPost) {
    throw new Error(`Kit LinkedIn incompleto para "${article.title}".`);
  }

  const parsedLines = (Array.isArray(data?.enCoverHeadlineLines) ? data.enCoverHeadlineLines : [])
    .map((l) => String(l || '').toUpperCase().trim())
    .filter(Boolean)
    .slice(0, 4);

  const fallbackLines = [String(article.title || 'KOBALTO INSIGHTS').toUpperCase().trim()];

  console.log(`[linkedin] kit PT+EN gerado para "${article.slug}" usando ${model}`);

  return {
    enPost,
    enFirstComment: injectLink(cleanDash(data?.enFirstComment || 'Read the full breakdown here: [LINK]'), postUrl),
    ptPost,
    ptFirstComment: injectLink(cleanDash(data?.ptFirstComment || 'Leia o artigo completo no blog da Kobalto: [LINK]'), postUrl),
    enCoverHeadlineLines: parsedLines.length > 0 ? parsedLines : fallbackLines,
    enCoverHighlightIndex: Number.isInteger(data?.enCoverHighlightIndex) ? data.enCoverHighlightIndex : 1,
  };
}

module.exports = { generateLinkedinKitForArticle };
