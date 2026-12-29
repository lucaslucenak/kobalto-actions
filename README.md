# kobalto-actions

Automação diária (GitHub Actions) que publica **2 artigos no Blog Kobalto** (`https://kobalto.co/blog`) todo dia às **12:15 (Brasília)** via disparo pontual do Cloudflare Worker `kobalto-daily-blog-trigger` (`cron: '15 15 * * *'` UTC), mesmo com o computador desligado.

## Como funciona

1. **`src/gmailReader.js`:** Lê por IMAP o e-mail de pautas do dia (assunto com "Pautas" e "Kobalto") no Gmail.
2. **`src/kobaltoApi.js`:** Conecta-se via `firebase-admin` (Service Accounts) ao Firebase do Blog (`kobalto-blog`) e ao Storage Interno (`kobalto-time-tracker` / `design-md/`) para consultar posts existentes e sortear 2 `DESIGN.MD`.
3. **`src/geminiWriter.js`:** Executa curadoria das 2 melhores pautas e redige artigos de 950 a 1.300 palavras no padrão `kobalto-blog-writer` com auditoria automática AEO/GEO (`auditArticleQuality`) e conceito visual editorial (`coverVisualConcept`).
4. **`src/coverRenderer.js` (Pipeline em 2 Etapas + Sanitizador):**
   - **Etapa 1 — Diretor de Arte (`buildArtDirectionBrief`):** LLM de texto lê o `DESIGN.MD` completo e traduz cores, materiais e atmosfera para linguagem puramente visual (com fallback determinístico `buildFallbackArtBrief` caso falhe).
   - **Sanitizador (`sanitizeArtBriefForImageModel`):** bloqueia vazamento de `#HEX`, `rgba(...)`, `px`, `radius`, `2.5D`, `DESIGN.md` e metadados antes da geração de imagem.
   - **Etapa 2 — Imagem (`gemini-3-pro-image-preview` padrão — Nano Banana Pro, fallback `gemini-3.1-flash-image-preview` / `gemini-3.1-flash-image`):** gera a capa 16:9 sob contrato fechado permitindo exclusivamente as linhas da headline.
5. **`ffmpeg` + Publicação:** Converte para **WebP 1200×675 sem metadados** (`-map_metadata -1`), envia ao Storage do Blog e publica os 2 posts (`status: "published"`), com URLs canônicas em `https://kobalto.co/blog/posts/...`.
6. **`src/linkedinWriter.js` & `src/linkedinMailer.js`:** Gera o **Kit LinkedIn diário (PT + EN)**, renderiza a capa em inglês no mesmo `DESIGN.MD` e envia por Gmail.

## GitHub Secrets (Settings > Secrets and variables > Actions)

| Secret | O que é |
| :--- | :--- |
| `GEMINI_API_KEY` | Chave do Google AI Studio (com faturamento ativo para gerar capas, ~US$ 0,134/capa no `gemini-3-pro-image-preview`) |
| `GMAIL_USER` | E-mail remetente/leitor de pautas |
| `GMAIL_APP_PASSWORD` | Senha de App do Google (16 letras, sem espaços) |
| `FIREBASE_BLOG_SERVICE_ACCOUNT` | JSON da Service Account do projeto Firebase Blog (`kobalto-blog`) |
| `FIREBASE_INTERNAL_SERVICE_ACCOUNT` | JSON da Service Account do projeto Firebase Interno (`kobalto-time-tracker`) |

## Testes & Execução Local

```bash
npm install
node --test src/coverRenderer.test.js   # Valida sanitizador anti-vazamento e prompt das capas
npm run test:cover                      # Gera capa de teste em HTML/Playwright + WebP
```

## Execução Manual no GitHub

`Actions` > `Daily Blog Posts (Kobalto)` > `Run workflow`. Marque `dry_run` para testar o pipeline sem enviar capas nem publicar posts.
