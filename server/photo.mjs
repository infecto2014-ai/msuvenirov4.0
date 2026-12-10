import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

export class PhotoError extends Error {
  constructor(status) { super(); this.status = status; }
}

const maxInput = 8 * 1024 * 1024;
const maxOutput = 768 * 1024;
const maxStored = 128 * 1024 * 1024;
const formats = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const photoSchema = `
  CREATE TABLE IF NOT EXISTS chat_photos (
    messageId INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
    sourceHash TEXT NOT NULL, data BLOB NOT NULL
  );
`;

function matchesSignature(bytes, type) {
  if (type === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === 'image/png') return bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}

async function readFileBody(request) {
  if (+request.headers['content-length'] > maxInput) throw new PhotoError(413);
  const chunks = [];
  let size = 0;
  const deadline = setTimeout(() => request.destroy(), 20_000);
  deadline.unref();
  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > maxInput) throw new PhotoError(413);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, size);
  } finally { clearTimeout(deadline); }
}

let decoder;
function loadDecoder() {
  if (!decoder) {
    // Use the independently locked inbox dependency even on a host that also builds the site.
    const sharp = createRequire(import.meta.url)('./photo-runtime/node_modules/sharp');
    sharp.block({ operation: ['VipsForeignLoad'] });
    sharp.unblock({ operation: ['VipsForeignLoadJpegBuffer', 'VipsForeignLoadPngBuffer', 'VipsForeignLoadWebpBuffer'] });
    sharp.cache(false);
    sharp.concurrency(1);
    decoder = sharp;
  }
  return decoder;
}

async function thumbnail(bytes, type) {
  const sharp = loadDecoder();
  const image = sharp(bytes, { limitInputPixels: 24_000_000, failOn: 'warning' });
  let jpeg;
  try {
    const info = await image.metadata();
    if ('image/' + info.format !== type || (info.pages ?? 1) !== 1) throw new PhotoError(400);
    jpeg = await image.autoOrient().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' }).jpeg({ quality: 78 }).timeout({ seconds: 6 }).toBuffer();
  } catch { throw new PhotoError(400); }
  if (jpeg.length > maxOutput) throw new PhotoError(413);
  return jpeg;
}

export function createPhotos({ db, now, transaction, requireDialog, reserve }) {
  let active = 0, attempts = 0, resetAt = 0;
  const attemptsByDialog = new Map();

  function chargeDecode(dialogId) {
    if (now() >= resetAt) {
      resetAt = now() + 60_000;
      attempts = 0;
      attemptsByDialog.clear();
    }
    const count = attemptsByDialog.get(dialogId) ?? 0;
    if (attempts >= 36 || count >= 6) throw new PhotoError(429);
    attempts++;
    attemptsByDialog.set(dialogId, count + 1);
  }

  function checkCapacity(dialogId, size) {
    const { count } = db.prepare(`SELECT count(*) AS count FROM messages m JOIN chat_photos p ON p.messageId = m.id
      WHERE m.dialogId = ?`).get(dialogId);
    if (count >= 12) throw new PhotoError(429);
    const total = db.prepare('SELECT count(*) AS count, coalesce(sum(length(data)), 0) AS bytes FROM chat_photos').get();
    if (total.count >= 2048 || total.bytes + size > maxStored) throw new PhotoError(429);
  }

  function alreadySaved(dialogId, submissionId, sourceHash) {
    const previous = db.prepare(`SELECT p.sourceHash FROM messages m LEFT JOIN chat_photos p ON p.messageId = m.id
      WHERE m.dialogId = ? AND m.submissionId = ?`).get(dialogId, submissionId);
    if (previous && previous.sourceHash !== sourceHash) throw new PhotoError(409);
    return !!previous;
  }

  async function upload(dialogId, submissionId, request) {
    const type = (request.headers['content-type'] ?? '').split(';', 1)[0].trim().toLowerCase();
    if (!formats.has(type)) throw new PhotoError(415);
    if (active >= 2) throw new PhotoError(429);
    active++;
    try {
      const bytes = await readFileBody(request);
      if (!matchesSignature(bytes, type)) throw new PhotoError(400);
      const digest = createHash('sha256').update(bytes).digest('hex');
      requireDialog(dialogId);
      if (alreadySaved(dialogId, submissionId, digest)) return;
      checkCapacity(dialogId, 0);
      chargeDecode(dialogId);
      const jpeg = await thumbnail(bytes, type);
      transaction(() => {
        requireDialog(dialogId);
        if (alreadySaved(dialogId, submissionId, digest)) return;
        checkCapacity(dialogId, jpeg.length);
        reserve(dialogId, { text: 'Фото', submissionId });
        db.prepare(`INSERT INTO chat_photos (messageId, sourceHash, data)
          SELECT id, ?, ? FROM messages WHERE dialogId = ? AND submissionId = ?`).run(digest, jpeg, dialogId, submissionId);
      });
    } finally { active--; }
  }

  function download(dialogId, messageId, response) {
    requireDialog(dialogId);
    const row = db.prepare(`SELECT p.data FROM messages m JOIN chat_photos p ON p.messageId = m.id
      WHERE m.dialogId = ? AND m.id = ? AND m.status = 'accepted'`).get(dialogId, messageId);
    if (!row) throw new PhotoError(404);
    response.writeHead(200, {
      'Content-Type': 'image/jpeg', 'Content-Length': row.data.length, 'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
    });
    response.end(row.data);
  }
  return { upload, download };
}
