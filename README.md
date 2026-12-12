# kobalto-actions

Automação diária (GitHub Actions, 100% gratuita) que cria **2 rascunhos do Blog Kobalto** todo dia às **12:10 (Brasília)**, mesmo com o computador desligado.

## Como funciona

1. Lê por IMAP o e-mail de pautas do dia (assunto com "Pautas" e "Kobalto") no Gmail.
2. Faz login no Firebase Auth Interno e consulta a `api.kobalto.co` (posts existentes + 2 `DESIGN.MD` sorteados da pasta `design-md`).
3. Usa a **Gemini API** (com busca na web) para escolher as 2 melhores pautas inéditas e escrever os artigos no padrão `kobalto-blog-writer`.
4. Renderiza a capa 1200×675 (headline + ícone do tema, na paleta do `DESIGN.MD`) com Playwright.
5. Converte para **WebP sem metadados** (`ffmpeg -map_metadata -1`), envia ao Storage e cria os 2 posts como `draft` no painel `interno.kobalto.co`.

## GitHub Secrets (Settings > Secrets and variables > Actions)

| Secret | O que é |
| :--- | :--- |
| `GEMINI_API_KEY` | Chave gratuita do Google AI Studio |
| `GMAIL_USER` | `lucas.lucenak@gmail.com` |
| `GMAIL_APP_PASSWORD` | Senha de App do Google (16 letras, sem espaços) |
| `KOBALTO_ADMIN_EMAIL` | E-mail de login do `interno.kobalto.co` |
| `KOBALTO_ADMIN_PASSWORD` | Senha de login do `interno.kobalto.co` |
| `KOBALTO_FIREBASE_API_KEY` | `VITE_PUBLIC_FIREBASE_INTERNAL_API_KEY` (projeto interno) |

## Gerar a Senha de App do Gmail

1. Ative a verificação em duas etapas em <https://myaccount.google.com/security>.
2. Acesse <https://myaccount.google.com/apppasswords>, crie um app chamado `kobalto-actions` e copie a senha de 16 letras.
3. Confirme que o IMAP está ativo em Gmail > Configurações > Encaminhamento e POP/IMAP.

## Testar manualmente

`Actions` > `Daily Blog Drafts (Kobalto)` > `Run workflow`. Marque `dry_run` para gerar tudo sem enviar capas nem criar rascunhos.

## Testar a capa localmente

```bash
npm install
npx playwright install chromium
npm run test:cover
```
