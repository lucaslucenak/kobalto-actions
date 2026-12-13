const THEMES = ['whatsapp', 'pix', 'instagram', 'google', 'ecommerce', 'ai', 'retail'];

const SYSTEM_RULES = `
Você é o redator oficial do blog da agência Kobalto (blog.kobalto.co).
PÚBLICO: donos de negócios, lojistas, e-commerces, clínicas, restaurantes e diretores comerciais no Brasil. NUNCA escreva para outros profissionais de marketing.
REGRAS DE ESCRITA (inegociáveis):
- Tom direto, cirúrgico e prático. Frases curtas. Foco em faturamento, margem, clientes e atendimento.
- Traduza qualquer jargão (CPA, LTV, CAC, API, txid, etc.) para dinheiro, tempo ou vendas na mesma frase.
- Estrutura: abertura AEO de 40 a 60 palavras respondendo o tema; seções H2/H3 (<h2>, <h3>); listas (<ul>/<ol>); negrito com <strong>; links internos reais no formato https://blog.kobalto.co/posts/<slug> apenas para posts da lista "POSTS EXISTENTES"; encerramento com um "punch" final sem usar o título "Conclusão"; seção final <h2>Perguntas Frequentes (FAQ)</h2> com 3 a 5 perguntas em <h3> e respostas curtas em <p>.
- PROIBIDO: travessão (—), as palavras "mergulhar", "crucial", "vital", "robusto", "alavancar", "impulsionar", "revolucionário", "divisor de águas", "cenário em constante evolução", "é importante notar", "vale ressaltar", "em um mundo onde".
- Title Tag (title) com no máximo 60 caracteres. excerpt (meta description) com 140 a 155 caracteres.
- contentHtml: HTML semântico limpo (p, h2, h3, ul, ol, li, strong, blockquote, a). NÃO inclua <h1> nem metadados dentro do HTML.
- Não invente dados: use exclusivamente os fatos, números, datas e fontes trazidos no e-mail de pautas.
`;

function buildPrompt(pautasText, existingPosts) {
  const existing = existingPosts
    .filter((p) => p.slug)
    .map((p) => `- ${p.title} | https://blog.kobalto.co/posts/${p.slug}`)
    .join('\n');

  return `${SYSTEM_RULES}

POSTS EXISTENTES (evite repetir tema; use como links internos):
${existing || '(nenhum)'}

E-MAIL DE PAUTAS DO DIA:
"""
${pautasText}
"""

TAREFA:
1. Escolha as 2 MELHORES pautas do e-mail que NÃO repetem temas já publicados e têm maior impacto para empresários brasileiros.
2. Use os fatos, números, datas e fontes da própria pauta (sem inventar estatísticas).
3. Escreva os 2 artigos completos.
4. Para cada artigo, defina a capa: "coverHeadlineLines" (3 ou 4 linhas curtas em CAIXA ALTA, português correto com acentos, derivadas do título), "coverHighlightIndex" (índice base 0 da linha que ficará em destaque) e "coverTheme" (um de: ${THEMES.join(', ')}).

RESPONDA APENAS com um array JSON válido (sem texto antes/depois) com exatamente 2 objetos:
[{"title","slug","excerpt","category","tags":[...],"contentHtml","coverHeadlineLines":[...],"coverHighlightIndex":0,"coverTheme":"..."}]
"category" deve ser uma de: Notícias, Performance, Relacionamento, Black Friday, TikTok.`;
}

function extractJson(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('[');
  const end = candidate.lastIndexOf(']');
  if (start === -1 || end === -1) throw new Error('Resposta do Gemini sem array JSON.');
  return JSON.parse(candidate.slice(start, end + 1));
}

async function writeArticles(pautasText, existingPosts) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada.');

  const envModel = (process.env.GEMINI_MODEL || '').trim();
  const models = Array.from(
    new Set([envModel, 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'].filter(Boolean)),
  );

  const enableSearch = String(process.env.GEMINI_ENABLE_SEARCH || 'false').toLowerCase() === 'true';

  const requestBody = {
    contents: [{ role: 'user', parts: [{ text: buildPrompt(pautasText, existingPosts) }] }],
    generationConfig: enableSearch
      ? { temperature: 0.6 }
      : { temperature: 0.6, responseMimeType: 'application/json' },
  };
  if (enableSearch) {
    requestBody.tools = [{ google_search: {} }];
  }

  let lastError;
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });
        const body = await res.json();
        if (!res.ok) {
          const err = new Error(`Gemini HTTP ${res.status} (${model}): ${JSON.stringify(body.error || body)}`);
          err.status = res.status;
          throw err;
        }
        const text = (body.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
        const articles = extractJson(text);
        if (!Array.isArray(articles) || articles.length < 2) throw new Error('Gemini retornou menos de 2 artigos.');
        console.log(`[gemini] artigos gerados com sucesso usando ${model}`);
        return articles.slice(0, 2).map(sanitizeArticle);
      } catch (err) {
        lastError = err;
        console.warn(`[gemini] ${model} tentativa ${attempt} falhou: ${err.message}`);
        if (err.status === 404) {
          break;
        }
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 10000));
        }
      }
    }
  }
  throw lastError;
}

function sanitizeArticle(a) {
  const clean = (s) => String(s || '').replace(/\u2014/g, ',');
  return {
    title: clean(a.title).trim(),
    slug: String(a.slug || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, ''),
    excerpt: clean(a.excerpt).trim(),
    category: a.category || 'Notícias',
    tags: Array.isArray(a.tags) ? a.tags : [],
    contentHtml: clean(a.contentHtml),
    coverHeadlineLines: (Array.isArray(a.coverHeadlineLines) ? a.coverHeadlineLines : [a.title])
      .map((l) => String(l).toUpperCase().trim())
      .slice(0, 4),
    coverHighlightIndex: Number.isInteger(a.coverHighlightIndex) ? a.coverHighlightIndex : 1,
    coverTheme: THEMES.includes(a.coverTheme) ? a.coverTheme : 'retail',
  };
}

module.exports = { writeArticles };
