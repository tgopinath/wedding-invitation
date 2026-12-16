// Occasions: every design renders every occasion with its own wording, one-name occasions drop the "&",
// and the occasion and card layout travel in the link without changing wedding links.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

const app = loadApp();
const { OCCASIONS, TEMPLATES, tplHTML, tplPalette, inviteHTML, themeOf, clone, DEFAULT, encode, decode, unb64u, inflate, layVars, normLay } =
  app.get('({OCCASIONS, TEMPLATES, tplHTML, tplPalette, inviteHTML, themeOf, clone, DEFAULT, encode, decode, unb64u, inflate, layVars, normLay})');
const plain = o => JSON.parse(JSON.stringify(o));
const render = (id, d) => { const T = TEMPLATES[id]; return T.painted ? inviteHTML(d, themeOf(d.theme, d.cw), true) : tplHTML(T, d, tplPalette(T, 0), true); };
const draft = (occ, extra = {}) => { const o = OCCASIONS[occ];
  return Object.assign(clone(DEFAULT), { occ, invite: o.invite || DEFAULT.invite, kicker: o.kicker || DEFAULT.kicker, schedule: clone(o.sched || DEFAULT.schedule) }, extra); };
const text = html => html.replace(/<[^>]+>/g, ' ');

test('there are eight occasions, each with a schedule preset and Tamil name', () => {
  assert.deepStrictEqual(Object.keys(OCCASIONS), ['wedding', 'engagement', 'birthday', 'housewarming', 'naming', 'puberty', 'babyshower', 'anniversary']);
  for (const [id, o] of Object.entries(OCCASIONS)) { assert.ok(o.ta, id); if (id !== 'wedding') assert.ok(o.sched.length >= 3 && o.invite && o.inviteTa, id); }
});

test('no design calls a non-wedding occasion a wedding, in English or Tamil', () => {
  for (const occ of Object.keys(OCCASIONS).filter(o => o !== 'wedding')) {
    for (const id of Object.keys(TEMPLATES)) {
      const en = text(render(id, draft(occ, { tpl: id })));
      const enOk = occ === 'anniversary' ? en.replace(/wedding anniversary/gi, '') : en;
      for (const bad of [/wedding/i, /Nikah/, /Anand Karaj/, /शुभ विवाह/, /Wedding Festivities/]) assert.ok(!bad.test(enOk), `${occ}/${id} says ${bad}`);
      if (occ !== 'anniversary') assert.ok(!en.includes('শুভ বিবাহ'), `${occ}/${id} Bengali wedding blessing`);
      const ta = text(render(id, draft(occ, { tpl: id, bi: true, lang: 'ta', ta: { p1: 'மீரா' } })));
      if (occ !== 'anniversary') assert.ok(!ta.includes('திருமண'), `${occ}/${id} Tamil still says திருமண`);
      assert.ok(ta.includes(OCCASIONS[occ].inviteTa), `${occ}/${id} Tamil invitation line`);
    }
  }
});

test('occasion wording reaches the designs', () => {
  assert.ok(render('phulkari', draft('engagement', { tpl: 'phulkari' })).includes('Kurmai'));
  assert.ok(render('alpona', draft('babyshower', { tpl: 'alpona' })).includes('শুভ সাধ'));
  assert.ok(render('shubh', draft('housewarming', { tpl: 'shubh' })).includes('Gruhapravesam'));
  assert.ok(render('noor', draft('wedding', { tpl: 'noor' })).includes('Until the Nikah'), 'weddings keep their own wording');
  const ta = render('kanjivaram', draft('puberty', { tpl: 'kanjivaram', bi: true, lang: 'ta', schedule: clone(OCCASIONS.puberty.sched) }));
  assert.ok(ta.includes('மஞ்சள் நீராட்டு') && ta.includes('சீர் வரிசை'), 'Tamil event names');
});

test('one-name occasions show one name and no stray "&" on every design', () => {
  for (const id of Object.keys(TEMPLATES)) {
    const html = render(id, draft('birthday', { tpl: id, p1: 'Aarav', p2: '' }));
    assert.match(html, /class="iv[^"]* solo/, id);
    assert.ok(html.includes('Aarav'), id);
    assert.ok(!html.includes('Partner'), `${id} shows a placeholder second name`);
    assert.ok(!/&amp;\s*<\//.test(html), `${id} has a dangling &`);
    const two = render(id, draft('birthday', { tpl: id, p1: 'Aarav', p2: 'Anya' }));
    assert.ok(!/class="iv[^"]* solo/.test(two) && two.includes('Anya'), `${id} twins keep both names`);
  }
  for (const id of Object.keys(TEMPLATES)) assert.ok(render(id, draft('engagement', { tpl: id, p2: '' })).includes('Partner'), 'pair occasions keep the second name');
});

test('occasion and layout round-trip in the link; wedding links carry neither', async () => {
  const rawJson = async code => { const b = unb64u(code.slice(2)); return JSON.parse(new TextDecoder().decode(b[0] & 1 ? await inflate(b.subarray(1)) : b.subarray(1))); };
  const wed = await encode(clone(DEFAULT));
  const j = await rawJson(wed);
  assert.equal(j.O, undefined); assert.equal(j.L, undefined);
  const d = draft('naming', { p2: '', lay: { ns: 120, is: 90, dy: -24 } });
  const back = plain(await decode(await encode(d)));
  assert.equal(back.occ, 'naming');
  assert.deepStrictEqual(back.lay, { ns: 120, is: 90, dy: -24, nx: 0, ny: 0, ix: 0, iy: 0 });
  // size-only layouts keep the old 3-number form, so older links and apps read them the same way
  assert.deepStrictEqual((await rawJson(await encode(d))).L, [120, 90, -24]);
  assert.equal(plain(await decode(wed)).occ, 'wedding');
});

test('dragged positions of the names and invitation line round-trip in the link', async () => {
  const rawJson = async code => { const b = unb64u(code.slice(2)); return JSON.parse(new TextDecoder().decode(b[0] & 1 ? await inflate(b.subarray(1)) : b.subarray(1))); };
  const d = draft('wedding', { lay: { ns: 100, is: 100, dy: 0, nx: 24, ny: -60, ix: 0, iy: 0 } });
  const code = await encode(d);
  assert.deepStrictEqual((await rawJson(code)).L, [100, 100, 0, 24, -60]);
  assert.deepStrictEqual(plain(await decode(code)).lay, { ns: 100, is: 100, dy: 0, nx: 24, ny: -60, ix: 0, iy: 0 });
  const d2 = draft('wedding', { lay: { ix: -12, iy: 30 } });
  assert.deepStrictEqual((await rawJson(await encode(d2))).L, [100, 100, 0, 0, 0, -12, 30]);
  assert.equal(layVars(d2), '--nk:1;--ik:1;--hdy:0px;--nx:0px;--ny:0px;--ix:-12px;--iy:30px;');
});

test('layout values are clamped and only styled when changed', () => {
  assert.deepStrictEqual(plain(normLay({ ns: 999, is: 'x', dy: -500, nx: 9999, iy: -9999 })), { ns: 140, is: 100, dy: -80, nx: 170, ny: 0, ix: 0, iy: -340 });
  assert.equal(layVars({}), '');
  assert.equal(layVars({ lay: { ns: 120, is: 100, dy: 8 } }), '--nk:1.2;--ik:1;--hdy:8px;--nx:0px;--ny:0px;--ix:0px;--iy:0px;');
  const html = render('shubh', draft('wedding', { lay: { ns: 120, is: 100, dy: 8 } }));
  assert.ok(html.includes('--nk:1.2'));
});
