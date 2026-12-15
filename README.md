# kobalto-actions

Automação diária (GitHub Actions, 100% gratuita) que publica **2 artigos no Blog Kobalto** todo dia às **12:10 (Brasília)**, mesmo com o computador desligado.

## Como funciona

1. Lê por IMAP o e-mail de pautas do dia (assunto com "Pautas" e "Kobalto") no Gmail.
2. Conecta-se diretamente via `firebase-admin` (Service Accounts) ao Firebase do Blog e ao Storage Interno (`design-md/`) para consultar posts existentes e sortear 2 `DESIGN.MD`.
3. Usa a **Gemini API** (curadoria + redação individual por artigo de 950 a 1.300 palavras) com auditoria automática AEO/GEO (100/100) no padrão `kobalto-blog-writer`.
4. Gera a capa editorial 16:9 com o **Nano Banana 2 Lite (`gemini-3.1-flash-lite-image`)** seguindo a paleta/estilo do `DESIGN.MD` sorteado.
5. Converte para **WebP sem metadados** (`ffmpeg -map_metadata -1`), envia ao Firebase Storage do Blog e publica os 2 posts (`status: "published"`) no Firestore, visíveis no blog e no painel `interno.kobalto.co`.
6. Gera o **Kit LinkedIn diário (PT + EN)** no padrão `kobalto-linkedin-writer` (Company Page em PT + Perfil Pessoal em EN + 1º comentário com o link real), renderiza a **capa em inglês** no mesmo `DESIGN.MD` sorteado e envia tudo por **e-mail no Gmail** com as capas JPG 1200×675 sem metadados anexadas, pronto para copiar e postar.

## GitHub Secrets (Settings > Secrets and variables > Actions)

| Secret | O que é |
| :--- | :--- |
| `GEMINI_API_KEY` | Chave do Google AI Studio (com faturamento ativo para gerar capas com Nano Banana, ~US$ 0,033/capa) |
| `GMAIL_USER` | `lucas.lucenak@gmail.com` |
| `GMAIL_APP_PASSWORD` | Senha de App do Google (16 letras, sem espaços) |
| `FIREBASE_BLOG_SERVICE_ACCOUNT` | JSON da Service Account do projeto Firebase Blog (`kobalto-blog`) |
| `FIREBASE_INTERNAL_SERVICE_ACCOUNT` | JSON da Service Account do projeto Firebase Interno (`kobalto-time-tracker`) |

## Gerar a Senha de App do Gmail

1. Ative a verificação em duas etapas em <https://myaccount.google.com/security>.
2. Acesse <https://myaccount.google.com/apppasswords>, crie um app chamado `kobalto-actions` e copie a senha de 16 letras.
3. Confirme que o IMAP está ativo em Gmail > Configurações > Encaminhamento e POP/IMAP.

## Testar manualmente

`Actions` > `Daily Blog Posts (Kobalto)` > `Run workflow`. Marque `dry_run` para gerar tudo sem enviar capas nem publicar posts.

## Testar a capa localmente

```bash
npm install
npx playwright install chromium
npm run test:cover
```
