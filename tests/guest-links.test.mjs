// Personal guest links: "#i=<invite>&g=<name>[.<events>]", greeting and event filtering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

const app = loadApp();
const { guestCode, parseGuest, guestUrl, readHash, visibleSched, clone, DEFAULT, INDIAN_EVENTS, TEMPLATES, tplHTML, tplPalette, inviteHTML, themeOf, encode, decode } =
  app.get('({guestCode, parseGuest, guestUrl, readHash, visibleSched, clone, DEFAULT, INDIAN_EVENTS, TEMPLATES, tplHTML, tplPalette, inviteHTML, themeOf, encode, decode})');
const plain = o => JSON.parse(JSON.stringify(o));
const sched = [...clone(INDIAN_EVENTS)];                       // Haldi, Mehendi, Sangeet, Baraat, Pheras, Reception

test('a guest invited to everything gets no event mask', () => {
  const c = guestCode('Ravi Mama & family', null, sched);
  assert.ok(!c.includes('.'));
  assert.deepStrictEqual(plain(parseGuest(c)), { name: 'Ravi Mama & family', ev: null });
  assert.ok(!guestCode('Ravi', [0, 1, 2, 3, 4, 5], sched).includes('.'), 'ticking every event is the same as all');
});

test('picked events round-trip through the mask', () => {
  const c = guestCode('Ravi Mama & family', [0, 2, 5], sched);
  assert.match(c, /\.[0-9a-z]+$/);
  assert.deepStrictEqual(plain(parseGuest(c)), { name: 'Ravi Mama & family', ev: [0, 2, 5] });
  assert.deepStrictEqual(plain(parseGuest(guestCode('Solo', [], sched))), { name: 'Solo', ev: [] });
});

test('Tamil names, trimming and the 60 character cap', () => {
  assert.equal(parseGuest(guestCode('  ரவி மாமா குடும்பத்தினர்  ', null, sched)).name, 'ரவி மாமா குடும்பத்தினர்');
  assert.equal(parseGuest(guestCode('x'.repeat(90), null, sched)).name.length, 60);
});

test('broken guest parts are ignored, not fatal', () => {
  for (const bad of ['', '!!!', '.', '@@.zz', undefined]) assert.equal(parseGuest(bad), null, String(bad));
  assert.equal(parseGuest(guestCode('Ravi', null, sched) + '.!!').ev, null);
});

test('guest URLs add only a short suffix to the shared link', async () => {
  const base = 'https://invito.example/#i=' + await encode(clone(DEFAULT));
  const url = guestUrl(base, { n: 'Ravi Mama & family', ev: [0, 5] }, sched);
  assert.ok(url.startsWith(base + '&g='));
  assert.ok(url.length - base.length < 40, String(url.length - base.length));
  const h = readHash(new URL(url).hash);
  assert.deepStrictEqual(plain(h.guest), { name: 'Ravi Mama & family', ev: [0, 5] });
  assert.equal((await decode(h.code)).p1, DEFAULT.p1);
});

test('visibleSched keeps schedule indices even with empty rows in between', () => {
  const rows = [{ t: '10:00', n: 'Haldi' }, { t: '', n: '' }, { t: '19:30', n: 'Sangeet' }, { t: '07:30', n: 'Muhurtham' }];
  assert.deepStrictEqual(visibleSched({ schedule: rows }).map(s => s.n), ['Haldi', 'Sangeet', 'Muhurtham']);
  assert.deepStrictEqual(visibleSched({ schedule: rows, guest: { name: 'R', ev: [2, 3] } }).map(s => s.n), ['Sangeet', 'Muhurtham']);
  assert.deepStrictEqual(visibleSched({ schedule: rows, guest: { name: 'R', ev: null } }).length, 3);
});

const render = (id, d) => {
  const T = TEMPLATES[id];
  return T.painted ? inviteHTML(d, themeOf(d.theme, d.cw), true) : tplHTML(T, d, tplPalette(T, 0), true);
};

test('every design greets the guest and lists only their events', () => {
  const ids = Object.keys(TEMPLATES);
  assert.equal(ids.length, 12);
  for (const id of ids) {
    const d = Object.assign(clone(DEFAULT), { tpl: id, schedule: clone(INDIAN_EVENTS), guest: { name: 'Ravi Mama & family', ev: [0, 5] } });
    const html = render(id, d);
    assert.ok(html.includes('Dear Ravi Mama &amp; family,'), id + ' greeting');
    assert.ok(html.includes('Haldi') && html.includes('Reception'), id + ' invited events');
    for (const n of ['Mehendi', 'Sangeet', 'Baraat', 'Pheras']) assert.ok(!html.includes(n), `${id} hides ${n}`);
  }
});

test('Tamil mode translates the fixed text on every design', () => {
  for (const id of Object.keys(TEMPLATES)) {
    const d = Object.assign(clone(DEFAULT), { tpl: id, bi: true, lang: 'ta', ta: { p1: 'மீரா', p2: 'கார்த்திக்', venue: 'லட்சுமி கல்யாண மண்டபம்' }, schedule: clone(INDIAN_EVENTS), guest: { name: 'ரவி மாமா', ev: null }, rsvpBy: '2027-01-20' });
    const html = render(id, d);
    assert.ok(html.includes('lang="ta"'), id + ' lang attribute');
    assert.ok(html.includes('மீரா') && html.includes('கார்த்திக்'), id + ' Tamil names');
    assert.ok(html.includes('அன்புள்ள ரவி மாமா,'), id + ' Tamil greeting');
    assert.ok(html.includes('தமிழ்') && html.includes('English'), id + ' language switch');
    assert.ok(html.includes('ஜனவரி'), id + ' Tamil month');
    assert.ok(html.includes('மெஹந்தி'), id + ' Tamil event name');
    for (const en of ['Kindly reply', 'Our Story', 'Tap to', 'Days<', 'View on map', 'Will you attend', 'January']) assert.ok(!html.includes(en), `${id} still says "${en}"`);
  }
});

test('English-only invitations have no language switch and no greeting', () => {
  for (const id of Object.keys(TEMPLATES)) {
    const html = render(id, Object.assign(clone(DEFAULT), { tpl: id }));
    assert.ok(!html.includes('data-lang='), id);
    assert.ok(!html.includes('iv-dear'), id);
  }
});
