// Captures the portfolio card screenshots from the live site: node tools/shots.mjs
// Saves 600-wide phone JPEGs to prototype/shots and a 1440 x 900 prototype/web.jpg (the card's browser window).
// Uses a sample Chennai couple as the draft, so nothing personal is shown.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, 'prototype', 'shots');
const LIVE = 'https://invito-wedding-pearl.vercel.app/';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SAMPLE = {
  p1: 'Meera', p2: 'Karthik', invite: 'Together with our families, we invite you to our wedding',
  date: '2027-02-12', time: '07:30', venue: 'Lakshmi Kalyana Mandapam', area: 'Mylapore, Chennai',
  kicker: 'Muhurtham & Lunch', parents1: 'D/o Mr & Mrs Raghavan', parents2: 'S/o Mr & Mrs Subramanian',
  venueDesc: 'A hall a short walk from the temple tank, where the nadaswaram starts at dawn and lunch is served on banana leaves.',
  rsvpBy: '2027-01-20', rsvpPhone: '+91 98400 00000',
};

fs.mkdirSync(SHOTS, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'invito-shots-'));
const dbg = 6700 + Math.floor(Math.random() * 200);
const chrome = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', `--remote-debugging-port=${dbg}`, `--user-data-dir=${tmp}/profile`, 'about:blank'], { stdio: 'ignore' });
try {
  let ws;
  for (let i = 0; i < 60 && !ws; i++) {
    try { const p = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find(t => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {}
    if (!ws) await sleep(250);
  }
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = {};
  ws.onmessage = e => { const m = JSON.parse(e.data); if (pending[m.id]) { pending[m.id](m); delete pending[m.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  const phone = () => send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const desk = () => send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const draft = tpl => `localStorage.setItem('invito-draft', JSON.stringify(Object.assign(${JSON.stringify(SAMPLE)}, {tpl:'${tpl}', cw:0})))`;
  const save = async (file, out) => {
    const s = await send('Page.captureScreenshot', { format: 'png' });
    const png = path.join(tmp, file + '.png');
    fs.writeFileSync(png, Buffer.from(s.result.data, 'base64'));
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '84', '--resampleWidth', String(out.w), png, '--out', out.path], { stdio: 'pipe' });
  };
  const builder = async tpl => {
    await send('Page.navigate', { url: LIVE }); await sleep(2500);
    await js(`localStorage.clear(); ${draft(tpl)}`);
    await send('Page.navigate', { url: LIVE + '?shot=1' }); await sleep(5000);
  };
  // A guest's view: build the share link in the page, open it, tap to open, wait for the opening animation.
  const invite = async (tpl, file, wait) => {
    await builder(tpl);
    const code = await js(`(async()=>{ const d=Object.assign(JSON.parse(JSON.stringify(DEFAULT)), JSON.parse(localStorage.getItem('invito-draft'))); return await encode(d); })()`);
    await send('Page.navigate', { url: LIVE + '?v=' + tpl + '#i=' + code }); await sleep(3500);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: 195, y: 422, button: 'left', clickCount: 1 });
    await sleep(wait);
    await save(file, { w: 600, path: path.join(SHOTS, file + '.jpg') });
  };

  await phone();
  await invite('shubh', 'shubh', 7000);
  await invite('kanjivaram', 'kanjivaram', 7000);
  await invite('celestial', 'celestial', 7000);
  await invite('noor', 'noor', 7000);
  // The builder's Theme step on a phone: the design picker.
  await builder('shubh');
  await js(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='2Theme')?.click()`); await sleep(2500);
  await save('theme', { w: 600, path: path.join(SHOTS, 'theme.jpg') });
  // The 1440 x 900 desktop shot: Details step with the live phone preview.
  await desk();
  await builder('shubh'); await sleep(4000);
  await save('web', { w: 1440, path: path.join(ROOT, 'prototype', 'web.jpg') });
  console.log('captured', fs.readdirSync(SHOTS).join(', '), '+ prototype/web.jpg');
  ws.close();
} finally {
  const exited = new Promise(r => chrome.once('exit', r));
  chrome.kill();
  await Promise.race([exited, sleep(5000)]);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
