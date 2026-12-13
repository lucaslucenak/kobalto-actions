const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

const BLOG_APP_NAME = 'blog';
const INTERNAL_APP_NAME = 'internal';

let blogFirestoreInstance = null;
let blogBucketInstance = null;
let internalBucketInstance = null;

function normalize(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function sanitizePayload(data) {
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
}

function parseServiceAccount(envName) {
  const raw = (process.env[envName] || '').trim();
  if (!raw) {
    throw new Error(`Variável de ambiente ${envName} não configurada.`);
  }

  let jsonText = null;
  if (raw.startsWith('{')) {
    jsonText = raw;
  } else if (fs.existsSync(raw)) {
    jsonText = fs.readFileSync(raw, 'utf8');
  } else {
    throw new Error(`${envName} deve conter o JSON da Service Account.`);
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error(`${envName} não contém um JSON válido de Service Account.`);
  }

  if (!parsed?.project_id || !parsed?.client_email || !parsed?.private_key) {
    throw new Error(`${envName} está incompleto (project_id, client_email ou private_key ausente).`);
  }

  return {
    projectId: parsed.project_id,
    clientEmail: parsed.client_email,
    privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
  };
}

function initFirebase() {
  if (blogFirestoreInstance && blogBucketInstance && internalBucketInstance) {
    return;
  }

  const apps = getApps();

  let blogApp = apps.find((app) => app.name === BLOG_APP_NAME);
  if (!blogApp) {
    const blogCreds = parseServiceAccount('FIREBASE_BLOG_SERVICE_ACCOUNT');
    const blogBucketName =
      (process.env.FIREBASE_BLOG_STORAGE_BUCKET || '').trim() || 'kobalto-blog.firebasestorage.app';

    blogApp = initializeApp(
      {
        credential: cert(blogCreds),
        storageBucket: blogBucketName,
      },
      BLOG_APP_NAME,
    );

    const db = getFirestore(blogApp);
    try {
      db.settings({ ignoreUndefinedProperties: true });
    } catch {
      // Ignora se já configurado
    }
    blogFirestoreInstance = db;
  } else {
    blogFirestoreInstance = getFirestore(blogApp);
  }
  blogBucketInstance = getStorage(blogApp).bucket();

  let internalApp = apps.find((app) => app.name === INTERNAL_APP_NAME);
  if (!internalApp) {
    const internalCreds = parseServiceAccount('FIREBASE_INTERNAL_SERVICE_ACCOUNT');
    const internalBucketName =
      (process.env.FIREBASE_INTERNAL_STORAGE_BUCKET || '').trim() || 'kobalto-time-tracker.firebasestorage.app';

    internalApp = initializeApp(
      {
        credential: cert(internalCreds),
        storageBucket: internalBucketName,
      },
      INTERNAL_APP_NAME,
    );
  }
  internalBucketInstance = getStorage(internalApp).bucket();
}

function ensureInitialized() {
  if (!blogFirestoreInstance || !blogBucketInstance || !internalBucketInstance) {
    initFirebase();
  }
  return {
    blogFirestore: blogFirestoreInstance,
    blogBucket: blogBucketInstance,
    internalBucket: internalBucketInstance,
  };
}

async function getExistingPosts() {
  const { blogFirestore } = ensureInitialized();
  const snapshot = await blogFirestore.collection('posts').orderBy('createdAt', 'desc').limit(100).get();
  return snapshot.docs.map((doc) => {
    const p = doc.data() || {};
    return {
      title: p.title,
      slug: p.slug,
      status: p.status,
      category: p.category,
    };
  });
}

async function getRandomDesigns(count = 2) {
  const { internalBucket } = ensureInitialized();
  const [files] = await internalBucket.getFiles({ prefix: 'design-md/' });
  const mdFiles = (files || []).filter((f) => {
    if (!f?.name) return false;
    const base = path.posix.basename(f.name);
    return base.toLowerCase().endsWith('.md') && base !== '.keep';
  });

  if (mdFiles.length === 0) throw new Error('Nenhum .md encontrado em design-md/.');

  const shuffled = [...mdFiles];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const picked = shuffled.slice(0, Math.min(count, shuffled.length));
  const out = [];
  for (const file of picked) {
    const [buf] = await file.download();
    out.push({
      name: path.posix.basename(file.name),
      path: file.name,
      content: buf.toString('utf8'),
    });
  }

  // Se houver menos arquivos que o necessário, repete circularmente.
  while (out.length < count) out.push(out[out.length % picked.length]);
  return out;
}

async function uploadCoverWebp(inputPath, slug) {
  const { blogBucket } = ensureInitialized();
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
    const filePath = `blog/posts/${safeSlug}/${Date.now()}-${safeSlug}.webp`;

    await blogBucket.file(filePath).save(buffer, {
      resumable: false,
      contentType: 'image/webp',
      metadata: {
        contentType: 'image/webp',
        cacheControl: 'public, max-age=31536000',
      },
    });

    const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${blogBucket.name}/o/${encodeURIComponent(
      filePath,
    )}?alt=media`;

    return { publicUrl, sizeBytes: buffer.length };
  } finally {
    if (fs.existsSync(tempWebp)) fs.unlinkSync(tempWebp);
  }
}

function estimateReadingTime(content) {
  if (!content) return '2 min de leitura';
  const imageCount = (content.match(/<img\b[^>]*>/gi) || []).length;
  const tableCount = (content.match(/<table\b[^>]*>/gi) || []).length;
  const plainText = content
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  const words = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
  const totalSeconds = (words / 120) * 60 + imageCount * 12 + tableCount * 20;
  const minutes = Math.max(1, Math.ceil(totalSeconds / 60));
  return `${minutes} min de leitura`;
}

async function createPost(payload) {
  const { blogFirestore } = ensureInitialized();
  const [catsSnap, authorsSnap] = await Promise.all([
    blogFirestore.collection('categories').get(),
    blogFirestore.collection('authors').get(),
  ]);

  const categories = catsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  const authors = authorsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

  const target = normalize(payload.category || 'noticias');
  const cat =
    categories.find((c) => normalize(c.slug) === target || normalize(c.name) === target) ||
    categories.find((c) => normalize(c.slug) === 'noticias') ||
    categories[0];
  const author =
    authors.find((a) => normalize(a.name) === 'lucas lucena' || normalize(a.slug) === 'lucas-lucena') || authors[0];

  const now = new Date();
  const status = payload.status || (process.env.POST_STATUS === 'draft' ? 'draft' : 'published');
  const isPublished = status === 'published';
  const contentHtml = String(payload.contentHtml || '');

  const postPayload = sanitizePayload({
    title: String(payload.title).trim(),
    slug: String(payload.slug).trim(),
    status,
    author: author?.name || 'Lucas Lucena',
    authorSlug: author?.slug || 'lucas-lucena',
    authorId: author?.id,
    category: cat?.name || payload.category || 'Notícias',
    categoryId: cat?.id,
    excerpt: String(payload.excerpt || '').trim(),
    content: contentHtml,
    coverImage: payload.coverImageUrl || '',
    coverImageUrl: payload.coverImageUrl || '',
    featuredSidebar: false,
    featuredHighlights: false,
    readingTime: estimateReadingTime(contentHtml),
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    published: isPublished,
    publishedAt: isPublished ? now : undefined,
    createdAt: now,
    updatedAt: now,
  });

  const docRef = await blogFirestore.collection('posts').add(postPayload);
  return { id: docRef.id, ...postPayload };
}

module.exports = {
  initFirebase,
  getExistingPosts,
  getRandomDesigns,
  uploadCoverWebp,
  createPost,
  createDraft: createPost,
};
