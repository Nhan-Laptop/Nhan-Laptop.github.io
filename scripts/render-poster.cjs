/**
 * Renders the static posters + social image from the real galaxy engine:
 *
 *   public/galaxy-poster.webp        1920x1080  (${base}/?poster)
 *   public/galaxy-poster-mobile.webp  900x1600  (${base}/?poster&variant=mobile)
 *   public/og.jpg                    1200x630   (composited from desktop poster)
 *
 * Run against a running server (dev or preview):
 *
 *   node scripts/render-poster.cjs http://127.0.0.1:4321
 *
 * Zero-dependency fallbacks: uses Playwright when installed, otherwise drives a
 * local Chrome/Chromium over CDP via Node 22's built-in WebSocket. Uses
 * ImageMagick (magick/convert) when available, otherwise ffmpeg (libwebp/mjpeg).
 */
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const rawBase = (process.argv[2] || 'http://localhost:4321').replace(/\/+$/, '');
let parsedBase;
try {
  parsedBase = new URL(rawBase);
} catch {
  throw new Error(`Invalid base URL: ${rawBase}`);
}
if (parsedBase.protocol !== 'http:' && parsedBase.protocol !== 'https:') {
  throw new Error(`Unsupported URL protocol: ${parsedBase.protocol}`);
}
const base = rawBase;

const outDir = path.join(__dirname, '..', 'public');
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'poster-'));
const NEED_NO_SANDBOX = Boolean(
  process.env.CI ||
  process.env.POSTER_NO_SANDBOX === '1' ||
  (typeof process.getuid === 'function' && process.getuid() === 0),
);

const CLEAN_CSS =
  'main > section, header, footer, nav, dialog, .fixed.bottom-5, [data-poster], [data-stage-scrim], [data-pet-root], [data-pet-dock], [data-pet-popover] { display: none !important; } canvas { transition: none !important; }';
const CLEAN_INIT = `(() => {
  const css = ${JSON.stringify(CLEAN_CSS)};
  const inject = () => {
    const s = document.createElement('style');
    s.id = 'poster-clean';
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  else inject();
})();`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* --------------------------------------------------------------- encoders */

function which(bin) {
  if (!bin) return null;
  if (path.isAbsolute(bin)) return fs.existsSync(bin) ? bin : null;
  try {
    const out = execFileSync(process.platform === 'win32' ? 'where' : 'which', [bin], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out.split(/\r?\n/)[0] || null;
  } catch {
    return null;
  }
}

function detectEncoder() {
  for (const bin of ['magick', 'convert']) {
    if (!which(bin)) continue;
    try {
      execFileSync(bin, ['-version'], { stdio: 'ignore' });
      return { kind: 'magick', bin };
    } catch {}
  }
  const ffmpeg = which('ffmpeg');
  if (ffmpeg) {
    try {
      execFileSync(ffmpeg, ['-version'], { stdio: 'ignore' });
      return { kind: 'ffmpeg', bin: ffmpeg };
    } catch {}
  }
  throw new Error('No image encoder found: install ImageMagick (magick/convert) or ffmpeg');
}

function encode(enc, pngPath, outPath, format) {
  const tmpOut = path.join(TMP_ROOT, `stage-${path.basename(outPath)}`);
  if (enc.kind === 'magick') {
    const quality = format === 'webp' ? '82' : '86';
    execFileSync(enc.bin, [pngPath, '-quality', quality, tmpOut], { stdio: ['ignore', 'ignore', 'pipe'] });
  } else if (format === 'webp') {
    execFileSync(enc.bin, ['-y', '-i', pngPath, '-c:v', 'libwebp', '-quality', '82', tmpOut], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
  } else {
    execFileSync(enc.bin, ['-y', '-i', pngPath, '-q:v', '3', tmpOut], { stdio: ['ignore', 'ignore', 'pipe'] });
  }
  const st = fs.statSync(tmpOut);
  if (!st.size) throw new Error(`Encoded output is empty: ${outPath}`);
  fs.copyFileSync(tmpOut, outPath);
}

/* ------------------------------------------------------------ OG template */

function buildOgHtml(desktopPngPath) {
  const img = fs.readFileSync(desktopPngPath).toString('base64');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;width:1200px;height:630px;overflow:hidden;background:#020309}
    .bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:62% 50%}
    .t{position:absolute;inset:0;padding:64px;background:linear-gradient(90deg,rgba(2,3,9,.85),rgba(2,3,9,0));box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end;gap:14px;font-family:system-ui,sans-serif;color:#edeff5}
    h1{margin:0;font-size:76px;letter-spacing:-.05em;font-weight:600;line-height:1}
    p{margin:0;font-size:28px;color:#a3aabd;max-width:640px}
    span{font:500 20px ui-monospace,monospace;color:#ffc98b;letter-spacing:.08em;text-transform:uppercase}
  </style></head><body><img class="bg" src="data:image/png;base64,${img}" alt=""><div class="t"><span>nhan-laptop.github.io</span><h1>Nhan's Security Log</h1><p>Cryptography, CTF writeups and malware internals.</p></div></body></html>`;
}

/* ----------------------------------------------------------- Playwright */

async function openPlaywright() {
  const { chromium } = require('playwright');
  const args = [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-dev-shm-usage',
  ];
  if (NEED_NO_SANDBOX) args.push('--no-sandbox');
  const browser = await chromium.launch({ args });
  return {
    backend: 'playwright',
    async capturePoster(url, { width, height }) {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      try {
        const page = await ctx.newPage();
        await page.addInitScript(CLEAN_INIT);
        await page.goto(url, { waitUntil: 'load' });
        await page.waitForFunction(() => Boolean(window.__posterReady), null, { timeout: 180000 });
        await page.waitForTimeout(1500);
        return await page.screenshot({ type: 'png' });
      } finally {
        await ctx.close();
      }
    },
    async captureHtml(html, { width, height }) {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      try {
        const page = await ctx.newPage();
        await page.setContent(html, { waitUntil: 'load' });
        await page
          .waitForFunction(
            () => {
              const img = document.querySelector('.bg');
              return Boolean(img && img.complete && img.naturalWidth > 0);
            },
            null,
            { timeout: 10000 },
          )
          .catch(() => {});
        await page.waitForTimeout(250);
        return await page.screenshot({ type: 'png' });
      } finally {
        await ctx.close();
      }
    },
    async close() {
      await browser.close();
    },
  };
}

/* -------------------------------------------------------- Chrome via CDP */

class CdpConnection {
  constructor(url) {
    this.url = url;
    this.id = 0;
    this.pending = new Map();
    this.ws = null;
    this.closed = false;
  }

  open() {
    if (typeof WebSocket !== 'function') {
      return Promise.reject(new Error('Global WebSocket unavailable (Node 22+ required for Chrome CDP fallback)'));
    }
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.addEventListener('open', () => resolve(), { once: true });
      ws.addEventListener('error', () => reject(new Error('CDP WebSocket connection error')), { once: true });
      ws.addEventListener('message', (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.id && this.pending.has(msg.id)) {
          const entry = this.pending.get(msg.id);
          clearTimeout(entry.timer);
          this.pending.delete(msg.id);
          if (msg.error) entry.reject(new Error(`${msg.error.message || 'CDP error'} (${msg.error.code ?? ''})`));
          else entry.resolve(msg.result);
        }
      });
      ws.addEventListener('close', () => {
        this.closed = true;
        for (const entry of this.pending.values()) {
          clearTimeout(entry.timer);
          entry.reject(new Error('CDP connection closed'));
        }
        this.pending.clear();
      });
    });
  }

  send(method, params = {}, sessionId, timeoutMs = 30000) {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP connection closed before ${method}`));
    }
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out (${method})`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify(payload));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  close() {
    this.closed = true;
    try {
      this.ws?.close();
    } catch {}
  }
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'google-chrome',
    'chromium',
  ];
  for (const candidate of candidates) {
    const bin = which(candidate);
    if (bin) return bin;
  }
  throw new Error('Chrome/Chromium not found: set CHROME_PATH or install playwright');
}

function killChromeProcess(child) {
  try {
    if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
  } catch {}
  try {
    child.kill('SIGKILL');
  } catch {}
}

async function openChromeCdp() {
  const bin = findChrome();
  const profileDir = path.join(TMP_ROOT, 'chrome-profile');
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--window-size=1920,1080',
    'about:blank',
  ];
  if (NEED_NO_SANDBOX) args.push('--no-sandbox');
  const child = spawn(bin, args, { detached: process.platform !== 'win32', stdio: ['ignore', 'ignore', 'pipe'] });
  const exitPromise = new Promise((resolve) => child.once('exit', resolve));

  let cdp = null;
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools endpoint')), 30000);
      const cleanup = () => {
        clearTimeout(timer);
        child.stderr.off('data', onData);
        child.off('exit', onExit);
        child.off('error', onError);
      };
      const onData = (chunk) => {
        buf = (buf + chunk.toString()).slice(-8192);
        const match = buf.match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) {
          cleanup();
          child.stderr.resume();
          resolve(match[1]);
        }
      };
      const onExit = (code) => {
        cleanup();
        reject(new Error(`Chrome exited before DevTools was ready (code ${code}): ${buf.slice(-600)}`));
      };
      const onError = (err) => {
        cleanup();
        reject(err);
      };
      child.stderr.on('data', onData);
      child.once('exit', onExit);
      child.once('error', onError);
    });

    cdp = new CdpConnection(wsUrl);
    await cdp.open();
  } catch (err) {
    cdp?.close();
    killChromeProcess(child);
    throw err;
  }

  async function withPage(fn) {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    try {
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      await cdp.send('Page.enable', {}, sessionId);
      await cdp.send('Runtime.enable', {}, sessionId);
      return await fn(sessionId);
    } finally {
      try {
        await cdp.send('Target.closeTarget', { targetId }, undefined, 5000);
      } catch {}
    }
  }

  return {
    backend: `chrome-cdp (${bin})`,
    async capturePoster(url, { width, height }) {
      return withPage(async (sessionId) => {
        await cdp.send(
          'Emulation.setDeviceMetricsOverride',
          { width, height, deviceScaleFactor: 1, mobile: false },
          sessionId,
        );
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: CLEAN_INIT }, sessionId);
        const nav = await cdp.send('Page.navigate', { url }, sessionId);
        if (nav?.errorText) throw new Error(`Navigation failed for ${url}: ${nav.errorText}`);
        const deadline = Date.now() + 180000;
        let ready = false;
        while (Date.now() < deadline) {
          await sleep(500);
          try {
            const res = await cdp.send(
              'Runtime.evaluate',
              { expression: 'Boolean(window.__posterReady)', returnByValue: true },
              sessionId,
              15000,
            );
            if (res?.result?.value === true) {
              ready = true;
              break;
            }
          } catch (err) {
            if (cdp.closed || /CDP connection closed/i.test(String(err?.message))) throw err;
          }
        }
        if (!ready) throw new Error(`Timed out waiting for window.__posterReady at ${url}`);
        await sleep(1500);
        const { data } = await cdp.send(
          'Page.captureScreenshot',
          { format: 'png', captureBeyondViewport: false, fromSurface: true },
          sessionId,
          60000,
        );
        return Buffer.from(data, 'base64');
      });
    },
    async captureHtml(html, { width, height }) {
      return withPage(async (sessionId) => {
        await cdp.send(
          'Emulation.setDeviceMetricsOverride',
          { width, height, deviceScaleFactor: 1, mobile: false },
          sessionId,
        );
        const { frameTree } = await cdp.send('Page.getFrameTree', {}, sessionId);
        await cdp.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html }, sessionId, 30000);
        const deadline = Date.now() + 10000;
        while (Date.now() < deadline) {
          await sleep(100);
          try {
            const res = await cdp.send(
              'Runtime.evaluate',
              {
                expression:
                  "(() => { const i = document.querySelector('.bg'); return !!(i && i.complete && i.naturalWidth > 0); })()",
                returnByValue: true,
              },
              sessionId,
              5000,
            );
            if (res?.result?.value === true) break;
          } catch (err) {
            if (cdp.closed || /CDP connection closed/i.test(String(err?.message))) throw err;
          }
        }
        await sleep(250);
        const { data } = await cdp.send(
          'Page.captureScreenshot',
          { format: 'png', captureBeyondViewport: false, fromSurface: true },
          sessionId,
          30000,
        );
        return Buffer.from(data, 'base64');
      });
    },
    async close() {
      try {
        await cdp.send('Browser.close', {}, undefined, 2500);
      } catch {}
      cdp.close();
      await Promise.race([exitPromise, sleep(1500)]);
      killChromeProcess(child);
      await Promise.race([exitPromise, sleep(300)]);
    },
  };
}

/* -------------------------------------------------------------------- main */

(async () => {
  let browser = null;
  let cleaned = false;
  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    try {
      if (browser) await browser.close();
    } catch {}
    try {
      fs.rmSync(TMP_ROOT, { recursive: true, force: true });
    } catch {}
  };
  const onSignal = (sig) => {
    void cleanup().finally(() => process.exit(sig === 'SIGINT' ? 130 : 143));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  try {
    const encoder = detectEncoder();
    try {
      browser = await openPlaywright();
    } catch (err) {
      const msg = String(err?.message || '');
      const fallbackable = err?.code === 'MODULE_NOT_FOUND' || /Executable doesn't exist|Failed to launch/i.test(msg);
      if (!fallbackable) throw err;
      browser = await openChromeCdp();
    }
    console.log(`Browser: ${browser.backend} | Encoder: ${encoder.bin}`);

    const desktopPng = path.join(TMP_ROOT, 'poster-desktop.png');
    fs.writeFileSync(
      desktopPng,
      await browser.capturePoster(`${base}/?poster`, { width: 1920, height: 1080 }),
    );
    const desktopOut = path.join(outDir, 'galaxy-poster.webp');
    encode(encoder, desktopPng, desktopOut, 'webp');

    const mobilePng = path.join(TMP_ROOT, 'poster-mobile.png');
    fs.writeFileSync(
      mobilePng,
      await browser.capturePoster(`${base}/?poster&variant=mobile`, { width: 900, height: 1600 }),
    );
    const mobileOut = path.join(outDir, 'galaxy-poster-mobile.webp');
    encode(encoder, mobilePng, mobileOut, 'webp');

    const ogPng = path.join(TMP_ROOT, 'og.png');
    fs.writeFileSync(
      ogPng,
      await browser.captureHtml(buildOgHtml(desktopPng), { width: 1200, height: 630 }),
    );
    const ogOut = path.join(outDir, 'og.jpg');
    encode(encoder, ogPng, ogOut, 'jpg');

    for (const file of [desktopOut, mobileOut, ogOut]) {
      const kb = (fs.statSync(file).size / 1024).toFixed(1);
      console.log(`Wrote ${path.relative(path.join(__dirname, '..'), file)} (${kb} KB)`);
    }
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
})();
