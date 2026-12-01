import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, extname, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const rootDir = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(rootDir, '../dist');

const VIEWPORTS = [
  { name: 'celular-compacto-pe', width: 360, height: 640 },
  { name: 'celular-padrao-pe', width: 390, height: 844 },
  { name: 'celular-grande-pe', width: 430, height: 932 },
  { name: 'celular-compacto-deitado', width: 667, height: 375 },
  { name: 'celular-padrao-deitado', width: 844, height: 390 },
  { name: 'tablet-pe', width: 768, height: 1024 },
  { name: 'tablet-deitado', width: 1024, height: 768 },
  { name: 'desktop-horizontal', width: 1440, height: 900 },
  { name: 'monitor-vertical', width: 900, height: 1200 },
  { name: 'desktop-fullhd', width: 1920, height: 1080 }
];

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4'
};

function findBrowserBinary() {
  const candidates = [
    process.env.BROWSER_BIN,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  ].filter(Boolean);
  for (const bin of candidates) {
    if (existsSync(bin)) return bin;
  }
  throw new Error('Nenhum navegador Chromium/Edge encontrado para testes.');
}

function startStaticServer() {
  return new Promise(resolveServer => {
    const server = createServer((req, res) => {
      const clean = decodeURIComponent((req.url || '/').split('?')[0]).replace(/\/+$/, '') || '/';
      const candidates =
        clean === '/'
          ? [resolve(distDir, 'index.html')]
          : [
              resolve(distDir, '.' + clean),
              resolve(distDir, '.' + clean + '.html'),
              resolve(distDir, '.' + clean, 'index.html')
            ];
      const file = candidates.find(c => c.startsWith(distDir) && existsSync(c) && statSync(c).isFile());
      if (!file) {
        res.writeHead(404).end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': mimeTypes[extname(file)] || 'application/octet-stream' });
      res.end(readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolveServer({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

class CdpSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', event => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve: r, reject: j } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) j(new Error(msg.error.message));
        else r(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }

  async send(method, params = {}, sessionId = undefined) {
    await this.ready;
    const id = ++this.seq;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((res, rej) => {
      this.pending.set(id, { resolve: res, reject: rej });
      this.ws.send(JSON.stringify(payload));
    });
  }

  once(method, predicate = () => true) {
    return new Promise(res => {
      const list = this.listeners.get(method) || [];
      const handler = params => {
        if (predicate(params)) {
          const idx = list.indexOf(handler);
          if (idx >= 0) list.splice(idx, 1);
          res(params);
        }
      };
      list.push(handler);
      this.listeners.set(method, list);
    });
  }

  close() {
    this.ws.close();
  }
}

async function launchHeadless() {
  const bin = findBrowserBinary();
  const userDataDir = mkdtempSync(join(tmpdir(), 'duetto-cdp-'));
  const proc = spawn(
    bin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank'
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );

  const wsUrl = await new Promise((res, rej) => {
    let stderr = '';
    const timer = setTimeout(() => rej(new Error(`Timeout iniciando navegador: ${stderr}`)), 10000);
    proc.stderr.on('data', chunk => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        res(match[1]);
      }
    });
    proc.once('exit', code => {
      clearTimeout(timer);
      rej(new Error(`Navegador encerrou cedo (${code}): ${stderr}`));
    });
  });

  const cdp = new CdpSession(wsUrl);
  await cdp.ready;

  return {
    cdp,
    async cleanup() {
      cdp.close();
      proc.kill();
      await new Promise(r => setTimeout(r, 250));
      try {
        rmSync(userDataDir, { recursive: true, force: true });
      } catch {}
    }
  };
}

async function withPage(cdp, viewport, fn) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send(
    'Emulation.setDeviceMetricsOverride',
    {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: viewport.width < 1024
    },
    sessionId
  );

  const goto = async url => {
    const loaded = cdp.once('Page.loadEventFired');
    await cdp.send('Page.navigate', { url }, sessionId);
    await loaded;
    await evaluate(`document.fonts ? document.fonts.ready.then(() => true) : true`);
    await new Promise(r => setTimeout(r, 60));
  };

  const evaluate = async expression => {
    const res = await cdp.send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      sessionId
    );
    if (res.exceptionDetails) {
      throw new Error(`Erro JS na página: ${res.exceptionDetails.text}`);
    }
    return res.result.value;
  };

  try {
    await fn({ goto, evaluate });
  } finally {
    await cdp.send('Target.closeTarget', { targetId });
  }
}

const { server, baseUrl } = await startStaticServer();
const browser = await launchHeadless();

try {
  console.log(`Iniciando bateria de layout em ${VIEWPORTS.length} telas (${baseUrl})...\n`);

  for (const vp of VIEWPORTS) {
    await withPage(browser.cdp, vp, async ({ goto, evaluate }) => {
      // 1. Testar /links (Linktree)
      await goto(`${baseUrl}/links`);
      const hubReport = await evaluate(`(() => {
        const doc = document.documentElement;
        const links = [...document.querySelectorAll('.hub-link')];
        const sponsors = [...document.querySelectorAll('.hub-sponsor')];
        const logo = document.querySelector('.hub-logo').getBoundingClientRect();
        const title = document.querySelector('#hub-title').getBoundingClientRect();
        const ogImage = document.querySelector('meta[property="og:image"]')?.content || '';
        const ogUrl = document.querySelector('meta[property="og:url"]')?.content || '';
        const brokenImgs = [...document.images].filter(i => i.complete && i.naturalWidth === 0).length;

        const inViewport = rect =>
          rect.width > 0 &&
          rect.height > 0 &&
          rect.top >= -0.5 &&
          rect.left >= -0.5 &&
          rect.bottom <= innerHeight + 0.5 &&
          rect.right <= innerWidth + 0.5;

        return {
          scrollWidth: doc.scrollWidth,
          scrollHeight: doc.scrollHeight,
          innerWidth,
          innerHeight,
          linksCount: links.length,
          allLinksInBounds: links.every(el => inViewport(el.getBoundingClientRect())),
          sponsorsCount: sponsors.length,
          allSponsorsInBounds: sponsors.every(el => inViewport(el.getBoundingClientRect())),
          sponsorsUntruncated: [...document.querySelectorAll('.hub-sponsor-placeholder')].every(
            el => el.scrollWidth <= el.parentElement.clientWidth
          ),
          logoInBounds: inViewport(logo),
          titleInBounds: inViewport(title),
          brokenImgs,
          ogImage,
          ogUrl,
          moreHref: document.querySelector('.hub-link--more')?.getAttribute('href')
        };
      })()`);

      assert.equal(
        hubReport.scrollWidth <= hubReport.innerWidth,
        true,
        `[${vp.name}] /links estourou na horizontal (${hubReport.scrollWidth} > ${hubReport.innerWidth})`
      );
      assert.equal(
        hubReport.scrollHeight <= hubReport.innerHeight,
        true,
        `[${vp.name}] /links gerou rolagem vertical (${hubReport.scrollHeight} > ${hubReport.innerHeight})`
      );
      assert.equal(hubReport.linksCount, 6, `[${vp.name}] /links deve ter 6 links`);
      assert.equal(hubReport.allLinksInBounds, true, `[${vp.name}] /links tem botão fora da viewport`);
      assert.equal(hubReport.sponsorsCount, 4, `[${vp.name}] /links deve ter 4 slots de patrocinadores`);
      assert.equal(hubReport.allSponsorsInBounds, true, `[${vp.name}] /links tem patrocinador fora da viewport`);
      assert.equal(hubReport.sponsorsUntruncated, true, `[${vp.name}] /links cortou texto do patrocinador`);
      assert.equal(hubReport.logoInBounds, true, `[${vp.name}] /links logo fora da viewport`);
      assert.equal(hubReport.titleInBounds, true, `[${vp.name}] /links título fora da viewport`);
      assert.equal(hubReport.brokenImgs, 0, `[${vp.name}] /links tem imagem quebrada`);
      assert.ok(hubReport.ogImage.startsWith('https://'), `[${vp.name}] og:image deve ser absoluto`);
      assert.ok(hubReport.ogUrl.endsWith('/links'), `[${vp.name}] og:url deve apontar para /links`);
      assert.equal(hubReport.moreHref, '/', `[${vp.name}] botão 'Conheça o site completo' deve apontar para /`);

      // 2. Simular navegação do botão "Conheça o site completo" -> /
      await goto(`${baseUrl}${hubReport.moreHref}`);
      const siteReport = await evaluate(`(() => {
        const doc = document.documentElement;
        const logo = document.querySelector('.logo').getBoundingClientRect();
        const nav = document.querySelector('.mast-nav').getBoundingClientRect();
        const actions = document.querySelector('#hero-actions').getBoundingClientRect();
        const heroTitle = document.querySelector('#opening-title').getBoundingClientRect();
        const mobileBarStyle = getComputedStyle(document.querySelector('.mobile-bar')).display;
        const brokenImgs = [...document.images].filter(i => i.complete && i.naturalWidth === 0).length;

        const overlaps = (a, b) =>
          a.left < b.right - 1 &&
          a.right > b.left + 1 &&
          a.top < b.bottom - 1 &&
          a.bottom > b.top + 1;

        return {
          scrollWidth: doc.scrollWidth,
          innerWidth,
          heroVisible: heroTitle.width > 0 && heroTitle.height > 0,
          headerCollision: overlaps(logo, nav) || overlaps(logo, actions) || overlaps(nav, actions),
          mobileBarAtTop: mobileBarStyle,
          brokenImgs
        };
      })()`);

      assert.equal(
        siteReport.scrollWidth <= siteReport.innerWidth,
        true,
        `[${vp.name}] / estourou na horizontal (${siteReport.scrollWidth} > ${siteReport.innerWidth})`
      );
      assert.equal(siteReport.heroVisible, true, `[${vp.name}] / abriu sem título visível`);
      assert.equal(siteReport.headerCollision, false, `[${vp.name}] / colisão entre elementos do cabeçalho`);
      assert.equal(siteReport.mobileBarAtTop, 'none', `[${vp.name}] / barra mobile não deve aparecer no topo`);
      assert.equal(siteReport.brokenImgs, 0, `[${vp.name}] / tem imagem quebrada`);

      // Verificar barra inferior após rolar (só deve aparecer em celular em pé < 600px e altura > 540px)
      await evaluate(`window.scrollTo({ top: 900, behavior: 'instant' })`);
      await new Promise(r => setTimeout(r, 80));
      const barAfterScroll = await evaluate(`getComputedStyle(document.querySelector('.mobile-bar')).display`);
      const isPortraitPhone = vp.width < 600 && !(vp.width > vp.height && vp.height <= 540);
      assert.equal(
        barAfterScroll,
        isPortraitPhone ? 'block' : 'none',
        `[${vp.name}] / estado incorreto da .mobile-bar após rolar (${barAfterScroll})`
      );

      console.log(`  OK  ${vp.name.padEnd(26)} (${vp.width}x${vp.height}) — /links e / validados`);
    });
  }

  console.log('\nTodos os 10 cenários passaram com zero falhas!');
} finally {
  await browser.cleanup();
  server.close();
}
