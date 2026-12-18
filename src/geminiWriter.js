const THEMES = ['whatsapp', 'pix', 'instagram', 'google', 'ecommerce', 'ai', 'retail'];

const SYSTEM_RULES = `
Você é o redator sênior oficial do blog da agência Kobalto (kobalto.co/blog).
PÚBLICO: donos de negócios, lojistas, e-commerces, clínicas, restaurantes, prestadores de serviço e diretores comerciais no Brasil. NUNCA escreva para outros profissionais de marketing ou agências.

REGRAS EDITORIAIS E ANTI-IA (inegociáveis):
- Tom direto, cirúrgico, opinativo e prático. Frases curtas e parágrafos objetivos (2 a 4 linhas cada).
- Foco obsessivo em margem, caixa, vendas, atendimento e perda de receita se não agir.
- Traduza qualquer sigla ou jargão (CPA, LTV, CAC, API, txid, ROI, CRM, SEO, etc.) para dinheiro, tempo ou vendas na mesma frase.
- PROIBIDO: travessão (—), "mergulhar", "crucial", "vital", "robusto", "alavancar", "impulsionar", "revolucionário", "divisor de águas", "cenário em constante evolução", "é importante notar", "vale ressaltar", "em um mundo onde", "em suma", "por fim".
- PROIBIDO inventar estatísticas, pesquisas ou notícias: todo dado de mercado citado deve vir exclusivamente da pauta. Quando criar uma conta de exemplo na ponta do lápis ("simulando um faturamento de R$ X..."), deixe explícito no texto que é uma simulação ilustrativa.
`;

function decodeBasicEntities(text) {
  return String(text || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripHtmlTags(html) {
  if (!html) return '';
  return decodeBasicEntities(String(html).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function auditArticleQuality(article) {
  const html = String(article?.contentHtml || article?.content || '');
  const plainText = stripHtmlTags(html);
  const words = plainText ? plainText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const issues = [];

  // 1. Parágrafo de resposta direta (35 a 85 palavras nos primeiros 35% dos <p>) - 25 pts
  const paragraphMatches = Array.from(html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi))
    .map((m) => stripHtmlTags(m[1] || ''))
    .filter((p) => p.length > 0);
  const introSliceLimit = Math.max(1, Math.ceil(paragraphMatches.length * 0.35));
  const introParagraphs = paragraphMatches.slice(0, introSliceLimit);
  const hasDirectAnswer = introParagraphs.some((p) => {
    const wc = p.split(/\s+/).filter(Boolean).length;
    return wc >= 35 && wc <= 85;
  });
  if (!hasDirectAnswer) {
    issues.push(
      'Inclua no 1º parágrafo uma resposta direta AEO com exatamente 45 a 75 palavras respondendo à pergunta principal do título.',
    );
  }

  // 2. Pelo menos 3 subtítulos H2/H3, sendo ao menos 1 em formato de pergunta (?) - 20 pts
  const allHeadings = Array.from(html.matchAll(/<h([23])\b[^>]*>([\s\S]*?)<\/h\1>/gi))
    .map((m) => stripHtmlTags(m[2] || ''))
    .filter(Boolean);
  const hasQuestionHeading = allHeadings.some((h) => h.includes('?'));
  const headingsPassed = allHeadings.length >= 3 && hasQuestionHeading;
  if (!headingsPassed) {
    issues.push(
      'Use ao menos 4 subtítulos <h2>/<h3>, garantindo que pelo menos 2 sejam perguntas diretas com ponto de interrogação (?).',
    );
  }

  // 3. Presença de <table> comparativa E lista estruturada <ul>/<ol> - 20 pts
  const hasTable = /<table\b/i.test(html);
  const hasList = /<(ul|ol)\b/i.test(html);
  const structuredPassed = hasTable && hasList;
  if (!hasTable) {
    issues.push('Adicione uma tabela comparativa HTML completa (<table><thead>...<tbody>...) útil para o empresário.');
  }
  if (!hasList) {
    issues.push('Adicione pelo menos uma lista prática estruturada (<ul> ou <ol>) com ações concretas.');
  }

  // 4. Pelo menos 3 dados numéricos concretos com unidade - 20 pts
  const metricMatches = plainText.match(
    /(\d+(?:[.,]\d+)?\s*(?:%|x\b|dias?|meses|anos|h\b|horas?|ms\b|s\b|k\b|mil|milh(?:ão|ões)|bilh(?:ão|ões))|(?:R\$|US\$|\$)\s*\d+)/gi,
  );
  const metricsCount = metricMatches?.length || 0;
  const concreteDataPassed = metricsCount >= 3;
  if (!concreteDataPassed) {
    issues.push(
      'Inclua ao menos 3 dados numéricos concretos com unidade (%, R$, dias, meses, bilhões, etc.) entre dados da pauta e uma simulação financeira em R$.',
    );
  }

  // 5. Seção Perguntas Frequentes / FAQ com pelo menos 3 perguntas (?) - 15 pts
  const hasFaqHeading = /(?:perguntas\s+frequentes|\bfaq\b|d[uú]vidas\s+comuns|d[uú]vidas\s+frequentes)/i.test(
    plainText,
  );
  const questionMarkCount = (plainText.match(/\?/g) || []).length;
  const faqPassed = hasFaqHeading && questionMarkCount >= 3;
  if (!faqPassed) {
    issues.push(
      'Adicione ao final a seção <h2>Perguntas Frequentes (FAQ)</h2> com 4 perguntas reais em <h3> (terminadas com ?) e respostas curtas em <p>.',
    );
  }

  // 6. Profundidade mínima do artigo (alvo 950-1300 palavras, piso 800)
  if (wordCount < 800) {
    issues.push(
      `O texto está curto (${wordCount} palavras). Expanda com explicações práticas, simulação financeira em R$, tabela comparativa e plano de ação semanal até atingir entre 950 e 1.300 palavras úteis.`,
    );
  }

  const score =
    (hasDirectAnswer ? 25 : 0) +
    (headingsPassed ? 20 : allHeadings.length >= 2 ? 10 : 0) +
    (structuredPassed ? 20 : hasTable || hasList ? 10 : 0) +
    (concreteDataPassed ? 20 : metricsCount >= 1 ? 10 : 0) +
    (faqPassed ? 15 : 0);

  return {
    score: Math.min(100, score),
    wordCount,
    issues,
  };
}

function extractJson(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();

  try {
    return JSON.parse(candidate);
  } catch {
    const objStart = candidate.indexOf('{');
    const arrStart = candidate.indexOf('[');
    const useObject = objStart !== -1 && (arrStart === -1 || objStart < arrStart);
    const start = useObject ? objStart : arrStart;
    const end = useObject ? candidate.lastIndexOf('}') : candidate.lastIndexOf(']');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error('Resposta do Gemini sem JSON válido.');
    }
    return JSON.parse(candidate.slice(start, end + 1));
  }
}

async function callGeminiJson(prompt, { temperature = 0.6, maxOutputTokens = 8192 } = {}) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada.');

  const envModel = (process.env.GEMINI_MODEL || '').trim();
  const models = Array.from(
    new Set([envModel, 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'].filter(Boolean)),
  );

  const enableSearch = String(process.env.GEMINI_ENABLE_SEARCH || 'false').toLowerCase() === 'true';

  const requestBody = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: enableSearch
      ? { temperature, maxOutputTokens }
      : { temperature, maxOutputTokens, responseMimeType: 'application/json' },
  };
  if (enableSearch) {
    requestBody.tools = [{ google_search: {} }];
  }

  let lastError;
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
          const err = new Error(`Gemini HTTP ${res.status} (${model}): ${JSON.stringify(body.error || body)}`);
          err.status = res.status;
          throw err;
        }
        const candidate = body.candidates?.[0];
        if (candidate?.finishReason === 'MAX_TOKENS') {
          throw new Error(`Resposta do Gemini (${model}) truncada em MAX_TOKENS.`);
        }
        const text = (candidate?.content?.parts || []).map((p) => p.text || '').join('');
        const parsed = extractJson(text);
        return { data: parsed, model };
      } catch (err) {
        lastError = err;
        console.warn(`[gemini] ${model} tentativa ${attempt} falhou: ${err.message}`);
        if (err.status === 404) {
          break;
        }
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 10000 * attempt));
        }
      }
    }
  }
  throw lastError;
}

function formatExistingPosts(existingPosts) {
  return (existingPosts || [])
    .filter((p) => p.slug)
    .map((p) => `- ${p.title} | https://kobalto.co/blog/posts/${p.slug}`)
    .join('\n');
}

async function selectTopTwoPautas(pautasText, existingPosts) {
  const prompt = `
Você é o editor-chefe do blog da Kobalto (kobalto.co/blog).
Leia o e-mail de pautas abaixo e selecione EXATAMENTE as 2 melhores pautas para empresários brasileiros que NÃO repitam temas dos artigos já publicados.

POSTS JÁ PUBLICADOS (evite repetir tema):
${formatExistingPosts(existingPosts) || '(nenhum)'}

E-MAIL DE PAUTAS DO DIA:
"""
${pautasText}
"""

Não copie o texto das pautas no JSON: devolva apenas os identificadores leves das 2 pautas escolhidas.

RESPONDA APENAS com um JSON válido no formato de objeto:
{
  "selected": [
    {
      "pautaNumber": 1,
      "topicTitle": "Título/tema central da pauta 1",
      "targetKeyword": "palavra-chave principal de busca no Google para empresários",
      "category": "uma de: Notícias, Performance, Relacionamento, Black Friday, TikTok"
    },
    {
      "pautaNumber": 2,
      "topicTitle": "Título/tema central da pauta 2",
      "targetKeyword": "...",
      "category": "..."
    }
  ]
}
`;

  const { data, model } = await callGeminiJson(prompt, { temperature: 0.3, maxOutputTokens: 2048 });
  const list = Array.isArray(data) ? data : data?.selected;
  if (!Array.isArray(list) || list.length < 2) {
    throw new Error('Curadoria de pautas não retornou 2 itens válidos.');
  }
  console.log(`[gemini] curadoria concluída usando ${model}`);
  return list.slice(0, 2);
}

function buildArticlePrompt(pauta, pautasText, existingPosts) {
  const pautaRef = pauta.pautaNumber ? `Pauta #${pauta.pautaNumber} — ${pauta.topicTitle}` : pauta.topicTitle;
  return `${SYSTEM_RULES}

POSTS EXISTENTES NO BLOG (use de 1 a 3 links reais desta lista como links internos em texto âncora natural):
${formatExistingPosts(existingPosts) || '(nenhum)'}

PAUTA SELECIONADA PARA ESTE ARTIGO:
- Referência no e-mail: ${pautaRef}
- Palavra-chave alvo (SEO): ${pauta.targetKeyword}
- Categoria sugerida: ${pauta.category}

E-MAIL COMPLETO DE PAUTAS DO DIA (localize a pauta selecionada acima e extraia INTEGRALMENTE todos os fatos, números, datas, cenários, dúvidas e fontes dela):
"""
${pautasText}
"""

ESPECIFICAÇÕES OBRIGATÓRIAS DO ARTIGO (SEO + AIO + GEO):
1. EXTENSÃO E PROFUNDIDADE: escreva entre **950 e 1.300 palavras** densas, práticas e sem enrolação. Não entregue artigo curto.
2. ABERTURA AEO (1º parágrafo <p>): responda diretamente à pergunta/tema do título em **45 a 75 palavras**, já citando o impacto principal no negócio e o dado mais forte da pauta, de forma clara para ser extraída por Google AI Overviews, ChatGPT e Perplexity.
3. ESTRUTURA DE CABEÇALHOS (4 a 6 subtítulos <h2>/<h3>):
   - Pelo menos **2 subtítulos em formato de pergunta** (terminando com ?).
   - Cubra obrigatoriamente:
     a) O que mudou na prática e os números com atribuição explícita de fonte (E-E-A-T/GEO, ex.: "Segundo levantamento de...").
     b) Uma **tabela comparativa HTML** (<table><thead><tr>...</tr></thead><tbody>...</tbody></table>) mostrando cenários práticos, impacto ou comparação antes/depois para loja física, e-commerce e venda no WhatsApp/Instagram.
     c) **Conta na ponta do lápis**: uma simulação numérica ilustrativa em R$ (deixando claro que é uma simulação) mostrando como a mudança afeta margem, ticket ou custo de aquisição de um negócio real.
     d) **Plano de ação para esta semana**: lista prática (<ul> ou <ol>) com passos concretos de marketing, oferta ou atendimento comercial.
     e) Encerramento direto com gancho estratégico da Kobalto (sem usar "Conclusão" no título).
     f) Seção final <h2>Perguntas Frequentes (FAQ)</h2> com **4 perguntas reais em <h3>** (terminadas com ?) e respostas curtas e objetivas em <p> (30 a 60 palavras cada).
4. HTML LIMPO: use apenas <p>, <h2>, <h3>, <ul>, <ol>, <li>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <strong>, <blockquote>, <a>. NÃO inclua <h1>.
5. METADADOS E CAPA:
   - "title": até 60 caracteres, contendo ou alinhado à palavra-chave alvo.
   - "slug": kebab-case sem acentos.
   - "excerpt": meta description persuasiva com 140 a 155 caracteres.
   - "category": exatamente uma de: Notícias, Performance, Relacionamento, Black Friday, TikTok.
   - "tags": 4 a 6 tags curtas relevantes.
   - "coverHeadlineLines": 3 ou 4 linhas curtas em CAIXA ALTA (português correto com acentos, derivadas do título).
   - "coverHighlightIndex": índice base 0 da linha em destaque.
   - "coverTheme": exatamente um de: ${THEMES.join(', ')}.
   - "coverVisualConcept": 1 frase curta descrevendo 1 objeto ou cena concreta e imediatamente reconhecível ligada diretamente ao assunto do artigo (ex.: "lupa minimalista sobre um card de busca patrocinada sem texto", "etiqueta de imposto estilizada sobre uma vitrine digital", "escudo de proteção ao lado de um carrinho de compras limpo"). PROIBIDO sugerir cubos/prismas abstratos genéricos, pilhas de notas de dinheiro/Real, calculadoras, boletos/comprovantes de papel, sacolinhas de compra genéricas, calendários, gráficos com números ou smartphones genéricos.

RESPONDA APENAS com 1 objeto JSON válido:
{"title","slug","excerpt","category","tags":[...],"contentHtml","coverHeadlineLines":[...],"coverHighlightIndex":1,"coverTheme":"...","coverVisualConcept":"..."}
`;
}

function buildExpansionPrompt(article, pauta, pautasText, existingPosts, audit) {
  const pautaRef = pauta.pautaNumber ? `Pauta #${pauta.pautaNumber} — ${pauta.topicTitle}` : pauta.topicTitle;
  return `${SYSTEM_RULES}

POSTS EXISTENTES (para links internos válidos):
${formatExistingPosts(existingPosts) || '(nenhum)'}

PAUTA SELECIONADA (${pautaRef}) NO E-MAIL ORIGINAL (não invente estatísticas fora dela):
"""
${pautasText}
"""

RASCUNHO ATUAL (nota AEO/GEO: ${audit.score}/100 | palavras: ${audit.wordCount}):
- title: ${article.title}
- slug: ${article.slug}
- excerpt: ${article.excerpt}
- category: ${article.category}
- contentHtml:
${article.contentHtml}

PROBLEMAS DETECTADOS NA AUDITORIA AUTOMÁTICA QUE DEVEM SER 100% RESOLVIDOS:
${audit.issues.map((issue, idx) => `${idx + 1}. ${issue}`).join('\n')}

REESCREVA E ENRIQUEÇA o artigo preservando o tema, a linha editorial e os fatos da pauta selecionada, corrigindo TODOS os pontos acima e garantindo:
- Entre 950 e 1.300 palavras úteis (sem enchimento de linguiça).
- 1º parágrafo <p> entre 45 e 75 palavras respondendo diretamente ao título.
- Pelo menos 4 subtítulos <h2>/<h3>, com pelo menos 2 perguntas terminadas em ?.
- Tabela comparativa HTML (<table><thead>...<tbody>...) + lista prática (<ul>/<ol>).
- Dados numéricos reais da pauta + 1 simulação financeira ilustrativa em R$.
- <h2>Perguntas Frequentes (FAQ)</h2> com 4 perguntas em <h3> terminadas em ?.
- Inclua também "coverVisualConcept": 1 frase curta descrevendo 1 objeto ou cena concreta e imediatamente reconhecível ligada ao tema do artigo, sem texto dentro do objeto (proibido cubos/prismas abstratos genéricos, notas de dinheiro empilhadas, calculadoras, boletos, sacolinhas genéricas, calendários ou smartphones genéricos).

RESPONDA APENAS com 1 objeto JSON válido completo:
{"title","slug","excerpt","category","tags":[...],"contentHtml","coverHeadlineLines":[...],"coverHighlightIndex":1,"coverTheme":"...","coverVisualConcept":"..."}
`;
}

async function writeSingleArticle(pauta, pautasText, existingPosts) {
  const { data, model } = await callGeminiJson(buildArticlePrompt(pauta, pautasText, existingPosts), {
    temperature: 0.65,
    maxOutputTokens: 8192,
  });

  let article = sanitizeArticle(data);
  let audit = auditArticleQuality(article);
  console.log(`[gemini] "${article.title}" (${model}) -> score=${audit.score}/100 | palavras=${audit.wordCount}`);

  if (audit.score < 100 || audit.wordCount < 800) {
    console.log(
      `[gemini] acionando expansão/revisão automática (${audit.issues.length} ajuste(s)): ${audit.issues.join(' | ')}`,
    );
    const { data: refinedRaw, model: refinedModel } = await callGeminiJson(
      buildExpansionPrompt(article, pauta, pautasText, existingPosts, audit),
      { temperature: 0.55, maxOutputTokens: 8192 },
    );
    const refined = sanitizeArticle(refinedRaw);
    const refinedAudit = auditArticleQuality(refined);
    console.log(
      `[gemini] pós-revisão "${refined.title}" (${refinedModel}) -> score=${refinedAudit.score}/100 | palavras=${refinedAudit.wordCount}`,
    );

    if (
      refinedAudit.score > audit.score ||
      (refinedAudit.score === audit.score && refinedAudit.wordCount > audit.wordCount)
    ) {
      article = refined;
      audit = refinedAudit;
    }
  }

  return article;
}

async function writeArticles(pautasText, existingPosts) {
  const selectedPautas = await selectTopTwoPautas(pautasText, existingPosts);
  const articles = [];
  for (const pauta of selectedPautas) {
    const article = await writeSingleArticle(pauta, pautasText, existingPosts);
    articles.push(article);
  }
  return articles;
}

function sanitizeArticle(a) {
  const clean = (s) => String(s || '').replace(/\u2014/g, ',');
  const title = clean(a?.title).trim();
  const parsedLines = (Array.isArray(a?.coverHeadlineLines) ? a.coverHeadlineLines : [])
    .map((l) => String(l || '').toUpperCase().trim())
    .filter(Boolean)
    .slice(0, 4);
  return {
    title,
    slug: String(a?.slug || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, ''),
    excerpt: clean(a?.excerpt).trim(),
    category: a?.category || 'Notícias',
    tags: Array.isArray(a?.tags) ? a.tags : [],
    contentHtml: clean(a?.contentHtml),
    coverHeadlineLines: parsedLines.length > 0 ? parsedLines : [title.toUpperCase() || 'KOBALTO'],
    coverHighlightIndex: Number.isInteger(a?.coverHighlightIndex) ? a.coverHighlightIndex : 1,
    coverTheme: THEMES.includes(a?.coverTheme) ? a.coverTheme : 'retail',
    coverVisualConcept: clean(a?.coverVisualConcept).trim(),
  };
}

module.exports = { writeArticles, auditArticleQuality, callGeminiJson };
