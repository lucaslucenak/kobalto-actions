const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const nodemailer = require('nodemailer');

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function convertToCleanJpg(inputPath, outPath) {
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
      '-q:v',
      '2',
      outPath,
    ],
    { stdio: 'pipe' },
  );
  return outPath;
}

function formatDateBr(date = new Date()) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

function buildHtmlEmail(items, dateStr) {
  const blocks = items
    .map((item, idx) => {
      const n = idx + 1;
      return `
      <div style="margin-bottom:32px;padding:20px;border:1px solid #e5e7eb;border-radius:12px;background:#ffffff;">
        <h2 style="margin:0 0 8px;color:#111827;font-size:18px;">Post ${n}: ${escapeHtml(item.title)}</h2>
        <p style="margin:0 0 16px;font-size:13px;color:#4b5563;">
          Blog: <a href="${escapeHtml(item.postUrl)}">${escapeHtml(item.postUrl)}</a><br>
          Estilo sorteado: <code>${escapeHtml(item.designName)}</code>
        </p>

        <h3 style="margin:16px 0 8px;color:#0f172a;font-size:15px;">🇧🇷 Português — Company Page (Kobalto)</h3>
        <p style="margin:0 0 6px;font-size:12px;color:#6b7280;">Capa anexada: <code>${escapeHtml(item.ptAttachmentName)}</code></p>
        <pre style="white-space:pre-wrap;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.5;background:#f8fafc;padding:14px;border-radius:8px;border:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(item.ptPost)}</pre>
        <p style="margin:8px 0 4px;font-size:12px;font-weight:bold;color:#334155;">1º Comentário (PT):</p>
        <pre style="white-space:pre-wrap;font-family:system-ui,-apple-system,sans-serif;font-size:13px;background:#f1f5f9;padding:10px;border-radius:8px;color:#0f172a;">${escapeHtml(item.ptFirstComment)}</pre>

        <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;">

        <h3 style="margin:16px 0 8px;color:#0f172a;font-size:15px;">🇬🇧 English — Personal Profile (Lucas Lucena)</h3>
        <p style="margin:0 0 6px;font-size:12px;color:#6b7280;">Capa anexada: <code>${escapeHtml(item.enAttachmentName)}</code></p>
        <pre style="white-space:pre-wrap;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.5;background:#f8fafc;padding:14px;border-radius:8px;border:1px solid #e2e8f0;color:#0f172a;">${escapeHtml(item.enPost)}</pre>
        <p style="margin:8px 0 4px;font-size:12px;font-weight:bold;color:#334155;">First Comment (EN):</p>
        <pre style="white-space:pre-wrap;font-family:system-ui,-apple-system,sans-serif;font-size:13px;background:#f1f5f9;padding:10px;border-radius:8px;color:#0f172a;">${escapeHtml(item.enFirstComment)}</pre>
      </div>`;
    })
    .join('\n');

  return `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:720px;margin:0 auto;padding:16px;background:#f3f4f6;color:#111827;">
    <h1 style="margin:0 0 8px;font-size:20px;">Kit LinkedIn (PT + EN) — ${escapeHtml(dateStr)}</h1>
    <p style="margin:0 0 20px;font-size:14px;color:#4b5563;">Textos prontos para copiar e colar + capas 1200×675 sem metadados anexadas.</p>
    ${blocks}
  </div>`;
}

function buildTextEmail(items, dateStr) {
  return [
    `KIT LINKEDIN (PT + EN) — BLOG KOBALTO (${dateStr})`,
    '====================================================',
    ...items.flatMap((item, idx) => [
      `\nPOST ${idx + 1}: ${item.title}`,
      `Link do blog: ${item.postUrl}`,
      `Design: ${item.designName}`,
      `\n--- [PT-BR | Company Page Kobalto] (Capa: ${item.ptAttachmentName}) ---`,
      item.ptPost,
      `\n1º Comentário (PT): ${item.ptFirstComment}`,
      `\n--- [EN | Personal Profile Lucas Lucena] (Capa: ${item.enAttachmentName}) ---`,
      item.enPost,
      `\nFirst Comment (EN): ${item.enFirstComment}`,
      '\n----------------------------------------------------',
    ]),
  ].join('\n');
}

async function sendLinkedinKitEmail(items) {
  if (!Array.isArray(items) || items.length === 0) return null;

  const user = (process.env.GMAIL_USER || '').trim();
  const pass = (process.env.GMAIL_APP_PASSWORD || '').trim();
  if (!user || !pass) {
    throw new Error('GMAIL_USER / GMAIL_APP_PASSWORD não configurados para enviar o Kit LinkedIn.');
  }
  const to = (process.env.LINKEDIN_KIT_TO || user).trim();
  const tempFiles = [];

  try {
    const prepared = [];
    const attachments = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const safeSlug = String(item.slug || `post-${i + 1}`)
        .replace(/[^a-z0-9-]+/gi, '-')
        .replace(/^-+|-+$/g, '') || `post-${i + 1}`;
      const ptName = `post${i + 1}-pt-${safeSlug}.jpg`;
      const enName = `post${i + 1}-en-${safeSlug}.jpg`;

      if (item.ptCoverPath && fs.existsSync(item.ptCoverPath)) {
        const ptJpg = path.join(os.tmpdir(), `linkedin-${Date.now()}-${ptName}`);
        convertToCleanJpg(item.ptCoverPath, ptJpg);
        tempFiles.push(ptJpg);
        attachments.push({ filename: ptName, path: ptJpg, contentType: 'image/jpeg' });
      }

      if (item.enCoverPath && fs.existsSync(item.enCoverPath)) {
        const enJpg = path.join(os.tmpdir(), `linkedin-${Date.now()}-${enName}`);
        convertToCleanJpg(item.enCoverPath, enJpg);
        tempFiles.push(enJpg);
        attachments.push({ filename: enName, path: enJpg, contentType: 'image/jpeg' });
      }

      prepared.push({
        ...item,
        ptAttachmentName: ptName,
        enAttachmentName: enName,
      });
    }

    const dateStr = formatDateBr();
    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass },
    });

    const info = await transporter.sendMail({
      from: `"Kobalto Blog Bot" <${user}>`,
      to,
      subject: `Kit LinkedIn (PT + EN) — Blog Kobalto (${dateStr})`,
      text: buildTextEmail(prepared, dateStr),
      html: buildHtmlEmail(prepared, dateStr),
      attachments,
    });

    console.log(`[linkedin] e-mail enviado para ${to} (messageId=${info.messageId}, anexos=${attachments.length})`);
    return info.messageId;
  } finally {
    for (const f of tempFiles) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {}
    }
  }
}

module.exports = { sendLinkedinKitEmail, convertToCleanJpg };
