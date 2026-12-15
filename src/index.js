const { readLatestPautasEmail } = require('./gmailReader');
const api = require('./kobaltoApi');
const { writeArticles } = require('./geminiWriter');
const { renderCover } = require('./coverRenderer');

const DRY_RUN = String(process.env.DRY_RUN || 'false').toLowerCase() === 'true';

async function main() {
  console.log(`[kobalto-actions] Iniciando (dry_run=${DRY_RUN})`);

  const email = await readLatestPautasEmail();
  if (!email) {
    console.log('Nenhum e-mail de pautas encontrado nas últimas 48h. Encerrando sem publicar posts.');
    return;
  }
  console.log(`E-mail de pautas encontrado: "${email.subject}" (${email.date})`);

  api.initFirebase();
  const [existing, designs] = await Promise.all([api.getExistingPosts(), api.getRandomDesigns(2)]);
  console.log(`Posts existentes: ${existing.length} | DESIGN.MD sorteados: ${designs.map((d) => d.name).join(', ')}`);

  const articles = await writeArticles(email.text, existing);
  const existingSlugs = new Set(existing.map((p) => p.slug));

  const results = [];
  for (let i = 0; i < articles.length; i++) {
    const art = articles[i];
    const design = designs[i % designs.length];
    if (existingSlugs.has(art.slug)) art.slug = `${art.slug}-${new Date().toISOString().slice(0, 10)}`;

    console.log(`\n[${i + 1}/2] ${art.title} (${art.slug}) | design=${design.name} | tema=${art.coverTheme}`);

    const cover = await renderCover({
      title: art.title,
      category: art.category,
      lines: art.coverHeadlineLines,
      highlightIndex: art.coverHighlightIndex,
      theme: art.coverTheme,
      designName: design.name,
      designMarkdown: design.content,
    });
    console.log(`Capa gerada (${cover.model || 'html'}): ${cover.path}`);

    if (DRY_RUN) {
      console.log('DRY_RUN: pulando upload e publicação do post.');
      results.push({ title: art.title, slug: art.slug, dryRun: true });
      continue;
    }

    const uploaded = await api.uploadCoverWebp(cover.path, art.slug);
    console.log(`Capa WebP enviada (${uploaded.sizeBytes} bytes): ${uploaded.publicUrl}`);

    const post = await api.createPost({ ...art, coverImageUrl: uploaded.publicUrl });
    console.log(`Post publicado: id=${post.id} status=${post.status} | https://blog.kobalto.co/posts/${post.slug}`);
    results.push({ id: post.id, title: art.title, slug: art.slug, status: post.status, design: design.name, cover: uploaded.publicUrl });
  }

  console.log('\nResumo final:');
  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(`[kobalto-actions] ERRO: ${err.stack || err.message}`);
  process.exit(1);
});
