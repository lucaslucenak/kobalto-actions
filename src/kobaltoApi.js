const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const API_BASE = (process.env.KOBALTO_API_URL || 'https://api.kobalto.co').replace(/\/+$/, '');

function requireEnv(name) {
  const v = (process.env[name] || '').trim();
  if (!v) throw new Error(`Variável de ambiente ${name} não configurada.`);
  return v;
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!res.ok) {
    const raw =
      (parsed && typeof parsed === 'object' && (parsed.message || parsed.error?.message || parsed.error)) ||
      text ||
      `HTTP ${res.status}`;
    const msg = Array.isArray(raw) ? raw.join('; ') : typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
    throw new Error(`Erro ${res.status} em ${url.split('?')[0]}: ${msg}`);
  }
  return parsed;
}

function normalize(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function asList(data, key) {
  if (Array.isArray(data)) return data;
  return data?.[key] || data?.data || data?.items || [];
}

async function login() {
  const email = requireEnv('KOBALTO_ADMIN_EMAIL');
  const password = requireEnv('KOBALTO_ADMIN_PASSWORD');
  const apiKey = requireEnv('KOBALTO_FIREBASE_API_KEY');
  const res = await fetchJson(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  if (!res?.idToken) throw new Error('Firebase Auth não retornou idToken.');
  return res.idToken;
}

async function getExistingPosts(token) {
  const data = await fetchJson(`${API_BASE}/api/blog/posts/all?pageSize=100`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return asList(data, 'posts').map((p) => ({
    title: p.title,
    slug: p.slug,
    status: p.status,
    category: p.category,
  }));
}

async function getRandomDesigns(token, count = 2) {
  const listing = await fetchJson(`${API_BASE}/api/assets/storage/list?bucket=internal&prefix=design-md`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const files = (listing?.files || []).filter(
    (f) => f?.name && f.name.toLowerCase().endsWith('.md') && f.name !== '.keep',
  );
  if (files.length === 0) throw new Error('Nenhum .md encontrado em design-md.');

  const shuffled = [...files];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const picked = shuffled.slice(0, Math.min(count, shuffled.length));
  const out = [];
  for (const f of picked) {
    const url = f.signedReadUrl || f.publicUrl;
    if (!url) throw new Error(`Sem URL de leitura para ${f.name}.`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Falha ao baixar ${f.name}: HTTP ${res.status}`);
    out.push({ name: f.name, path: f.path, content: await res.text() });
  }
  // Se houver menos arquivos que o necessário, repete circularmente.
  while (out.length < count) out.push(out[out.length % picked.length]);
  return out;
}

async function uploadCoverWebp(token, inputPath, slug) {
  const safeSlug =
    normalize(slug)
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'post';
  const tempWebp = path.join(os.tmpdir(), `kobalto-cover-${safeSlug}-${Date.now()}.webp`);

  try {
    // Re-encode completo: nenhum metadado (EXIF/XMP/C2PA/IA) sobrevive.
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-i',
        inputPath,
        '-vf',
        'scale=1200:675:force_original_aspect_ratio=increase,crop=1200:675',
        '-map_metadata',
        '-1',
        '-c:v',
        'libwebp',
        '-quality',
        '84',
        '-compression_level',
        '6',
        tempWebp,
      ],
      { stdio: 'pipe' },
    );

    const buffer = fs.readFileSync(tempWebp);
    const signed = await fetchJson(`${API_BASE}/api/blog/upload-url`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: `${safeSlug}.webp`, contentType: 'image/webp', folderName: safeSlug }),
    });
    if (!signed?.uploadUrl || !signed?.publicUrl) throw new Error('API não retornou uploadUrl/publicUrl.');

    const put = await fetch(signed.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/webp', 'Content-Length': String(buffer.length) },
      body: buffer,
    });
    if (!put.ok) throw new Error(`Falha no upload PUT (${put.status}): ${await put.text()}`);

    return { publicUrl: signed.publicUrl, sizeBytes: buffer.length };
  } finally {
    if (fs.existsSync(tempWebp)) fs.unlinkSync(tempWebp);
  }
}

async function createDraft(token, payload) {
  const [catsData, authorsData] = await Promise.all([
    fetchJson(`${API_BASE}/api/blog/categories`),
    fetchJson(`${API_BASE}/api/blog/authors`),
  ]);
  const categories = asList(catsData, 'categories');
  const authors = asList(authorsData, 'authors');

  const target = normalize(payload.category || 'noticias');
  const cat =
    categories.find((c) => normalize(c.slug) === target || normalize(c.name) === target) ||
    categories.find((c) => normalize(c.slug) === 'noticias') ||
    categories[0];
  const author =
    authors.find((a) => normalize(a.name) === 'lucas lucena' || normalize(a.slug) === 'lucas-lucena') || authors[0];

  const dto = {
    title: String(payload.title).trim(),
    slug: String(payload.slug).trim(),
    status: 'draft',
    author: author?.name || 'Lucas Lucena',
    authorSlug: author?.slug || 'lucas-lucena',
    authorId: author?.id,
    category: cat?.name || payload.category || 'Notícias',
    categoryId: cat?.id,
    excerpt: String(payload.excerpt || '').trim(),
    content: String(payload.contentHtml),
    coverImage: payload.coverImageUrl || '',
    coverImageUrl: payload.coverImageUrl || '',
    featuredSidebar: false,
    featuredHighlights: false,
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    published: false,
  };

  const created = await fetchJson(`${API_BASE}/api/blog/posts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
  return { id: created?.id || created?.data?.id || null, ...dto };
}

module.exports = { login, getExistingPosts, getRandomDesigns, uploadCoverWebp, createDraft };
