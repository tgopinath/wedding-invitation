// Structured RSVP replies, the host's tracker parser and headcounts, and list reordering helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './load-app.mjs';

const app = loadApp();
const { rsvpMessage, parseRsvps, mergeRsvps, rsvpTally, moveItem, remapEv, clone, DEFAULT, INDIAN_EVENTS, sheetHTML } =
  app.get('({rsvpMessage, parseRsvps, mergeRsvps, rsvpTally, moveItem, remapEv, clone, DEFAULT, INDIAN_EVENTS, sheetHTML})');
const plain = o => JSON.parse(JSON.stringify(o));
const d = Object.assign(clone(DEFAULT), { p1: 'Meera', p2: 'Karthik', schedule: clone(INDIAN_EVENTS) });

test('the reply is readable and parses back exactly', () => {
  const msg = rsvpMessage(d, { name: 'Ravi', as: 'Ravi Mama & family', yes: true, n: 3, ev: ['Haldi', 'Reception'], note: 'So happy\nfor you!' });
  assert.equal(msg, 'RSVP — Meera & Karthik · Wedding\nName: Ravi\nInvited as: Ravi Mama & family\nAttending: Yes (3 guests)\nEvents: Haldi · Reception\nNote: So happy for you!');
  assert.deepStrictEqual(plain(parseRsvps(msg)), [{ name: 'Ravi', as: 'Ravi Mama & family', yes: true, n: 3, ev: ['Haldi', 'Reception'], note: 'So happy for you!' }]);
  const no = parseRsvps(rsvpMessage(d, { name: 'Anu', yes: false, n: 1, ev: ['Haldi'] }))[0];
  assert.equal(no.yes, false); assert.equal(no.n, 0); assert.equal(no.ev, null);
});

test('several messages pasted from WhatsApp, with timestamps, and the old format', () => {
  const paste = `[15/12/26, 6:01 pm] Ravi: RSVP — Meera & Karthik · Wedding
Name: Ravi
Attending: Yes (2 guests)
Events: Haldi · Sangeet
[15/12/26, 6:05 pm] Priya: RSVP — Meera & Karthik wedding
Name: Priya
Attending: Yes (1 guest)
15/12/26, 7:10 pm - Kumar: RSVP — Meera & Karthik · Wedding
Name: Kumar
Attending: Sorry, can’t make it
Note: Abroad that week`;
  const r = plain(parseRsvps(paste));
  assert.equal(r.length, 3);
  assert.deepStrictEqual(r.map(x => [x.name, x.yes, x.n]), [['Ravi', true, 2], ['Priya', true, 1], ['Kumar', false, 0]]);
  assert.deepStrictEqual(r[0].ev, ['Haldi', 'Sangeet']);
  assert.equal(r[1].ev, null);
  assert.equal(r[2].note, 'Abroad that week');
  assert.deepStrictEqual(plain(parseRsvps('hello, no rsvp here')), []);
});

test('a later reply from the same guest replaces the earlier one', () => {
  let list = mergeRsvps([], parseRsvps(rsvpMessage(d, { name: 'Ravi', yes: true, n: 2, ev: null })), 1);
  list = mergeRsvps(list, parseRsvps(rsvpMessage(d, { name: 'ravi ', yes: true, n: 4, ev: null })), 2);
  assert.equal(list.length, 1); assert.equal(list[0].n, 4);
});

test('headcounts per event follow ticked events, or the personal link, or all events', () => {
  const guests = [{ n: 'Ravi Mama & family', ev: [0, 5] }, { n: 'Lakshmi', ev: null }, { n: 'Not yet', ev: null }];
  const list = [
    { name: 'Ravi', as: 'Ravi Mama & family', yes: true, n: 4, ev: null },     // personal link: Haldi + Reception
    { name: 'Lakshmi', as: '', yes: true, n: 2, ev: ['Sangeet', 'reception'] },
    { name: 'Walk-in', as: '', yes: true, n: 1, ev: null },                    // everything
    { name: 'Kumar', as: '', yes: false, n: 0, ev: null },
  ];
  const t = plain(rsvpTally(list, d.schedule, guests));
  assert.equal(t.heads, 7); assert.equal(t.yes, 3); assert.equal(t.no, 1);
  const by = Object.fromEntries(t.events.map(e => [e.n, e.heads]));
  assert.deepStrictEqual(by, { Haldi: 5, Mehendi: 1, Sangeet: 3, Baraat: 1, Pheras: 1, Reception: 7 });
  assert.deepStrictEqual(t.pending, ['Not yet']);
});

test('the RSVP sheet offers only the guest’s own events', () => {
  const html = sheetHTML(Object.assign(clone(d), { guest: { name: 'Ravi', ev: [0, 5] } }));
  assert.ok(html.includes('value="Haldi"') && html.includes('value="Reception"'));
  assert.ok(!html.includes('value="Sangeet"'));
  assert.ok(!sheetHTML(Object.assign(clone(d), { schedule: [{ t: '10:00', n: 'Ceremony', i: 'heart' }] })).includes('iv-evs'), 'one event needs no picker');
});

test('reordering keeps personal-link event masks pointing at the same events', () => {
  const order = moveItem([0, 1, 2, 3, 4, 5], 5, 0);          // Reception moves to the top
  assert.deepStrictEqual(plain(order), [5, 0, 1, 2, 3, 4]);
  assert.deepStrictEqual(plain(remapEv([0, 5], order)), [0, 1]);
  assert.equal(remapEv(null, order), null);
});
