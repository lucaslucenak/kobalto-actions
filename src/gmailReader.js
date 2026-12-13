const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');

function normalizeSubject(subject) {
  return String(subject || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Lê o e-mail de pautas mais recente (últimas 48h) via IMAP do Gmail.
 * Se houver um e-mail posterior de "Correção de link" dentro da mesma janela,
 * anexa a correção ao e-mail principal de pautas em vez de substituí-lo.
 * Retorna { subject, date, text } ou null se nenhum e-mail for encontrado.
 */
async function readLatestPautasEmail() {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    throw new Error('GMAIL_USER / GMAIL_APP_PASSWORD não configurados.');
  }

  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user, pass },
    logger: false,
  });

  await client.connect();
  const lock = await client.getMailboxLock('INBOX');
  try {
    const since = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const uids = await client.search({ since });
    if (!uids || uids.length === 0) return null;

    const matches = [];
    for await (const msg of client.fetch(uids, { envelope: true, source: true })) {
      const subject = msg.envelope?.subject || '';
      const norm = normalizeSubject(subject);
      if (!norm.includes('pautas') || !norm.includes('kobalto')) continue;
      const date = msg.envelope?.date ? new Date(msg.envelope.date) : new Date(0);
      matches.push({
        date,
        source: msg.source,
        subject,
        isCorrection: norm.includes('correcao'),
      });
    }

    if (matches.length === 0) return null;

    matches.sort((a, b) => b.date.getTime() - a.date.getTime());

    const latestMain = matches.find((m) => !m.isCorrection);
    const latestCorrection = matches.find((m) => m.isCorrection);

    if (latestMain) {
      const mainParsed = await simpleParser(latestMain.source);
      let text = mainParsed.text || '';
      let subject = latestMain.subject;
      let date = latestMain.date;

      if (latestCorrection && latestCorrection.date >= latestMain.date) {
        const corrParsed = await simpleParser(latestCorrection.source);
        const corrText = (corrParsed.text || '').trim();
        if (corrText) {
          text = `${text.trim()}\n\n--- CORREÇÃO DE LINK ---\n${corrText}`;
          date = latestCorrection.date;
        }
      }

      return {
        subject,
        date: date.toISOString(),
        text,
      };
    }

    const fallbackParsed = await simpleParser(latestCorrection.source);
    return {
      subject: latestCorrection.subject,
      date: latestCorrection.date.toISOString(),
      text: fallbackParsed.text || '',
    };
  } finally {
    lock.release();
    await client.logout();
  }
}

module.exports = { readLatestPautasEmail };
