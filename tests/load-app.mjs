// Loads the app's inline <script> from index.html into a Node vm context (no DOM, no boot),
// so the pure helpers (link encode/decode, guest links, i18n) can be tested with `node --test`.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

export function loadApp(file = path.resolve(import.meta.dirname, '..', 'index.html')) {
  const html = fs.readFileSync(file, 'utf8');
  const start = html.indexOf('<script>\nconst SOURCE');
  if (start < 0) throw new Error('main script not found');
  let code = html.slice(start + '<script>'.length, html.indexOf('</script>', start));
  const boot = code.indexOf('/* =====================================================================\n   BOOT');
  if (boot > 0) code = code.slice(0, boot);
  const noop = () => {};
  const el = () => ({ addEventListener: noop, appendChild: noop, setAttribute: noop, style: {}, classList: { add: noop, remove: noop, toggle: noop } });
  const ctx = {
    console, TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream, Uint8Array, URL,
    btoa, atob, Intl, Date, Math, JSON, Promise, setTimeout, clearTimeout, structuredClone, crypto,
    document: { documentElement: { outerHTML: '<html></html>' }, querySelector: () => null, querySelectorAll: () => [], createElement: el, head: el(), fonts: { ready: Promise.resolve() } },
    addEventListener: noop, matchMedia: () => ({ matches: false }), lucide: { createIcons: noop },
    location: { hash: '', origin: 'https://invito.example', pathname: '/', protocol: 'https:', hostname: 'invito.example' },
    navigator: {}, localStorage: { getItem: () => null, setItem: noop },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: 'index.html' });
  return { ctx, get: expr => vm.runInContext(expr, ctx) };
}
