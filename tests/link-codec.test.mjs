// Share-link format: old (v1) links must decode exactly as they did before, new (v2) links round-trip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadApp } from './load-app.mjs';

const app = loadApp();
const { encode, decode, readHash, clone, DEFAULT, b64u } = app.get('({encode, decode, readHash, clone, DEFAULT, b64u})');
const plain = o => JSON.parse(JSON.stringify(o));
const fixtures = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'v1-links.json'), 'utf8')).links;
// A tiny but real JPEG (1×1 px) so the photo path is exercised with genuine bytes.
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=';

test('every v1 fixture link decodes exactly as the old app decoded it', async () => {
  assert.ok(fixtures.length >= 6);
  for (const f of fixtures) assert.deepStrictEqual(plain(await decode(f.code)), f.decoded, f.name);
});

test('v1 links still open when a guest part is appended', async () => {
  const f = fixtures[1];
  const h = readHash('#i=' + f.code + '&g=' + b64u(new TextEncoder().encode('Ravi Mama & family')));
  assert.equal(h.code, f.code);
  assert.equal(h.guest.name, 'Ravi Mama & family');
  assert.deepStrictEqual(plain(await decode(h.code)), f.decoded);
});

test('new links use the versioned v2 container and keep every v1 field', async () => {
  const d = clone(DEFAULT);
  const code = await encode(d);
  assert.match(code, /^y\./);
  const back = plain(await decode(code));
  const v1 = fixtures.find(f => f.name.startsWith('default')).decoded;   // the same draft, as a v1 link decoded
  for (const k of Object.keys(v1)) assert.deepStrictEqual(back[k], v1[k], k);
  assert.equal(back.bi, false);
  assert.equal(back.photo, undefined);
});

test('v2 carries bilingual mode and the Tamil wording', async () => {
  const d = Object.assign(clone(DEFAULT), { bi: true, biDef: 'en', ta: { p1: 'மீரா', p2: 'கார்த்திக்', venue: 'லட்சுமி கல்யாண மண்டபம்', area: '  ', bogus: 'x' } });
  const back = plain(await decode(await encode(d)));
  assert.equal(back.bi, true);
  assert.equal(back.biDef, 'en');
  assert.deepStrictEqual(back.ta, { p1: 'மீரா', p2: 'கார்த்திக்', venue: 'லட்சுமி கல்யாண மண்டபம்' });
  const ta = plain(await decode(await encode(Object.assign(d, { biDef: 'ta' }))));
  assert.equal(ta.biDef, 'ta');
  const off = plain(await decode(await encode(Object.assign(d, { bi: false }))));
  assert.equal(off.bi, false);
  assert.deepStrictEqual(off.ta, {});
});

test('the photo travels as raw JPEG bytes (base64 once) and can be left out', async () => {
  const d = Object.assign(clone(DEFAULT), { photo: JPEG });
  const withPhoto = await encode(d), without = await encode(d, { photo: false });
  assert.equal((await decode(withPhoto)).photo, JPEG);
  assert.equal((await decode(without)).photo, undefined);
  const jpegLen = JPEG.length - JPEG.indexOf(',') - 1;
  assert.ok(withPhoto.length - without.length <= jpegLen + 8, 'photo is not base64-encoded twice');
});

test('a v2 link made without CompressionStream (plain JSON) still decodes', async () => {
  const saved = app.ctx.CompressionStream;
  delete app.ctx.CompressionStream;
  let code;
  try { code = await encode(Object.assign(clone(DEFAULT), { photo: JPEG, bi: true, ta: { p1: 'மீரா' } })); }
  finally { app.ctx.CompressionStream = saved; }
  const back = await decode(code);
  assert.equal(back.p1, DEFAULT.p1);
  assert.equal(back.ta.p1, 'மீரா');
  assert.equal(back.photo, JPEG);
});

test('bytes that are not a JPEG are dropped instead of shown', async () => {
  const code = await encode(Object.assign(clone(DEFAULT), { photo: JPEG }));
  const bytes = Buffer.from(code.slice(2), 'base64url');
  const len = bytes[1] << 16 | bytes[2] << 8 | bytes[3];
  bytes[4 + len] = 0x00;                                        // break the JPEG magic number
  assert.equal((await decode('y.' + bytes.toString('base64url'))).photo, undefined);
});

test('v2 links stay about as short as v1 links', async () => {
  const f = fixtures.find(x => x.name.startsWith('chennai') && x.code.startsWith('z.'));
  const d = Object.assign(clone(DEFAULT), f.decoded);
  const v2 = await encode(d);
  assert.ok(v2.length <= f.code.length + 16, `${v2.length} vs ${f.code.length}`);
});
