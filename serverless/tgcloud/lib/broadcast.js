// Owner-only announcements and ads. The owner writes a normal Telegram message
// (any formatting, one photo or video). Users get it with a bold first line:
// "📢 Объявление" with the owner's text in a quote, or "🛍 Реклама" with the
// text as written. Ads carry a button to turn ads off for good, paid once in
// Telegram Stars. Sending goes in batches, so a large audience
// is never sent in one long run, and every user is marked before the send, so
// nobody gets the same post twice.
import { addColumnIfMissing } from './columns.js';
import { MONETIZATION_OPEN } from './config.js';
import { S, t, langOf, storedLang } from './i18n.js';

const ADS_OFF_TEXT = 'Реклама сейчас не отправляется: продажа и показ рекламы включатся позже. Объявления для всех (/news) работают как обычно.';
const TABLES = [
  'CREATE TABLE IF NOT EXISTS mp_prefs(id INTEGER PRIMARY KEY,no_ads INTEGER NOT NULL DEFAULT 0,blocked INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS mp_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,src INTEGER NOT NULL,btn_text TEXT,btn_url TEXT,state TEXT NOT NULL DEFAULT \'draft\',created INTEGER NOT NULL,started INTEGER NOT NULL DEFAULT 0,cursor INTEGER NOT NULL DEFAULT 0,sent INTEGER NOT NULL DEFAULT 0,failed INTEGER NOT NULL DEFAULT 0,gone INTEGER NOT NULL DEFAULT 0,lock INTEGER NOT NULL DEFAULT 0)',
  // Who pressed a post's link button, and who turned ads off under which ad: one row per person.
  'CREATE TABLE IF NOT EXISTS mp_clicks(post INTEGER NOT NULL,uid INTEGER NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(post,uid))',
  'CREATE TABLE IF NOT EXISTS mp_optouts(post INTEGER NOT NULL,uid INTEGER NOT NULL,PRIMARY KEY(post,uid))',
  'CREATE TABLE IF NOT EXISTS mp_owner_state(id INTEGER PRIMARY KEY,mode TEXT NOT NULL DEFAULT \'\',post INTEGER NOT NULL DEFAULT 0)',
  // Paid "no ads": one row per payment, kept for refunds. status 'paid' counts; 'check' waits for the owner.
  'CREATE TABLE IF NOT EXISTS mp_payments(charge TEXT PRIMARY KEY,uid INTEGER NOT NULL,amount INTEGER NOT NULL,post INTEGER NOT NULL DEFAULT 0,at INTEGER NOT NULL,refunded INTEGER NOT NULL DEFAULT 0)',
  // The newest invoice per person. Only the invoice with this nonce can be paid.
  'CREATE TABLE IF NOT EXISTS mp_invoices(uid INTEGER PRIMARY KEY,nonce TEXT NOT NULL,post INTEGER NOT NULL DEFAULT 0,at INTEGER NOT NULL)',
  // Who did not get a post, and the kind of error (no text of the error). Erased with the person's data.
  'CREATE TABLE IF NOT EXISTS mp_failures(post INTEGER NOT NULL,uid INTEGER NOT NULL,code TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(post,uid))',
];
export const BROADCAST_TABLES = ['mp_prefs', 'mp_posts', 'mp_owner_state', 'mp_clicks', 'mp_optouts', 'mp_payments'];
// Price of turning ads off for good, in Telegram Stars.
export const NO_ADS_PRICE = 50;
export const NO_ADS_PAYLOAD = 'noads';
export const PAYSUPPORT_COMMAND = '/paysupport';
const NEWS_HEAD = '📢 Объявление', AD_HEAD = '🛍 Реклама';
const TEXT_LIMIT = 4096, CAPTION_LIMIT = 1024;
export const POSTS_COMMAND = '/posts';
export const NEWS_COMMAND = '/post', AD_COMMAND = '/ad', CANCEL_COMMAND = '/cancel';
export const NO_ADS = 'na';
export const BATCH = 100;
export const SEND_TIMEOUT_MS = 10000;
// One call sends for at most this long, so it can finish and update the owner's message before the runtime stops it.
export const SEND_BUDGET_MS = 20000;
const DAY = 24 * 3600 * 1000;

export async function ensureBroadcastTables(db) {
  for (const sql of TABLES) await db.run(sql, {});
  // Columns added after the first version. Each is added only if missing (see columns.js).
  await addColumnIfMissing(db, 'mp_posts', 'body', 'TEXT');
  // Link presses older than CLICKS_KEEP_DAYS are deleted; their count stays in clicks_kept.
  await addColumnIfMissing(db, 'mp_posts', 'clicks_kept', 'INTEGER NOT NULL DEFAULT 0');
  await addColumnIfMissing(db, 'mp_posts', 'kept_upto', 'INTEGER NOT NULL DEFAULT 0');
  await addColumnIfMissing(db, 'mp_payments', 'status', "TEXT NOT NULL DEFAULT 'paid'");
  // ref_id: a permanent id of the payment for its refund button (never reused, unlike rowid).
  // refund_state: 'none' | 'pending:<token>:<ms>' | 'telegram_done' | 'unknown' | (refunded=1 when finished).
  // notice: an owner message about this payment that is still to be sent ('' when none).
  await addColumnIfMissing(db, 'mp_payments', 'ref_id', 'TEXT');
  await addColumnIfMissing(db, 'mp_payments', 'refund_state', "TEXT NOT NULL DEFAULT 'none'");
  await addColumnIfMissing(db, 'mp_payments', 'notice', "TEXT NOT NULL DEFAULT ''");
  await db.run('CREATE UNIQUE INDEX IF NOT EXISTS mp_payments_oid ON mp_payments(ref_id)', {});
  // Old rows get a random ref_id once (a row without one cannot have a button yet).
  for (const row of await db.all('SELECT rowid AS rid FROM mp_payments WHERE ref_id IS NULL', {})) {
    await db.run('UPDATE mp_payments SET ref_id=:o WHERE rowid=:r AND ref_id IS NULL', { ':o': newOid(), ':r': row.rid });
  }
}

// A payment's permanent id, written into its refund button. Short: Telegram limits callback_data to 64 bytes.
export const newOid = (now = Date.now()) => 'p' + now.toString(36) + Math.random().toString(36).slice(2, 12);

// Payment records of returned payments are deleted after this many days. A payment
// that still keeps ads off is never deleted: the "no ads" flag depends on it.
export const PAYMENTS_KEEP_DAYS = 3 * 365;
export async function prunePayments(db, now = Date.now()) {
  await ensureBroadcastTables(db);
  await db.run('DELETE FROM mp_payments WHERE refunded=1 AND at<:cut', { ':cut': now - PAYMENTS_KEEP_DAYS * DAY });
}

// Who pressed a link is kept for this many days; after that only the count per post stays.
export const CLICKS_KEEP_DAYS = 90;
// Counts the presses older than the cut-off into mp_posts.clicks_kept, then deletes them.
// Without transactions (their support on tgcloud is not documented), this stays correct when a
// run stops halfway: the count and the marker kept_upto change in ONE statement, so a press is
// counted once, and a later run deletes whatever is left without counting it again.
export async function pruneOldClicks(db, now = Date.now()) {
  await ensureBroadcastTables(db);
  const cut = now - CLICKS_KEEP_DAYS * DAY;
  await db.run(
    'UPDATE mp_posts SET clicks_kept = clicks_kept + (SELECT COUNT(*) FROM mp_clicks c WHERE c.post=mp_posts.id AND c.at>=mp_posts.kept_upto AND c.at<:cut), kept_upto=:cut WHERE id IN (SELECT post FROM mp_clicks WHERE at<:cut)',
    { ':cut': cut },
  );
  await db.run('DELETE FROM mp_clicks WHERE at<:cut', { ':cut': cut });
}

// What the owner sent, as the bot will resend it: text or caption with its
// formatting, and whether it is a photo/video (copied) or plain text (sent anew).
const MEDIA = ['photo', 'video', 'animation', 'document', 'audio', 'voice'];
export function messageBody(msg) {
  if (typeof msg.text === 'string') return { text: msg.text, entities: msg.entities || [], media: false, preview: msg.link_preview_options || null };
  if (MEDIA.some(k => msg[k])) return { text: msg.caption || '', entities: msg.caption_entities || [], media: true };
  return null;
}

// Bold first line; for announcements the owner's text goes into a quote.
// Offsets are in UTF-16 units, the same as JavaScript string length.
export function decorate(kind, body) {
  const head = kind === 'ad' ? AD_HEAD : NEWS_HEAD;
  const entities = [{ type: 'bold', offset: 0, length: head.length }];
  if (!body.text) return { text: head, entities };
  const start = head.length + 1;
  const own = (body.entities || [])
    // A quote cannot hold another quote; premium emoji need a paid bot username, so the plain emoji stays.
    .filter(e => e.type !== 'custom_emoji' && (kind === 'ad' || !/blockquote/.test(e.type))).map(e => ({ ...e, offset: e.offset + start }));
  if (kind !== 'ad') entities.push({ type: 'blockquote', offset: start, length: body.text.length });
  return { text: `${head}\n${body.text}`, entities: [...entities, ...own] };
}

// How many characters too long the post is once the first line is added (0 when it fits).
export function overLimit(kind, body) {
  const { text } = decorate(kind, body);
  return Math.max(0, text.length - (body.media ? CAPTION_LIMIT : TEXT_LIMIT));
}

// Sends the post to one person (or the owner's preview).
async function deliver(api, chatId, post, ownerId) {
  const reply_markup = postMarkup(post);
  const body = post.body ? JSON.parse(post.body) : null;
  if (!body) return api.copyMessage({ chat_id: chatId, from_chat_id: ownerId, message_id: post.src, reply_markup });
  const { text, entities } = decorate(post.kind, body);
  if (body.media) return api.copyMessage({ chat_id: chatId, from_chat_id: ownerId, message_id: post.src, caption: text, caption_entities: entities, reply_markup });
  const extra = body.preview ? { link_preview_options: body.preview } : {};
  return api.sendMessage({ chat_id: chatId, text, entities, reply_markup, ...extra });
}

const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
// The bot's runtime has no timers: a pause or a timeout there must not throw, it is simply skipped.
const hasTimers = () => typeof setTimeout === 'function';
const pause = ms => (ms > 0 && hasTimers() ? new Promise(resolve => setTimeout(resolve, ms)) : Promise.resolve());
// A Telegram request that never answers must not hold the whole batch: it counts as not delivered.
const withTimeout = (promise, ms) => {
  if (!hasTimers()) return promise;
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Telegram did not answer in time'), { timedOut: true })), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

async function setMode(db, ownerId, mode, post = 0) {
  await db.run('INSERT INTO mp_owner_state(id,mode,post) VALUES(:id,:m,:p) ON CONFLICT(id) DO UPDATE SET mode=excluded.mode,post=excluded.post', { ':id': ownerId, ':m': mode, ':p': post });
}
async function getMode(db, ownerId) {
  return (await db.get('SELECT mode,post FROM mp_owner_state WHERE id=:id', { ':id': ownerId })) || { mode: '', post: 0 };
}
const getPost = (db, id) => db.get('SELECT * FROM mp_posts WHERE id=:id', { ':id': id });

// Who gets a post: everyone who has used the bot, minus the owner, people who
// blocked the bot and, for ads, people who turned ads off.
function audienceWhere(kind) {
  return `a.id<>:owner AND COALESCE(p.blocked,0)=0${kind === 'ad' ? ' AND COALESCE(p.no_ads,0)=0' : ''}`;
}
export async function audienceSize(db, kind, ownerId) {
  const row = await db.get(`SELECT COUNT(*) AS n FROM mp_activity a LEFT JOIN mp_prefs p ON p.id=a.id WHERE ${audienceWhere(kind)}`, { ':owner': ownerId });
  return Number(row?.n) || 0;
}
async function remaining(db, post, ownerId) {
  const row = await db.get(`SELECT COUNT(*) AS n FROM mp_activity a LEFT JOIN mp_prefs p ON p.id=a.id WHERE a.id>:cursor AND ${audienceWhere(post.kind)}`, { ':owner': ownerId, ':cursor': post.cursor });
  return Number(row?.n) || 0;
}

// The buttons under the post as users see it.
export function postMarkup(post) {
  const rows = [];
  // The link goes through the bot first, so presses can be counted for the advertiser.
  if (post.btn_text && post.btn_url) rows.push([{ text: post.btn_text, callback_data: `l${post.id}` }]);
  if (post.kind === 'ad') rows.push([{ text: `🙈 Отключить рекламу · ${NO_ADS_PRICE} ⭐`, callback_data: `${NO_ADS}${post.id}` }]);
  return rows.length ? { inline_keyboard: rows } : undefined;
}

// "Текст кнопки | https://ссылка" → button, or null when it does not fit.
export function parseButton(text) {
  const m = String(text || '').match(/^\s*(.{1,40}?)\s*[|—–-]\s*(https?:\/\/\S+|t\.me\/\S+)\s*$/su);
  if (!m) return null;
  const url = m[2].startsWith('t.me/') ? 'https://' + m[2] : m[2];
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return null; } catch { return null; }
  return { text: m[1], url };
}

const kindName = kind => (kind === 'ad' ? 'Реклама' : 'Объявление');

async function controlMessage(db, post, ownerId) {
  const n = await audienceSize(db, post.kind, ownerId);
  const lines = [
    `👆 <b>${kindName(post.kind)}</b>: так его увидят пользователи.`,
    '',
    `Получат: <b>${n}</b> чел.`,
    post.btn_url ? `Кнопка: «${esc(post.btn_text)}» → ${esc(post.btn_url)}` : 'Кнопки-ссылки нет.',
  ];
  if (post.kind === 'ad') lines.push('', `Под рекламой будет кнопка «Отключить рекламу» за ${NO_ADS_PRICE} ⭐.`);
  if (post.body && JSON.parse(post.body).media) lines.push('', '<i>Не удаляйте своё сообщение, пока рассылка не закончится: бот берёт фото или видео из него.</i>');
  const rows = [
    [{ text: post.btn_url ? '🔗 Изменить кнопку' : '🔗 Добавить кнопку-ссылку', callback_data: `b${post.id}k` }],
  ];
  if (post.btn_url) rows.push([{ text: '🗑 Убрать кнопку', callback_data: `b${post.id}r` }]);
  rows.push([{ text: `✅ Отправить (${n})`, callback_data: `b${post.id}s` }, { text: '✖️ Отменить', callback_data: `b${post.id}x` }]);
  return { text: lines.join('\n'), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows }, link_preview_options: { is_disabled: true } };
}

async function showPreview(db, api, post, ownerId) {
  await deliver(api, ownerId, post, ownerId);
  await api.sendMessage({ chat_id: ownerId, ...(await controlMessage(db, post, ownerId)) });
}

function progressText(post, left) {
  const head = left ? `📤 <b>${kindName(post.kind)}: отправляется</b>` : `✅ <b>${kindName(post.kind)}: отправлено</b>`;
  const lines = [head, '', `Доставлено: <b>${post.sent}</b>`];
  if (post.gone) lines.push(`Заблокировали бота: ${post.gone}`);
  if (post.failed) lines.push(`Не доставлено по другим причинам: ${post.failed}`);
  if (left) lines.push('', `Осталось: <b>${left}</b>. Нажмите «Продолжить», чтобы отправить следующую часть.`);
  return lines.join('\n');
}

// Sends the next batch. A lock stops two taps from sending the same batch twice.
export async function sendBatch({ db, api, postId, ownerId, now = Date.now(), batch = BATCH, gap = 40, timeoutMs = SEND_TIMEOUT_MS, budgetMs = SEND_BUDGET_MS }) {
  const started = Date.now();
  // A failed clean-up is simply retried on the next batch; it must not stop the send.
  await pruneOldClicks(db, now).catch(() => {});
  await prunePayments(db, now).catch(() => {});
  const token = now * 1000 + Math.floor(Math.random() * 1000);
  await db.run('UPDATE mp_posts SET lock=:t WHERE id=:id AND state=\'sending\' AND lock<:stale', { ':t': token, ':id': postId, ':stale': (now - 120000) * 1000 });
  let post = await getPost(db, postId);
  if (!post || post.lock !== token) return { busy: true, post };
  const users = await db.all(`SELECT a.id FROM mp_activity a LEFT JOIN mp_prefs p ON p.id=a.id WHERE a.id>:cursor AND ${audienceWhere(post.kind)} ORDER BY a.id LIMIT :limit`, { ':owner': ownerId, ':cursor': post.cursor, ':limit': batch });
  let limited = false;
  // Every write below is conditional on this worker's lock token: a worker whose lock was taken
  // over (it went stale during a slow request) cannot move the cursor or the counts any more.
  for (const { id } of users) {
    if (post.lock !== token) break;
    // Out of time for this call: stop here, the rest is sent by the "Продолжить" button.
    if (Date.now() - started > budgetMs) break;
    // Move the cursor to this person, but only while we still hold the lock. Then read it back:
    // if it did not move, another worker owns the post now, and this person is not sent to.
    await db.run('UPDATE mp_posts SET cursor=:c WHERE id=:id AND lock=:t', { ':c': id, ':id': postId, ':t': token });
    const mine = await getPost(db, postId);
    if (!mine || mine.lock !== token || mine.cursor !== id) break;
    // Removed since the batch was read (for example they erased their data): nothing is sent.
    if (!(await db.get('SELECT 1 AS found FROM mp_activity WHERE id=:u', { ':u': id }))) { post = mine; if (gap) await pause(gap); continue; }
    try {
      await withTimeout(deliver(api, id, post, ownerId), timeoutMs);
      await db.run('UPDATE mp_posts SET sent=sent+1 WHERE id=:id AND lock=:t', { ':id': postId, ':t': token });
    } catch (error) {
      const code = error?.error_code ?? error?.code;
      if (code === 429) {
        // Telegram asked to wait: the same person is taken again next time (cursor back one step).
        await db.run('UPDATE mp_posts SET cursor=:c WHERE id=:id AND lock=:t', { ':c': post.cursor, ':id': postId, ':t': token });
        limited = true; break;
      }
      if (code === 403 || (code === 400 && /chat not found|user is deactivated/i.test(String(error?.description || error?.message || '')))) {
        await db.run('INSERT INTO mp_prefs(id,blocked) VALUES(:u,1) ON CONFLICT(id) DO UPDATE SET blocked=1', { ':u': id });
        await db.run('UPDATE mp_posts SET gone=gone+1 WHERE id=:id AND lock=:t', { ':id': postId, ':t': token });
      } else {
        // Logged without the person's id: only the kind of failure is needed to find the cause.
        console.error('broadcast: send failed', { code: code ?? null, timedOut: Boolean(error?.timedOut), message: String(error?.description || error?.message || '').slice(0, 120) });
        const kind = error?.timedOut ? 'timeout' : code != null ? `error ${code}` : 'other';
        await db.run('INSERT INTO mp_failures(post,uid,code,at) VALUES(:p,:u,:c,:t) ON CONFLICT(post,uid) DO UPDATE SET code=excluded.code, at=excluded.at', { ':p': postId, ':u': id, ':c': kind, ':t': now });
        await db.run('UPDATE mp_posts SET failed=failed+1 WHERE id=:id AND lock=:t', { ':id': postId, ':t': token });
        if (code === 400 && /message to copy not found/i.test(String(error?.description || error?.message || ''))) break;
      }
    }
    post = await getPost(db, postId);
    if (gap) await pause(gap);
  }
  post = await getPost(db, postId);
  const left = await remaining(db, post, ownerId);
  await db.run(`UPDATE mp_posts SET lock=0${left ? '' : ',state=\'done\''} WHERE id=:id AND lock=:t`, { ':id': postId, ':t': token });
  return { post: await getPost(db, postId), left, limited };
}

function progressMessage(post, left, limited) {
  const rows = left ? [[{ text: `▶️ Продолжить (${left})`, callback_data: `b${post.id}c` }]] : [];
  const text = progressText(post, left) + (limited ? '\n\n⏳ Telegram попросил подождать. Нажмите «Продолжить» через минуту.' : '');
  return { text, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } };
}

function lastAdNote(last, now) {
  if (!last) return '';
  const days = Math.floor((now - last) / DAY);
  return `\n\nПоследняя реклама была ${days === 0 ? 'сегодня' : days === 1 ? 'вчера' : `${days} дн. назад`}. Чтобы люди не отписывались, лучше не чаще раза в неделю.`;
}

// Returns true when the update was an owner broadcast action and is handled.
export async function handleOwnerBroadcast({ db, api, msg, cb, ownerId, now = Date.now(), open = MONETIZATION_OPEN }) {
  await ensureBroadcastTables(db);
  const send = (text, extra = {}) => api.sendMessage({ chat_id: ownerId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra });
  if (cb) {
    const m = /^b(\d+)([kryxscp])$/.exec(cb.data || '');
    if (!m) return false;
    const post = await getPost(db, Number(m[1])), act = m[2];
    try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {}
    const edit = async body => { try { await api.editMessageText({ chat_id: ownerId, message_id: cb.message.message_id, ...body }); } catch {} };
    if (!post) { await edit({ text: 'Этой рассылки больше нет.' }); return true; }
    // A new advertising send cannot be confirmed while the switch is off (see config.js).
    // A post already sending keeps going ('c'), and drafts can still be cancelled or edited.
    if (!open && post.kind === 'ad' && (act === 's' || act === 'y')) { await edit({ text: ADS_OFF_TEXT }); return true; }
    if (act === 'c') {
      if (post.state !== 'sending') { await edit(progressMessage(post, 0, false)); return true; }
      let r;
      try {
        r = await sendBatch({ db, api, postId: post.id, ownerId, now });
      } catch (error) {
        // Say what happened instead of leaving the owner's message unchanged.
        const reason = String(error?.message || error || '').slice(0, 160);
        console.error('broadcast: resume failed', { message: reason });
        await send(`⚠️ Не получилось продолжить рассылку. Попробуйте ещё раз через минуту.\n\nПричина: <code>${esc(reason)}</code>`);
        return true;
      }
      if (r.busy) { await send('Рассылка уже отправляется. Подождите пару минут и нажмите «Продолжить» снова.'); return true; }
      await edit(progressMessage(r.post, r.left, r.limited));
      return true;
    }
    if (post.state !== 'draft' && post.state !== 'confirm') { await edit({ text: post.state === 'cancelled' ? 'Эта рассылка отменена.' : 'Эта рассылка уже отправлена.' }); return true; }
    if (act === 'x') {
      await db.run('UPDATE mp_posts SET state=\'cancelled\' WHERE id=:id', { ':id': post.id });
      await setMode(db, ownerId, '');
      await edit({ text: '✖️ Рассылка отменена. Никому ничего не отправлено.' });
      return true;
    }
    if (act === 'k') {
      await setMode(db, ownerId, 'button', post.id);
      await send('Пришлите кнопку одной строкой: текст, черта и ссылка.\n\nНапример:\n<code>Открыть магазин | https://example.com</code>\n\n/cancel — отменить.');
      return true;
    }
    if (act !== 'y' && act !== 's' && post.state === 'confirm') { await db.run('UPDATE mp_posts SET state=\'draft\' WHERE id=:id', { ':id': post.id }); post.state = 'draft'; }
    if (act === 'p') { await edit(await controlMessage(db, post, ownerId)); return true; }
    if (act === 'r') {
      await db.run('UPDATE mp_posts SET btn_text=NULL,btn_url=NULL WHERE id=:id', { ':id': post.id });
      await showPreview(db, api, await getPost(db, post.id), ownerId);
      return true;
    }
    if (act === 's') {
      const n = await audienceSize(db, post.kind, ownerId);
      if (!n) { await send('Пока некому отправлять: кроме вас, ботом никто не пользовался.'); return true; }
      await db.run('UPDATE mp_posts SET state=\'confirm\' WHERE id=:id', { ':id': post.id });
      await edit({ text: `Точно отправить ${post.kind === 'ad' ? 'рекламу' : 'объявление'} <b>${n}</b> чел.? Отменить после отправки будет нельзя.`, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '✅ Да, отправить', callback_data: `b${post.id}y` }], [{ text: '← Назад', callback_data: `b${post.id}p` }, { text: '✖️ Отменить', callback_data: `b${post.id}x` }]] } });
      return true;
    }
    if (act === 'y') {
      if (post.state !== 'confirm') { await edit(await controlMessage(db, post, ownerId)); return true; }
      await db.run('UPDATE mp_posts SET state=\'sending\',started=:now WHERE id=:id AND state=\'confirm\'', { ':now': now, ':id': post.id });
      await setMode(db, ownerId, '');
      await edit({ text: '📤 Отправляю…' });
      const r = await sendBatch({ db, api, postId: post.id, ownerId, now });
      if (!r.busy) await edit(progressMessage(r.post, r.left, r.limited));
      return true;
    }
    return true;
  }
  if (!msg) return false;
  const text = typeof msg.text === 'string' ? msg.text.trim() : '';
  if (text === NEWS_COMMAND || text === AD_COMMAND) {
    const ad = text === AD_COMMAND;
    if (ad && !open) { await send(ADS_OFF_TEXT); return true; }
    await setMode(db, ownerId, ad ? 'ad' : 'news');
    let note = '';
    if (ad) { const row = await db.get('SELECT MAX(started) AS t FROM mp_posts WHERE kind=\'ad\' AND state IN (\'sending\',\'done\')', {}); note = lastAdNote(Number(row?.t) || 0, now); }
    await send(`${ad ? '🛍 <b>Реклама</b>' : '📢 <b>Объявление для всех</b>'}\n\nПришлите сообщение так, как его должны увидеть люди. Оформляйте как обычно в Telegram: жирный, курсив, ссылки, спойлеры, эмодзи. Можно приложить одно фото или видео с подписью.\n\nСверху я сам добавлю жирную строку «${ad ? AD_HEAD : NEWS_HEAD}»${ad ? '' : ', а ваш текст уберу под цитату'}. Сначала покажу, как это будет выглядеть, и спрошу подтверждение.${ad ? `\n\nПод рекламой будет кнопка «Отключить рекламу» за ${NO_ADS_PRICE} ⭐.` : ''}${note}\n\n/cancel — отменить.`);
    return true;
  }
  const state = await getMode(db, ownerId);
  if (!state.mode) return false;
  if (text.startsWith('/')) {
    await setMode(db, ownerId, '');
    if (state.post) await db.run('UPDATE mp_posts SET state=\'cancelled\' WHERE id=:id AND state IN (\'draft\',\'confirm\')', { ':id': state.post });
    if (text === CANCEL_COMMAND) { await send('✖️ Отменено. Никому ничего не отправлено.'); return true; }
    return false;
  }
  if (state.mode === 'button') {
    const button = parseButton(msg.text);
    if (!button) { await send('Не получилось разобрать. Пришлите так:\n<code>Текст кнопки | https://ссылка</code>\n\n/cancel — отменить.'); return true; }
    await db.run('UPDATE mp_posts SET btn_text=:t,btn_url=:u WHERE id=:id', { ':t': button.text, ':u': button.url, ':id': state.post });
    await setMode(db, ownerId, '');
    await showPreview(db, api, await getPost(db, state.post), ownerId);
    return true;
  }
  if (msg.media_group_id) { await send('Альбом из нескольких фото разослать нельзя. Пришлите одно фото или видео с подписью.'); return true; }
  const kind = state.mode === 'ad' ? 'ad' : 'news';
  const body = messageBody(msg);
  if (!body) { await send('Такое сообщение разослать нельзя. Пришлите текст или одно фото / видео с подписью.\n\n/cancel — отменить.'); return true; }
  const over = overLimit(kind, body);
  if (over) { await send(`Сообщение длиннее, чем позволяет Telegram${body.media ? ' для подписи к фото или видео' : ''}. Сократите его на ${over} симв. и пришлите заново.\n\n/cancel — отменить.`); return true; }
  await db.run('INSERT INTO mp_posts(kind,src,created,body) VALUES(:k,:s,:now,:b)', { ':k': kind, ':s': msg.message_id, ':now': now, ':b': JSON.stringify(body) });
  const post = await db.get('SELECT * FROM mp_posts WHERE src=:s ORDER BY id DESC LIMIT 1', { ':s': msg.message_id });
  await setMode(db, ownerId, '');
  await showPreview(db, api, post, ownerId);
  return true;
}

// Ads off for this person after an active payment. The "no ads" flag that the audience
// check reads follows their payments (see syncNoAds).
export async function turnAdsOff(db, uid, postId = 0) {
  await ensureBroadcastTables(db);
  if (postId) await db.run('INSERT OR IGNORE INTO mp_optouts(post,uid) VALUES(:p,:u)', { ':p': postId, ':u': uid });
  await syncNoAds(db, uid);
}

// Active means: recorded, not refunded, and checked as a proper payment.
export async function hasNoAds(db, uid) {
  await ensureBroadcastTables(db);
  return Boolean(await db.get("SELECT 1 AS found FROM mp_payments WHERE uid=:u AND refunded=0 AND status='paid' LIMIT 1", { ':u': uid }));
}

async function syncNoAds(db, uid) {
  const on = (await hasNoAds(db, uid)) ? 1 : 0;
  await db.run('INSERT INTO mp_prefs(id,no_ads) VALUES(:u,:on) ON CONFLICT(id) DO UPDATE SET no_ads=excluded.no_ads', { ':u': uid, ':on': on });
}

// The first press on a post's link button is counted, then the button turns
// into the real link in that person's message: the next press opens it.
export async function openPostLink({ db, api, cb, uid, ownerId, now = Date.now(), lang = 'ru' }) {
  await ensureBroadcastTables(db);
  const id = Number(cb.data.slice(1)), post = await getPost(db, id);
  if (!post?.btn_url) { try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {} return; }
  if (uid !== ownerId) await db.run('INSERT OR IGNORE INTO mp_clicks(post,uid,at) VALUES(:p,:u,:now)', { ':p': id, ':u': uid, ':now': now });
  const rows = (cb.message?.reply_markup?.inline_keyboard || []).map(row => row.map(b => (b.callback_data === cb.data ? { text: b.text, url: post.btn_url } : b)));
  try { await api.answerCallbackQuery({ callback_query_id: cb.id, text: t(lang, S.linkAgain) }); } catch {}
  if (rows.length && api.editMessageReplyMarkup) { try { await api.editMessageReplyMarkup({ chat_id: uid, message_id: cb.message.message_id, reply_markup: { inline_keyboard: rows } }); } catch {} }
}

// Results of the last posts for the owner: delivered, link presses, ads turned off.
export async function postsReport(db, now = Date.now()) {
  await ensureBroadcastTables(db);
  await pruneOldClicks(db, now).catch(() => {});
  await prunePayments(db, now).catch(() => {});
  const posts = await db.all("SELECT p.*,(SELECT COUNT(*) FROM mp_clicks c WHERE c.post=p.id) + p.clicks_kept AS clicks,(SELECT COUNT(*) FROM mp_optouts o WHERE o.post=p.id) AS optouts FROM mp_posts p WHERE p.state IN ('sending','done') ORDER BY p.id DESC LIMIT 10", {});
  if (!posts.length) return '📬 Рассылок пока не было.\n\n/post — объявление, /ad — реклама.';
  const date = t => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Belgrade' });
  const pct = (a, b) => (b ? ` (${Math.round(100 * a / b)}%)` : '');
  const lines = ['📬 <b>Итоги рассылок</b>', ''];
  for (const p of posts) {
    lines.push(`${p.kind === 'ad' ? '🛍 Реклама' : '📢 Объявление'} · ${date(p.started || p.created)}${p.state === 'sending' ? ' · <i>не дослана</i>' : ''}`);
    lines.push(`Доставлено: <b>${p.sent}</b>${p.gone ? ` · заблокировали бота: ${p.gone}` : ''}`);
    const kinds = await db.all('SELECT code, COUNT(*) AS n FROM mp_failures WHERE post=:p GROUP BY code ORDER BY n DESC', { ':p': p.id });
    if (kinds.length) lines.push(`Не дошло: ${kinds.map(k => `${k.n} (${esc(k.code)})`).join(', ')}`);
    if (p.btn_url) lines.push(`Нажали на кнопку «${esc(p.btn_text)}»: <b>${p.clicks}</b>${pct(p.clicks, p.sent)}`);
    if (p.kind === 'ad') lines.push(`Купили «без рекламы»: ${p.optouts}${pct(p.optouts, p.sent)}`);
    lines.push('');
  }
  lines.push('<i>Каждого человека считаем один раз, сколько бы он ни нажимал.</i>');
  return lines.join('\n');
}

// Buttons that resume posts stuck in 'sending' (a batch that never finished), for the owner's /posts report.
export async function stuckPostButtons(db) {
  const rows = await db.all("SELECT id FROM mp_posts WHERE state='sending' ORDER BY id DESC LIMIT 5", {});
  return rows.map(r => [{ text: `▶️ Продолжить рассылку №${r.id}`, callback_data: `b${r.id}c` }]);
}

// Someone who blocked the bot and came back gets posts again.
export async function markReachable(db, uid) {
  await db.run('UPDATE mp_prefs SET blocked=0 WHERE id=:u AND blocked=1', { ':u': uid });
}

export async function adsOffCount(db) {
  await ensureBroadcastTables(db);
  return Number((await db.get('SELECT COUNT(*) AS n FROM mp_prefs WHERE no_ads=1', {}))?.n) || 0;
}

// ── Paid "no ads" (Telegram Stars) ──────────────────────────────────────────

// The invoice payload: "noads:<post>:<nonce>". The nonce identifies the newest invoice.
const PAYLOAD = /^noads:(\d{1,9}):([a-z0-9]{6,24})$/;
const newNonce = now => now.toString(36) + Math.random().toString(36).slice(2, 10);

// The button under an ad: sends the invoice, or says ads are already off. The newest
// invoice replaces the older ones, so two open invoices cannot both be paid.
export async function offerNoAds({ db, api, cb, uid, now = Date.now(), open = MONETIZATION_OPEN, lang = 'ru' }) {
  await ensureBroadcastTables(db);
  const postId = Number(cb.data.slice(NO_ADS.length)) || 0;
  if (await hasNoAds(db, uid)) {
    try { await api.answerCallbackQuery({ callback_query_id: cb.id, text: t(lang, S.noAdsAlreadyOff), show_alert: true }); } catch {}
    return;
  }
  // No new sale while the switch is off (see config.js). Existing invoices are unaffected.
  if (!open) {
    try { await api.answerCallbackQuery({ callback_query_id: cb.id, text: t(lang, S.noAdsUnavailable), show_alert: true }); } catch {}
    return;
  }
  try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {}
  const nonce = newNonce(now);
  await db.run('INSERT INTO mp_invoices(uid,nonce,post,at) VALUES(:u,:n,:p,:now) ON CONFLICT(uid) DO UPDATE SET nonce=excluded.nonce,post=excluded.post,at=excluded.at', { ':u': uid, ':n': nonce, ':p': postId, ':now': now });
  await api.sendInvoice({ chat_id: uid, title: t(lang, S.noAdsTitle), description: t(lang, S.noAdsDescription), payload: `${NO_ADS_PAYLOAD}:${postId}:${nonce}`, currency: 'XTR', prices: [{ label: t(lang, S.noAdsLabel), amount: NO_ADS_PRICE }] });
}

// Telegram asks right before the payment whether the bot accepts it. Accepted only for
// the newest invoice of this person, in Stars, for the right amount, and only while
// the person has no active "no ads".
export async function answerCheckout({ db, api, query }) {
  await ensureBroadcastTables(db);
  const uid = Number(query?.from?.id);
  const lang = langOf(query?.from?.language_code);
  const match = PAYLOAD.exec(String(query?.invoice_payload || ''));
  const reply = (ok, error_message) => api.answerPreCheckoutQuery(ok
    ? { pre_checkout_query_id: query.id, ok: true }
    : { pre_checkout_query_id: query.id, ok: false, error_message });
  if (query?.currency !== 'XTR' || query?.total_amount !== NO_ADS_PRICE || !match || !Number.isSafeInteger(uid)) return reply(false, t(lang, S.noAdsStale));
  if (await hasNoAds(db, uid)) return reply(false, t(lang, S.noAdsRepeat));
  const invoice = await db.get('SELECT nonce FROM mp_invoices WHERE uid=:u', { ':u': uid });
  if (invoice?.nonce !== match[2]) return reply(false, t(lang, S.noAdsStale));
  return reply(true);
}

// A payment is recorded first, under its Telegram charge id, so a repeated message
// finds the record and changes nothing new. A payment that does not match our invoice
// is recorded as 'check': nobody gets "no ads" from it, and the owner decides.
export async function paymentDone({ db, api, msg, uid, ownerId, now = Date.now(), lang = 'ru' }) {
  await ensureBroadcastTables(db);
  const pay = msg.successful_payment || {};
  const charge = String(pay.telegram_payment_charge_id || '');
  const match = PAYLOAD.exec(String(pay.invoice_payload || ''));
  const postId = match ? Number(match[1]) : 0;
  const amount = Number(pay.total_amount) || 0;
  if (!charge) {
    await api.sendMessage({ chat_id: uid, text: t(lang, S.paidNoId) });
    await api.sendMessage({ chat_id: ownerId, text: `Оплата от ${uid} пришла без номера операции. Проверьте её в Telegram Stars.` });
    return;
  }
  const known = await db.get('SELECT charge FROM mp_payments WHERE charge=:c', { ':c': charge });
  if (!known) {
    const valid = pay.currency === 'XTR' && amount === NO_ADS_PRICE && Boolean(match);
    await db.run("INSERT OR IGNORE INTO mp_payments(charge,uid,amount,post,at,refunded,status,ref_id,refund_state,notice) VALUES(:c,:u,:a,:p,:now,0,:s,:o,'none','')", { ':c': charge, ':u': uid, ':a': amount, ':p': postId, ':now': now, ':s': valid ? 'paid' : 'check', ':o': newOid(now) });
  }
  // Access is derived from the recorded payment, so this is safe to repeat after a crash.
  const { outcome } = await settlePayment({ db, api, charge, postId });
  // The message still to send is kept in 'notice' until it has gone out. A repeated delivery
  // therefore re-sends a message whose first send failed, and nothing else.
  if (!known && ['active', 'repeat', 'check'].includes(outcome)) {
    await db.run('UPDATE mp_payments SET notice=:n WHERE charge=:c', { ':n': outcome, ':c': charge });
  }
  const row = await db.get('SELECT ref_id,amount,notice FROM mp_payments WHERE charge=:c', { ':c': charge });
  if (row?.notice === 'active') {
    await api.sendMessage({ chat_id: uid, text: t(lang, S.noAdsDone) });
    await db.run("UPDATE mp_payments SET notice='' WHERE charge=:c", { ':c': charge });
  } else if (row?.notice === 'repeat' || row?.notice === 'check') {
    // The owner's notice goes first and is cleared only after it was sent.
    const text = row.notice === 'repeat'
      ? `Повторная оплата от ${uid} (${amount} ⭐). Реклама у этого человека уже отключена. Автоматически ничего не возвращено. Если нужно вернуть, нажмите кнопку.`
      : `Оплата от ${uid} (${amount} ⭐) не совпала с нашим счётом: валюта, сумма или счёт не те. Проверьте и при необходимости верните.`;
    await api.sendMessage({ chat_id: ownerId, text, reply_markup: refundMarkup(amount, row.ref_id) });
    await db.run("UPDATE mp_payments SET notice='' WHERE charge=:c", { ':c': charge });
    const personText = row.notice === 'repeat'
      ? t(lang, S.paidDuplicate, { amount })
      : t(lang, S.paidMismatch);
    await api.sendMessage({ chat_id: uid, text: personText }).catch(() => {});
  }
}

// The owner's refund button. It carries the payment's permanent id, so it can only ever
// refund the payment it was created for.
export const refundMarkup = (amount, ref_id) => ({ inline_keyboard: [[{ text: `↩️ Вернуть ${amount} ⭐`, callback_data: `ro${ref_id}` }]] });

// Brings a recorded payment to its final state. Running it again changes nothing that
// is not changed already: no second refund and no second "no ads" change.
async function settlePayment({ db, api, charge, postId = 0 }) {
  const row = await db.get('SELECT uid,status,refunded FROM mp_payments WHERE charge=:c', { ':c': charge });
  if (!row) return { outcome: 'missing' };
  if (row.refunded) { await syncNoAds(db, row.uid); return { outcome: 'refunded' }; }
  if (row.status !== 'paid') return { outcome: 'check' };
  // Another unrefunded, valid payment of this person already gives "no ads": this one is the repeat.
  // (Compared by charge id, not row order: row numbers can be reused.)
  const earlier = await db.get("SELECT 1 AS found FROM mp_payments WHERE uid=:u AND refunded=0 AND status='paid' AND charge<>:c LIMIT 1", { ':u': row.uid, ':c': charge });
  // The bot never refunds by itself: the repeat stays recorded as paid until the owner decides.
  if (earlier) return { outcome: 'repeat' };
  await turnAdsOff(db, row.uid, postId);
  return { outcome: 'active' };
}

// /paysupport: Telegram requires it for bots that take Stars. The person's
// words go to the owner with a refund button.
export async function paySupport({ db, api, msg, uid, ownerId, lang = 'ru' }) {
  await ensureBroadcastTables(db);
  const words = String(msg.text || '').replace(/^\/paysupport(@\w+)?/i, '').trim();
  if (!words) {
    await api.sendMessage({ chat_id: uid, text: t(lang, S.paysupportAsk) });
    return;
  }
  const pay = await db.get('SELECT ref_id,charge,amount,refunded,status FROM mp_payments WHERE uid=:u ORDER BY at DESC, charge DESC LIMIT 1', { ':u': uid });
  const lines = [`💬 <b>Вопрос по оплате</b> от пользователя <code>${uid}</code>${msg.from?.username ? ` (@${esc(msg.from.username)})` : ''}:`, '', esc(words.slice(0, 1500)), ''];
  lines.push(pay ? `Оплата: ${pay.amount} ⭐${pay.refunded ? ' — уже возвращена' : ''}${pay.status === 'check' ? ' — нужна проверка' : ''}` : 'Оплат от этого пользователя нет.');
  const markup = pay && !pay.refunded ? refundMarkup(pay.amount, pay.ref_id) : undefined;
  await api.sendMessage({ chat_id: ownerId, text: lines.join('\n'), parse_mode: 'HTML', reply_markup: markup });
  await api.sendMessage({ chat_id: uid, text: t(lang, S.paysupportSent) });
}

// Owner's refund button: returns the newest payment that is not refunded yet. "No ads"
// stays on when the person has another active payment.
// Owner's refund buttons. 'rp<n>' refunds exactly the payment with that row number;
// 'rf<uid>' (buttons sent before this version) refunds the newest unrefunded payment of that person.
// Refund states (refund_state). Each change is a compare-and-set: it applies only if the
// state is still the one we read, so two taps cannot both refund.
//   none            - nothing started
//   pending:<t>:<ms> - a refund is in progress (t: token, ms: when it started)
//   unknown         - Telegram gave no answer: the outcome is not known, a retry is allowed
//   telegram_done   - Telegram returned the Stars; the local record is still to be finished
//   refunded=1      - finished
const PENDING_MS = 10 * 60 * 1000;
// Telegram answers with an error object that has a description. Network failures do not.
const isTelegramRefusal = error => Boolean(error) && typeof error.description === 'string' && error.description !== '';

async function setRefundState(db, ref_id, from, to) {
  await db.run('UPDATE mp_payments SET refund_state=:to WHERE ref_id=:o AND refunded=0 AND refund_state=:from', { ':o': ref_id, ':from': from, ':to': to });
  const now = await db.get('SELECT refund_state AS s FROM mp_payments WHERE ref_id=:o', { ':o': ref_id });
  return now?.s === to;
}

export async function refundNoAds({ db, api, cb, ownerId, now = Date.now() }) {
  await ensureBroadcastTables(db);
  const answer = async text => { try { await api.answerCallbackQuery({ callback_query_id: cb.id, text, show_alert: true }); } catch {} };
  const data = String(cb.data || '');
  // Buttons from earlier versions (rf<uid>, rp<row>) cannot prove which payment they meant: refused.
  if (!data.startsWith('ro')) { await answer('Эта кнопка устарела и не относится к оплате. Проверьте оплату в Telegram Stars и откройте актуальное сообщение о ней.'); return; }
  const pay = await db.get('SELECT uid,charge,amount,refunded,refund_state FROM mp_payments WHERE ref_id=:o', { ':o': data.slice(2) });
  if (!pay) { await answer('Оплата не найдена: кнопка устарела. Проверьте оплату в Telegram Stars.'); return; }
  if (pay.refunded) { await answer('Эта оплата уже возвращена.'); return; }
  const ref_id = data.slice(2);
  const state = String(pay.refund_state || 'none');
  if (state === 'telegram_done') {
    // Telegram already returned the Stars: only the local record is finished. No second refund.
    await finishRefund({ db, api, pay, ref_id, answer, from: state });
    return;
  }
  const stale = /^pending:[^:]+:(\d+)$/.exec(state);
  if (state.startsWith('pending:') && !(stale && Number(stale[1]) < now - PENDING_MS)) {
    await answer('Возврат этой оплаты уже выполняется. Подождите и проверьте в Telegram Stars.');
    return;
  }
  // Claim: from the state we read, to our own pending state.
  const token = `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const claimed = `pending:${token}:${now}`;
  let owned;
  try { owned = await setRefundState(db, ref_id, state, claimed); }
  catch { await answer('Не удалось обновить базу. Telegram не вызывался, нажмите кнопку ещё раз.'); return; }
  if (!owned) { await answer('Возврат этой оплаты уже выполняется. Подождите и проверьте в Telegram Stars.'); return; }
  try {
    await api.refundStarPayment({ user_id: pay.uid, telegram_payment_charge_id: pay.charge });
  } catch (error) {
    if (isTelegramRefusal(error)) {
      // Telegram refused this request. An earlier request with no answer may still have returned the
      // Stars, so after one the record stays 'unknown' instead of going back to 'none' (nothing returned).
      const back = state === 'none' ? 'none' : 'unknown';
      try { await setRefundState(db, ref_id, claimed, back); } catch {}
      await answer(back === 'none'
        ? `Telegram отклонил возврат: ${error.description}. Звёзды не возвращены.`
        : `Telegram отклонил повторный возврат: ${error.description}. Звёзды могли вернуться раньше: проверьте в Telegram Stars.`);
    } else {
      // No answer: the Stars may or may not have been returned. Nothing is assumed; a retry is safe.
      try { await setRefundState(db, ref_id, claimed, 'unknown'); } catch {}
      await answer('Ответа от Telegram не получено, результат неизвестен. Звёзды могли не вернуться. Проверьте в Telegram Stars; повторное нажатие безопасно — Telegram не вернёт одну оплату дважды.');
    }
    return;
  }
  // Telegram returned the Stars. Record that before anything else.
  try { await setRefundState(db, ref_id, claimed, 'telegram_done'); }
  catch { await answer('Звёзды возвращены Telegram, но запись в базе не обновилась. Нажмите кнопку ещё раз: возврат повторно не отправится.'); return; }
  await finishRefund({ db, api, pay, ref_id, answer, from: 'telegram_done' });
}

// Finishes a refund that Telegram has already done: marks the payment refunded and syncs "no ads".
async function finishRefund({ db, api, pay, ref_id, answer }) {
  try {
    await db.run("UPDATE mp_payments SET refunded=1, refund_state='done' WHERE ref_id=:o", { ':o': ref_id });
    await syncNoAds(db, pay.uid);
  } catch {
    await answer('Звёзды возвращены Telegram, но запись в базе не обновилась. Нажмите кнопку ещё раз: возврат повторно не отправится.');
    return;
  }
  const stillOff = await hasNoAds(db, pay.uid);
  try {
    const lang = await storedLang(db, pay.uid);
    await api.sendMessage({ chat_id: pay.uid, text: t(lang, S.refundedNotice, { amount: pay.amount, tail: t(lang, stillOff ? S.refundedStillOff : S.refundedOn) }) });
  } catch {}
  await answer(`Готово: ${pay.amount} ⭐ возвращены пользователю ${pay.uid}.`);
}

export async function starsTotal(db) {
  try { return Number((await db.get('SELECT COALESCE(SUM(amount),0) AS n FROM mp_payments WHERE refunded=0', {}))?.n) || 0; } catch { return 0; }
}
