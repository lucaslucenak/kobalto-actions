const { readLatestPautasEmail } = require('./gmailReader');
const api = require('./kobaltoApi');
const { writeArticles } = require('./geminiWriter');
const { renderCover } = require('./coverRenderer');
const { generateLinkedinKitForArticle } = require('./linkedinWriter');
const { sendLinkedinKitEmail } = require('./linkedinMailer');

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
  const linkedinItems = [];

  for (let i = 0; i < articles.length; i++) {
    const art = articles[i];
    const design = designs[i % designs.length];
    if (existingSlugs.has(art.slug)) art.slug = `${art.slug}-${new Date().toISOString().slice(0, 10)}`;

    const postUrl = `https://kobalto.co/blog/posts/${art.slug}`;
    console.log(`\n[${i + 1}/2] ${art.title} (${art.slug}) | design=${design.name} | tema=${art.coverTheme}`);

    const cover = await renderCover({
      title: art.title,
      category: art.category,
      lines: art.coverHeadlineLines,
      highlightIndex: art.coverHighlightIndex,
      theme: art.coverTheme,
      visualConcept: art.coverVisualConcept,
      designName: design.name,
      designMarkdown: design.content,
      language: 'pt',
    });
    console.log(`Capa PT gerada (${cover.model || 'html'}): ${cover.path}`);

    let postId = null;
    let postStatus = 'dry-run';
    let coverPublicUrl = null;

    if (DRY_RUN) {
      console.log('DRY_RUN: pulando upload e publicação do post.');
    } else {
      const uploaded = await api.uploadCoverWebp(cover.path, art.slug);
      console.log(`Capa WebP enviada (${uploaded.sizeBytes} bytes): ${uploaded.publicUrl}`);

      const post = await api.createPost({ ...art, coverImageUrl: uploaded.publicUrl });
      postId = post.id;
      postStatus = post.status;
      coverPublicUrl = uploaded.publicUrl;
      console.log(`Post publicado: id=${post.id} status=${post.status} | ${postUrl}`);
    }

    try {
      const kit = await generateLinkedinKitForArticle(art, postUrl);
      const enCover = await renderCover({
        title: art.title,
        category: art.category,
        lines: kit.enCoverHeadlineLines,
        highlightIndex: kit.enCoverHighlightIndex,
        theme: art.coverTheme,
        visualConcept: art.coverVisualConcept,
        designName: design.name,
        designMarkdown: design.content,
        language: 'en',
        sourceImagePath: cover.path,
      });
      console.log(`Capa EN gerada (${enCover.model || 'html'}): ${enCover.path}`);

      linkedinItems.push({
        title: art.title,
        slug: art.slug,
        postUrl,
        designName: design.name,
        ptCoverPath: cover.path,
        enCoverPath: enCover.path,
        ...kit,
      });
    } catch (linkedinErr) {
      console.warn(`[linkedin] aviso ao preparar kit do post "${art.slug}": ${linkedinErr.message}`);
    }

    results.push(
      DRY_RUN
        ? { title: art.title, slug: art.slug, dryRun: true }
        : { id: postId, title: art.title, slug: art.slug, status: postStatus, design: design.name, cover: coverPublicUrl },
    );
  }

  if (linkedinItems.length > 0) {
    if (DRY_RUN) {
      console.log(`\nDRY_RUN: Kit LinkedIn (PT + EN) preparado para ${linkedinItems.length} post(s); envio de e-mail pulado.`);
    } else {
      try {
        await sendLinkedinKitEmail(linkedinItems);
      } catch (mailErr) {
        console.warn(`[linkedin] aviso ao enviar e-mail do Kit LinkedIn: ${mailErr.message}`);
      }
    }
  }

  console.log('\nResumo final:');
  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(`[kobalto-actions] ERRO: ${err.stack || err.message}`);
  process.exit(1);
});
