import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeImmich, startApp, assetId, TOKEN, ALBUM, MiB } from './media-harness.mjs';

/* A gallery video can be given a YouTube link; the gallery then plays it through YouTube. */
const PHOTO = assetId(1), VIDEO = assetId(2), OTHER = assetId(3), YT = 'dQw4w9WgXcQ';
let imm, app;
const H = { 'x-admin-token': TOKEN, 'content-type': 'application/json' };
const J = { 'content-type': 'application/json' };

before(async () => {
  imm = await fakeImmich([
    { id: PHOTO, video: false, size: 5 * MiB },
    { id: VIDEO, video: true, size: 100 * MiB, playback: 50 * MiB },
    { id: OTHER, video: true, size: 100 * MiB, playback: 50 * MiB },
  ]);
  app = await startApp(imm.url);
  for (const g of [{ slug: 'open' }, { slug: 'second' }, { slug: 'pw', password: 'sesame-123' }, { slug: 'emailed', requireEmail: true }, { slug: 'draft', publish: false }]) {
    const r = await fetch(app.base + '/api/admin/galleries', { method: 'POST', headers: H, body: JSON.stringify({ title: g.slug, albumId: ALBUM, ...g }) });
    assert.equal(r.status, 201, await r.text());
  }
});
after(() => { app?.stop(); imm?.close(); });

const save = (url, id = VIDEO, headers = H) =>
  fetch(app.base + `/api/admin/videos/${id}/youtube`, { method: 'PUT', headers, body: JSON.stringify({ url }) });
const visitor = async (path, headers = {}) => (await (await fetch(app.base + path, { headers })).json()).assets;
const linkOf = (list, id = VIDEO) => list.find(a => a.id === id).youtubeId;
const adminList = () => visitor(`/api/admin/albums/${ALBUM}/assets`, H);

test('every usual form of a YouTube video link stores its id', async () => {
  for (const url of [
    `https://www.youtube.com/watch?v=${YT}`, `https://youtube.com/watch?v=${YT}&t=42s&list=PL123`, `https://m.youtube.com/watch?v=${YT}`,
    `https://music.youtube.com/watch?v=${YT}`, `https://youtu.be/${YT}?si=abc`, `https://www.youtube.com/shorts/${YT}`,
    `https://www.youtube.com/embed/${YT}`, `https://youtube.com/live/${YT}?feature=share`, `https://www.youtube-nocookie.com/embed/${YT}`,
    `youtu.be/${YT}`, `  https://youtu.be/${YT}  `, `HTTPS://WWW.YOUTUBE.COM/watch?v=${YT}`,
  ]) {
    await save('');
    const r = await save(url);
    assert.equal(r.status, 200, url);
    assert.deepEqual(await r.json(), { youtubeId: YT }, url);
  }
  assert.equal(linkOf(await adminList()), YT, 'the admin list shows it');
});

test('anything else is refused and the saved link stays', async () => {
  await save(`https://youtu.be/${YT}`);
  for (const url of [
    YT, 'https://vimeo.com/123456789', 'https://www.youtube.com/@someone', 'https://www.youtube.com/channel/UCabc',
    'https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/watch?v=short', `https://youtube.com.evil.test/watch?v=${YT}`,
    `https://evil.test/youtu.be/${YT}`, `javascript:alert('${YT}')`, `ftp://youtu.be/${YT}`, 'https://youtu.be/' + 'a'.repeat(400), 12345, ['x'],
  ]) {
    const r = await save(url);
    assert.equal(r.status, 400, String(url).slice(0, 80));
    await r.arrayBuffer();
  }
  assert.equal(linkOf(await adminList()), YT);
});

test('only the admin, from this site, can change a link', async () => {
  await save('');
  assert.equal((await save(`https://youtu.be/${YT}`, VIDEO, J)).status, 401);
  assert.equal((await save(`https://youtu.be/${YT}`, VIDEO, { ...H, origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await save(`https://youtu.be/${YT}`, 'not-an-asset')).status, 404);
  assert.equal(linkOf(await adminList()), undefined);
});

test('visitors get the link on that video only, in every gallery holding it, and saving empty removes it at once', async () => {
  await adminList();                                   /* both lists are cached before the link is saved */
  assert.equal(linkOf(await visitor('/api/g/open/assets')), undefined);
  await save(`https://youtu.be/${YT}`);
  for (const slug of ['open', 'second']) {
    const list = await visitor(`/api/g/${slug}/assets`);
    assert.deepEqual(list.filter(a => 'youtubeId' in a).map(a => [a.id, a.youtubeId]), [[VIDEO, YT]], slug);
  }
  assert.deepEqual(await (await save('')).json(), { youtubeId: null });
  assert.equal((await visitor('/api/g/open/assets')).some(a => 'youtubeId' in a), false);
  assert.equal((await adminList()).some(a => 'youtubeId' in a), false);
});

test('a gate still applies: no link without the password or email, none from a draft', async () => {
  await save(`https://youtu.be/${YT}`);
  for (const [slug, route, body] of [['pw', 'unlock', { password: 'sesame-123' }], ['emailed', 'register', { email: 'client@example.test' }]]) {
    const shut = await fetch(app.base + `/api/g/${slug}/assets`);
    assert.equal(shut.status, 401, slug);
    assert.equal((await shut.text()).includes(YT), false, slug);
    const pass = await fetch(app.base + `/api/g/${slug}/${route}`, { method: 'POST', headers: J, body: JSON.stringify(body) });
    assert.equal(pass.status, 200, slug);
    const cookie = pass.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    assert.equal(linkOf(await visitor(`/api/g/${slug}/assets`, { cookie })), YT, slug);
  }
  const draft = await fetch(app.base + '/api/g/draft/assets');
  assert.equal(draft.status, 404);
  assert.equal((await draft.text()).includes(YT), false);
});

const src = f => readFileSync(new URL('../../web/' + f, import.meta.url), 'utf8');
const between = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a) + a.length));

test('the gallery page embeds a linked video, stops it on close and keeps swiping', () => {
  const page = src('index.html');
  const yt = between(page, 'function ytFrame(', '\n}');
  assert.match(yt, /https:\/\/www\.youtube-nocookie\.com\/embed\//);
  assert.match(yt, /referrerPolicy = "strict-origin-when-cross-origin"/);
  assert.match(between(page, 'function show(){', '/* ---------- video quality'), /else if \(YT_ID\.test\(a\.youtubeId \|\| ""\)\)/);
  assert.match(between(page, 'function close(){', 'function show(){'), /querySelector\("iframe"\)/, 'removed at once, not after the fade');
  assert.match(page, /#lb iframe\{/);
  assert.match(page, /function swipeable\(\)/);
});

test('typing in the admin link box does not move or close the preview', () => {
  const keys = between(src('admin.html'), 'function lbKeys(e){', 'function stepLb(');
  assert.match(keys, /INPUT/);
});
