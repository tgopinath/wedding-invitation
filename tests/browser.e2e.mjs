// End-to-end check in headless Chrome: node tests/browser.e2e.mjs
// Serves this folder on localhost, drives the builder and a guest's link, and runs the PNG, print/PDF and video exports.
// Needs Google Chrome and a network connection (fonts, lucide, html-to-image and three.js load from CDNs).
// Set SHOTS=<folder> to keep phone screenshots of the builder, tracker and a one-name invitation.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = process.env.SHOTS || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = async (name, fn) => { try { await fn(); results.push(['ok', name]); console.log('ok   ', name); } catch (e) { results.push(['FAIL', name, e.message]); console.log('FAIL ', name, '\n     ', e.message); } };

const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'invito-e2e-'));
const dbg = 7100 + Math.floor(Math.random() * 300);
const chrome = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
  `--remote-debugging-port=${dbg}`, `--user-data-dir=${tmp}/profile`, 'about:blank'], { stdio: 'ignore' });
let ws;
try {
  for (let i = 0; i < 80 && !ws; i++) {
    try { const p = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find(t => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {}
    if (!ws) await sleep(250);
  }
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = {}; const errors = [];
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
    if (pending[m.id]) { pending[m.id](m); delete pending[m.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async expression => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description || m.result.exceptionDetails.text); return m.result?.result?.value; };
  const until = async (expr, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(expr).catch(() => false)) return true; await sleep(150); } throw new Error('timed out: ' + expr); };
  const shot = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(s.result.data, 'base64')); };
  const mouse = async (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  await send('Page.navigate', { url: BASE }); await until(`!!document.querySelector('#occChips button')`);
  await js(`localStorage.clear()`); await send('Page.navigate', { url: BASE }); await until(`!!document.querySelector('#occChips button') && !!window.lucide`);
  const draft = () => js(`JSON.parse(localStorage.getItem('invito-draft')||'{}')`);

  await check('builder loads with eight occasions and no script errors', async () => {
    assert.equal(await js(`document.querySelectorAll('#occChips [data-occ]').length`), 8);
    assert.equal(await js(`document.querySelector('#occChips .on').dataset.occ`), 'wedding');
    assert.deepStrictEqual(errors.filter(e => !/favicon/.test(e)), []);
  });

  await check('picking Birthday relabels the form, swaps events and renders one name', async () => {
    await js(`document.querySelector('#f-p2').value=''; document.querySelector('#f-p2').dispatchEvent(new Event('input'))`);
    await js(`document.querySelector('[data-occ="birthday"]').click()`); await sleep(500);
    assert.equal(await js(`document.querySelector('#l-p1').textContent`), 'Name');
    const d = await draft();
    assert.equal(d.occ, 'birthday'); assert.equal(d.schedule[1].n, 'Cake Cutting'); assert.equal(d.invite, 'Join us to celebrate a special birthday');
    assert.ok(await js(`!!document.querySelector('#previewHost .iv.solo')`));
    assert.ok(!(await js(`document.querySelector('#previewHost').textContent.includes('Partner')`)));
    await shot('builder-birthday');
  });

  await check('schedule rows reorder by keyboard and by dragging the handle', async () => {
    await js(`document.querySelector('#sched .b-row [data-grip]').focus(); document.querySelector('#sched .b-row [data-grip]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`); await sleep(400);
    assert.deepStrictEqual((await draft()).schedule.map(s => s.n).slice(0, 2), ['Cake Cutting', 'Welcome']);
    const r = await js(`(()=>{ const rows=[...document.querySelectorAll('#sched .b-row')]; rows[0].scrollIntoView({block:'center'}); const a=rows[0].querySelector('[data-grip]').getBoundingClientRect(), b=rows[2].getBoundingClientRect(); return {x:a.x+a.width/2, y:a.y+a.height/2, ty:b.y+b.height-4}; })()`);
    await mouse('mouseMoved', r.x, r.y); await mouse('mousePressed', r.x, r.y);
    for (let k = 1; k <= 8; k++) await mouse('mouseMoved', r.x, r.y + (r.ty - r.y) * k / 8);
    await mouse('mouseReleased', r.x, r.ty); await sleep(400);
    assert.deepStrictEqual((await draft()).schedule.map(s => s.n), ['Welcome', 'Games & Music', 'Cake Cutting', 'Dinner']);
  });

  await check('story paragraphs are blocks that reorder', async () => {
    const before = (await draft()).story.split('\n\n');
    await js(`(()=>{ const g=document.querySelectorAll('#storyBlocks [data-grip]')[1]; g.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true})); })()`); await sleep(400);
    const after = (await draft()).story.split('\n\n');
    assert.equal(after[0], before[1]); assert.equal(after[1], before[0]);
  });

  await check('card layout sliders restyle the preview and travel in the link', async () => {
    await js(`(()=>{ const s=document.querySelector('#layNs'); s.value=125; s.dispatchEvent(new Event('input')); const t=document.querySelector('#layDy'); t.value=-40; t.dispatchEvent(new Event('input')); })()`); await sleep(400);
    assert.match(await js(`document.querySelector('#previewHost .iv').getAttribute('style')`), /--nk:1\.25;.*--hdy:-40px/);
    assert.deepStrictEqual((await draft()).lay, { ns: 125, is: 100, dy: -40, nx: 0, ny: 0, ix: 0, iy: 0 });
  });

  await check('names and invitation line move freely by dragging them on the card', async () => {
    await js(`document.querySelector('#layDrag').click()`); await sleep(700);
    const a = await js(`(()=>{ const el=document.querySelector('#previewHost [data-lay-t="n"]'); if(!el) return null; const r=el.getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2, l:r.left, t:r.top}; })()`);
    assert.ok(a, 'no draggable names in the preview');
    await mouse('mouseMoved', a.x, a.y); await mouse('mousePressed', a.x, a.y);
    for (let k = 1; k <= 6; k++) await mouse('mouseMoved', a.x + 5 * k, a.y + 8 * k);
    await mouse('mouseReleased', a.x + 30, a.y + 48); await sleep(300);
    const b = await js(`(()=>{ const r=document.querySelector('#previewHost [data-lay-t="n"]').getBoundingClientRect(); return {l:r.left, t:r.top}; })()`);
    // the names follow the pointer 1:1 on screen, whatever the phone scale and the name-size zoom
    assert.ok(Math.abs(b.l - a.l - 30) < 3 && Math.abs(b.t - a.t - 48) < 3, JSON.stringify({ a, b }));
    const lay = (await draft()).lay;
    assert.ok(lay.nx > 0 && lay.ny > 0 && lay.ix === 0, JSON.stringify(lay));
    await js(`(()=>{ const el=document.querySelector('#previewHost [data-lay-t="i"]'); el.focus(); el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',shiftKey:true,bubbles:true})); })()`); await sleep(200);
    assert.equal((await draft()).lay.ix, -20);
    assert.match(await js(`document.querySelector('#previewHost .iv').getAttribute('style')`), /--ix:\s*-20px/);
    await shot('builder-drag');
    await js(`document.querySelector('#layDrag').click(); document.querySelector('#closePrev')?.click()`); await sleep(300);
    assert.ok(!(await js(`!!document.querySelector('#previewHost [data-lay-t]')`)));
  });

  let shareUrl = '';
  await check('share step builds a link that opens the birthday invitation for a guest', async () => {
    await js(`document.querySelector('#f-phone').value='+91 98400 00000'; document.querySelector('#f-phone').dispatchEvent(new Event('input'))`);
    await js(`document.querySelector('[data-goto="3"]').click()`); await until(`document.querySelector('#shareUrl').value.includes('#i=y.')`);
    shareUrl = await js(`document.querySelector('#shareUrl').value`);
    assert.ok(shareUrl.length < 2500, 'link length ' + shareUrl.length);
    assert.ok((await js(`document.querySelector('#summary').textContent`)).includes('Birthday'));
  });

  await check('turning on online replies puts the event id in the link and online replies reach the guest list', async () => {
    // Firestore is stubbed here: nothing is written to the real project from tests.
    await js(`window.__cloudArgs=[]; cloudCreate=async()=>({id:'A'.repeat(20), key:'B'.repeat(32)});
      cloudWatch=(id,onList)=>{ window.__cloudArgs.push(id); setTimeout(()=>onList([fromCloud('guestUid1',{name:'Asha',as:'',yes:true,n:2,note:'See you!',at:{toMillis:()=>Date.now()}})]),50); return ()=>{}; }`);
    await js(`document.querySelector('#cloudOn').click()`); await until(`!document.querySelector('#cloudOnBox').hidden`);
    await until(`document.querySelector('#cloudLive').textContent.includes('1 online reply')`);
    assert.equal(await js(`document.querySelector('#cloudManage').value.split('#')[1]`), 'rsvps=' + 'A'.repeat(20) + '.' + 'B'.repeat(32));
    shareUrl = await js(`document.querySelector('#shareUrl').value`);
    assert.equal(await js(`(async()=>(await decode(${JSON.stringify(shareUrl)}.split('#i=')[1])).cloud.id)()`), 'A'.repeat(20));
    assert.ok(!shareUrl.includes('B'.repeat(8)));
    await js(`document.querySelector('#openTracker').click()`); await sleep(300);
    assert.ok((await js(`document.querySelector('#tList').textContent`)).includes('Online · '));
    assert.equal(await js(`+document.querySelector('.t-stat b').textContent`), 2);
    await js(`document.querySelector('#trackerClose').click()`);
  });

  await check('PNG export makes a 1080-wide image', async () => {
    const r = await js(`(async()=>{ const b=await exportPng({...JSON.parse(localStorage.getItem('invito-draft')), guests:undefined, guest:null, lang:'en'}); const bm=await createImageBitmap(b); return {type:b.type, size:b.size, w:bm.width, h:bm.height}; })()`);
    assert.equal(r.type, 'image/png'); assert.equal(r.w, 1080); assert.ok(r.h > 2200 && r.size > 50000, JSON.stringify(r));
  });

  await check('print / PDF export lays the invitation out on DL pages', async () => {
    const r = await js(`(async()=>{ let printed=0; window.print=()=>{ printed++; }; await printInvite({...JSON.parse(localStorage.getItem('invito-draft')), guests:undefined, guest:null, lang:'en'});
      const pgs=[...document.querySelectorAll('#printSheet .pg img')]; return {printed, pages:pgs.length, ok:pgs.every(i=>i.naturalWidth>300)}; })()`);
    assert.equal(r.printed, 1); assert.ok(r.pages >= 3 && r.ok, JSON.stringify(r));
    const pdf = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true });
    const bytes = Buffer.from(pdf.result.data, 'base64'); const n = (bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    assert.equal(n, r.pages, `PDF pages ${n} vs sheet pages ${r.pages}`);
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'invitation.pdf'), bytes);
    await js(`window.dispatchEvent(new Event('afterprint'))`);
  });

  await check('video invite records with generated music (4x speed) and decodes', async () => {
    const r = await js(`(async()=>{ const v=await recordVideo({...JSON.parse(localStorage.getItem('invito-draft')), guests:undefined, guest:null, lang:'en'}, {music:'gen', speed:4});
      const el=document.createElement('video'); el.muted=true; el.src=URL.createObjectURL(v.blob); await new Promise((res,rej)=>{ el.onloadedmetadata=res; el.onerror=()=>rej(new Error('video does not decode')); });
      if(!isFinite(el.duration)){ el.currentTime=1e9; await new Promise(r=>el.ontimeupdate=r); }
      return {type:v.type, ext:v.ext, size:v.blob.size, w:el.videoWidth, h:el.videoHeight, dur:el.duration, mime:videoMime()}; })()`);
    console.log('      video:', JSON.stringify(r));
    assert.ok(r.size > 50000, 'size ' + r.size); assert.equal(r.w, 720); assert.equal(r.h, 1280); assert.ok(r.dur > 3, 'duration ' + r.dur);
  });

  await check('a WebM recording (what Firefox makes) is converted to MP4 in the browser', async () => {
    const r = await js(`(async()=>{ const v=await recordVideo({...JSON.parse(localStorage.getItem('invito-draft')), guests:undefined, guest:null, lang:'en'}, {music:'gen', speed:6, container:'video/webm'});
      const t0=performance.now(); let dl=0; const mp4=await toMp4(v.blob, {onDownload:x=>dl=x}); const head=new Uint8Array(await mp4.slice(0,12).arrayBuffer());
      const el=document.createElement('video'); el.muted=true; el.src=URL.createObjectURL(mp4); await new Promise((res,rej)=>{ el.onloadedmetadata=res; el.onerror=()=>rej(new Error('mp4 does not decode')); });
      return {inType:v.type, outType:mp4.type, box:String.fromCharCode(...head.slice(4,8)), w:el.videoWidth, h:el.videoHeight, dur:el.duration, size:mp4.size, secs:Math.round((performance.now()-t0)/1000), dl}; })()`);
    console.log('      mp4:', JSON.stringify(r));
    assert.equal(r.inType, 'video/webm'); assert.equal(r.outType, 'video/mp4'); assert.equal(r.box, 'ftyp');
    assert.equal(r.w, 720); assert.equal(r.h, 1280); assert.ok(r.dur > 2, 'duration ' + r.dur);
  });

  await check('video button in the Share step produces a playable file', async () => {
    await js(`window.__rv=recordVideo; recordVideo=(d,o)=>window.__rv(d,{...o, speed:8})`).catch(() => {});
    await js(`document.querySelector('#vidMusic').value='none'; document.querySelector('#vidBtn').click()`);
    await until(`!document.querySelector('#vidActs').hidden`, 30000);
    assert.match(await js(`document.querySelector('#vidFmt').textContent`), /MP4|WebM/);
  });

  let msg = '';
  await check('a guest opens the link, picks events and the WhatsApp reply is structured', async () => {
    await send('Page.navigate', { url: 'about:blank' }); await sleep(300);
    await send('Page.navigate', { url: shareUrl.replace(/^https?:\/\/[^/]+\//, BASE) + '&g=' + Buffer.from('Ravi Mama & family').toString('base64url') });
    await until(`!!document.querySelector('#viewerHost .iv')`, 30000);
    assert.ok(await js(`!!document.querySelector('#viewerHost .iv.solo')`));
    assert.match(await js(`document.title`), /^Meera|^Diana|— You're invited$/);
    await js(`window.open=(u)=>{ window.__wa=u; return null; }; cloudSend=async(id,r)=>{ window.__sent={id,r}; }`);
    await js(`document.querySelector('[data-rsvp]').click()`); await sleep(300);
    assert.equal(await js(`document.querySelectorAll('.iv-evs input').length`), 4);
    await js(`(()=>{ const f=document.querySelector('.iv-form'); f.elements.gname.value='Ravi'; document.querySelector('[data-g="1"]').click(); document.querySelector('[data-g="1"]').click();
      document.querySelectorAll('.iv-evs input')[0].click(); f.elements.note.value='Will bring the gift'; f.querySelector('[data-via="wa"]').click(); })()`); await sleep(300);
    const url = await js(`window.__wa`);
    assert.ok(url && url.startsWith('https://wa.me/919840000000?text='), url);
    msg = decodeURIComponent(url.split('text=')[1]);
    assert.match(msg, /^RSVP — .+ · Birthday\nName: Ravi\nInvited as: Ravi Mama & family\nAttending: Yes \(3 guests\)\nEvents: .+ · .+ · .+\nNote: Will bring the gift$/);
    const sent = await js(`window.__sent`);
    assert.equal(sent.id, 'A'.repeat(20));
    assert.deepStrictEqual({ name: sent.r.name, as: sent.r.as, yes: sent.r.yes, n: sent.r.n, ev: sent.r.ev.length }, { name: 'Ravi', as: 'Ravi Mama & family', yes: true, n: 3, ev: 3 });
    await shot('guest-birthday');
    // the host's tests below don't use online replies: forget them so nothing loads Firebase
    await js(`(()=>{ const d=JSON.parse(localStorage.getItem('invito-draft')); delete d.cloud; localStorage.setItem('invito-draft', JSON.stringify(d)); })()`);
  });

  await check('the host pastes the reply into the guest list and sees headcounts', async () => {
    await send('Page.navigate', { url: BASE + '#rsvps' }); await until(`!!document.querySelector('#tracker:not([hidden])')`);
    await js(`document.querySelector('#tPaste').value=${JSON.stringify('[15/12/26, 6:01 pm] Ravi: ' + msg + '\n[15/12/26, 6:09 pm] Kumar: RSVP — x · Birthday\nName: Kumar\nAttending: Sorry, can’t make it')}; document.querySelector('#tAdd').click()`); await sleep(300);
    const stats = await js(`[...document.querySelectorAll('.t-stat b')].map(b=>+b.textContent)`);
    assert.deepStrictEqual(stats.slice(0, 3), [3, 1, 1]);
    const evs = await js(`[...document.querySelectorAll('.t-ev')].map(e=>e.textContent)`);
    assert.equal(evs.filter(t => /\D3 from 1 reply$/.test(t)).length, 3, evs.join(' | '));
    assert.equal(evs.filter(t => /\D0 from 0 replies$/.test(t)).length, 1, evs.join(' | '));
    assert.equal(JSON.parse(await js(`localStorage.getItem('invito-rsvps')`)).length, 2);
    await shot('tracker');
  });

  await check('no script errors during the run', async () => { assert.deepStrictEqual(errors.filter(e => !/favicon|Failed to load resource/.test(e)), []); });
} finally {
  ws?.close(); chrome.kill(); server.close();
  await sleep(500); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
const failed = results.filter(r => r[0] === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
