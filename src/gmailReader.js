const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');

/**
 * Lê o e-mail de pautas mais recente (últimas 48h) via IMAP do Gmail.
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

    let best = null;
    for await (const msg of client.fetch(uids, { envelope: true, source: true })) {
      const subject = (msg.envelope?.subject || '').toLowerCase();
      if (!subject.includes('pautas') || !subject.includes('kobalto')) continue;
      const date = msg.envelope?.date ? new Date(msg.envelope.date) : new Date(0);
      if (!best || date > best.date) {
        best = { date, source: msg.source, subject: msg.envelope.subject };
      }
    }

    if (!best) return null;
    const parsed = await simpleParser(best.source);
    return {
      subject: best.subject,
      date: best.date.toISOString(),
      text: parsed.text || '',
    };
  } finally {
    lock.release();
    await client.logout();
  }
}

module.exports = { readLatestPautasEmail };
