// Owner-only announcements and ads. The owner writes a normal Telegram message
// (any formatting, one photo or video); the bot copies that exact message to
// every user, so the formatting stays as written. Ads carry a button that
// turns ads off for that person. Sending goes in batches, so a large audience
// is never sent in one long run, and every user is marked before the send, so
// nobody gets the same post twice.
const TABLES = [
  'CREATE TABLE IF NOT EXISTS mp_prefs(id INTEGER PRIMARY KEY,no_ads INTEGER NOT NULL DEFAULT 0,blocked INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS mp_posts(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,src INTEGER NOT NULL,btn_text TEXT,btn_url TEXT,state TEXT NOT NULL DEFAULT \'draft\',created INTEGER NOT NULL,started INTEGER NOT NULL DEFAULT 0,cursor INTEGER NOT NULL DEFAULT 0,sent INTEGER NOT NULL DEFAULT 0,failed INTEGER NOT NULL DEFAULT 0,gone INTEGER NOT NULL DEFAULT 0,lock INTEGER NOT NULL DEFAULT 0)',
  // Who pressed a post's link button, and who turned ads off under which ad: one row per person.
  'CREATE TABLE IF NOT EXISTS mp_clicks(post INTEGER NOT NULL,uid INTEGER NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(post,uid))',
  'CREATE TABLE IF NOT EXISTS mp_optouts(post INTEGER NOT NULL,uid INTEGER NOT NULL,PRIMARY KEY(post,uid))',
  'CREATE TABLE IF NOT EXISTS mp_owner_state(id INTEGER PRIMARY KEY,mode TEXT NOT NULL DEFAULT \'\',post INTEGER NOT NULL DEFAULT 0)',
];
export const BROADCAST_TABLES = ['mp_prefs', 'mp_posts', 'mp_owner_state', 'mp_clicks', 'mp_optouts'];
export const POSTS_COMMAND = '/posts';
export const NEWS_COMMAND = '/post', AD_COMMAND = '/ad', CANCEL_COMMAND = '/cancel';
export const NO_ADS = 'na';
export const BATCH = 100;
const DAY = 24 * 3600 * 1000;

export async function ensureBroadcastTables(db) { for (const sql of TABLES) await db.run(sql, {}); }

const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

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
  if (post.kind === 'ad') rows.push([{ text: '🙈 Не показывать рекламу', callback_data: `${NO_ADS}${post.id}` }]);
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
  if (post.kind === 'ad') lines.push('', 'Под рекламой будет кнопка «Не показывать рекламу».');
  lines.push('', '<i>Не удаляйте своё сообщение, пока рассылка не закончится: бот пересылает именно его.</i>');
  const rows = [
    [{ text: post.btn_url ? '🔗 Изменить кнопку' : '🔗 Добавить кнопку-ссылку', callback_data: `b${post.id}k` }],
  ];
  if (post.btn_url) rows.push([{ text: '🗑 Убрать кнопку', callback_data: `b${post.id}r` }]);
  rows.push([{ text: `✅ Отправить (${n})`, callback_data: `b${post.id}s` }, { text: '✖️ Отменить', callback_data: `b${post.id}x` }]);
  return { text: lines.join('\n'), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows }, link_preview_options: { is_disabled: true } };
}

async function showPreview(db, api, post, ownerId) {
  await api.copyMessage({ chat_id: ownerId, from_chat_id: ownerId, message_id: post.src, reply_markup: postMarkup(post) });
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
export async function sendBatch({ db, api, postId, ownerId, now = Date.now(), batch = BATCH, gap = 40 }) {
  const token = now * 1000 + Math.floor(Math.random() * 1000);
  await db.run('UPDATE mp_posts SET lock=:t WHERE id=:id AND state=\'sending\' AND lock<:stale', { ':t': token, ':id': postId, ':stale': (now - 120000) * 1000 });
  let post = await getPost(db, postId);
  if (!post || post.lock !== token) return { busy: true, post };
  const users = await db.all(`SELECT a.id FROM mp_activity a LEFT JOIN mp_prefs p ON p.id=a.id WHERE a.id>:cursor AND ${audienceWhere(post.kind)} ORDER BY a.id LIMIT :limit`, { ':owner': ownerId, ':cursor': post.cursor, ':limit': batch });
  let limited = false;
  for (const { id } of users) {
    await db.run('UPDATE mp_posts SET cursor=:c WHERE id=:id', { ':c': id, ':id': postId });
    try {
      await api.copyMessage({ chat_id: id, from_chat_id: ownerId, message_id: post.src, reply_markup: postMarkup(post) });
      await db.run('UPDATE mp_posts SET sent=sent+1 WHERE id=:id', { ':id': postId });
    } catch (error) {
      const code = error?.error_code ?? error?.code;
      if (code === 429) {
        await db.run('UPDATE mp_posts SET cursor=:c WHERE id=:id', { ':c': post.cursor, ':id': postId });
        limited = true; break;
      }
      if (code === 403 || (code === 400 && /chat not found|user is deactivated/i.test(String(error?.description || error?.message || '')))) {
        await db.run('INSERT INTO mp_prefs(id,blocked) VALUES(:u,1) ON CONFLICT(id) DO UPDATE SET blocked=1', { ':u': id });
        await db.run('UPDATE mp_posts SET gone=gone+1 WHERE id=:id', { ':id': postId });
      } else {
        await db.run('UPDATE mp_posts SET failed=failed+1 WHERE id=:id', { ':id': postId });
        if (code === 400 && /message to copy not found/i.test(String(error?.description || error?.message || ''))) break;
      }
    }
    post = await getPost(db, postId);
    if (gap) await pause(gap);
  }
  post = await getPost(db, postId);
  const left = await remaining(db, post, ownerId);
  await db.run(`UPDATE mp_posts SET lock=0${left ? '' : ',state=\'done\''} WHERE id=:id`, { ':id': postId });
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
export async function handleOwnerBroadcast({ db, api, msg, cb, ownerId, now = Date.now() }) {
  await ensureBroadcastTables(db);
  const send = (text, extra = {}) => api.sendMessage({ chat_id: ownerId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra });
  if (cb) {
    const m = /^b(\d+)([kryxscp])$/.exec(cb.data || '');
    if (!m) return false;
    const post = await getPost(db, Number(m[1])), act = m[2];
    try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {}
    const edit = async body => { try { await api.editMessageText({ chat_id: ownerId, message_id: cb.message.message_id, ...body }); } catch {} };
    if (!post) { await edit({ text: 'Этой рассылки больше нет.' }); return true; }
    if (act === 'c') {
      if (post.state !== 'sending') { await edit(progressMessage(post, 0, false)); return true; }
      const r = await sendBatch({ db, api, postId: post.id, ownerId, now });
      if (!r.busy) await edit(progressMessage(r.post, r.left, r.limited));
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
    await setMode(db, ownerId, ad ? 'ad' : 'news');
    let note = '';
    if (ad) { const row = await db.get('SELECT MAX(started) AS t FROM mp_posts WHERE kind=\'ad\' AND state IN (\'sending\',\'done\')', {}); note = lastAdNote(Number(row?.t) || 0, now); }
    await send(`${ad ? '💼 <b>Реклама</b>' : '📢 <b>Объявление для всех</b>'}\n\nПришлите сообщение так, как его должны увидеть люди. Оформляйте как обычно в Telegram: жирный, курсив, ссылки, цитаты, спойлеры, эмодзи. Можно приложить одно фото или видео с подписью.\n\nСначала я покажу, как оно будет выглядеть, и спрошу подтверждение.${ad ? '\n\nПод рекламой будет кнопка «Не показывать рекламу».' : ''}${note}\n\n/cancel — отменить.`);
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
  await db.run('INSERT INTO mp_posts(kind,src,created) VALUES(:k,:s,:now)', { ':k': kind, ':s': msg.message_id, ':now': now });
  const post = await db.get('SELECT * FROM mp_posts WHERE src=:s ORDER BY id DESC LIMIT 1', { ':s': msg.message_id });
  await setMode(db, ownerId, '');
  await showPreview(db, api, post, ownerId);
  return true;
}

// A user turns ads off from the button under an ad.
export async function turnAdsOff(db, uid, postId = 0) {
  await ensureBroadcastTables(db);
  await db.run('INSERT INTO mp_prefs(id,no_ads) VALUES(:u,1) ON CONFLICT(id) DO UPDATE SET no_ads=1', { ':u': uid });
  if (postId) await db.run('INSERT OR IGNORE INTO mp_optouts(post,uid) VALUES(:p,:u)', { ':p': postId, ':u': uid });
}

// The first press on a post's link button is counted, then the button turns
// into the real link in that person's message: the next press opens it.
export async function openPostLink({ db, api, cb, uid, ownerId, now = Date.now() }) {
  await ensureBroadcastTables(db);
  const id = Number(cb.data.slice(1)), post = await getPost(db, id);
  if (!post?.btn_url) { try { await api.answerCallbackQuery({ callback_query_id: cb.id }); } catch {} return; }
  if (uid !== ownerId) await db.run('INSERT OR IGNORE INTO mp_clicks(post,uid,at) VALUES(:p,:u,:now)', { ':p': id, ':u': uid, ':now': now });
  const rows = (cb.message?.reply_markup?.inline_keyboard || []).map(row => row.map(b => (b.callback_data === cb.data ? { text: b.text, url: post.btn_url } : b)));
  try { await api.answerCallbackQuery({ callback_query_id: cb.id, text: 'Нажмите кнопку ещё раз — откроется ссылка.' }); } catch {}
  if (rows.length && api.editMessageReplyMarkup) { try { await api.editMessageReplyMarkup({ chat_id: uid, message_id: cb.message.message_id, reply_markup: { inline_keyboard: rows } }); } catch {} }
}

// Results of the last posts for the owner: delivered, link presses, ads turned off.
export async function postsReport(db, now = Date.now()) {
  await ensureBroadcastTables(db);
  const posts = await db.all("SELECT p.*,(SELECT COUNT(*) FROM mp_clicks c WHERE c.post=p.id) AS clicks,(SELECT COUNT(*) FROM mp_optouts o WHERE o.post=p.id) AS optouts FROM mp_posts p WHERE p.state IN ('sending','done') ORDER BY p.id DESC LIMIT 10", {});
  if (!posts.length) return '📬 Рассылок пока не было.\n\n/post — объявление, /ad — реклама.';
  const date = t => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Belgrade' });
  const pct = (a, b) => (b ? ` (${Math.round(100 * a / b)}%)` : '');
  const lines = ['📬 <b>Итоги рассылок</b>', ''];
  for (const p of posts) {
    lines.push(`${p.kind === 'ad' ? '💼 Реклама' : '📢 Объявление'} · ${date(p.started || p.created)}${p.state === 'sending' ? ' · <i>не дослана</i>' : ''}`);
    lines.push(`Доставлено: <b>${p.sent}</b>${p.gone ? ` · заблокировали бота: ${p.gone}` : ''}`);
    if (p.btn_url) lines.push(`Нажали на кнопку «${esc(p.btn_text)}»: <b>${p.clicks}</b>${pct(p.clicks, p.sent)}`);
    if (p.kind === 'ad') lines.push(`Отключили рекламу: ${p.optouts}${pct(p.optouts, p.sent)}`);
    lines.push('');
  }
  lines.push('<i>Каждого человека считаем один раз, сколько бы он ни нажимал.</i>');
  return lines.join('\n');
}

// Someone who blocked the bot and came back gets posts again.
export async function markReachable(db, uid) {
  await db.run('UPDATE mp_prefs SET blocked=0 WHERE id=:u AND blocked=1', { ':u': uid });
}

export async function adsOffCount(db) {
  await ensureBroadcastTables(db);
  return Number((await db.get('SELECT COUNT(*) AS n FROM mp_prefs WHERE no_ads=1', {}))?.n) || 0;
}
