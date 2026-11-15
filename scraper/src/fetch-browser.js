import { chromium } from 'playwright';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function nahodneZdrzanie(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export class Fetcher {
  constructor({ baseUrl, delayMinMs = 30000, delayMaxMs = 40000, maxRetries = 3, retryBaseMs = 8000, pageLoadWaitMs = 800, waitUntil = 'domcontentloaded' } = {}) {
    this.baseUrl = baseUrl;
    this.delayMinMs = delayMinMs;
    this.delayMaxMs = delayMaxMs;
    this.maxRetries = maxRetries;
    this.retryBaseMs = retryBaseMs;
    this.pageLoadWaitMs = pageLoadWaitMs;
    this.waitUntil = waitUntil;
    this.browser = null;
    this.lastFetchAt = 0;
  }

  async start({ blokujZdroje = true } = {}) {
    this.browser = await chromium.launch({ headless: true });
    this.context = await this.browser.newContext({
      userAgent: UA,
      viewport: { width: 1440, height: 900 },
      locale: 'sk-SK'
    });

    if (blokujZdroje) {
      // Blokuj obrazky, CSS, fonty, media - nepotrebujeme ich pre parsovanie.
      // Usetri ~3-5 s a ~3-4 MB na kazdu stranku.
      await this.context.route('**/*', (route) => {
        const typ = route.request().resourceType();
        if (['image', 'stylesheet', 'font', 'media', 'websocket'].includes(typ)) {
          route.abort();
        } else {
          route.continue();
        }
      });
    }

    this.page = await this.context.newPage();
    await this.page.goto('https://www.alza.sk/', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    await this.page.waitForTimeout(1500);
    try {
      const tlacidlo = this.page.locator('button:has-text("Rozumiem")').first();
      if (await tlacidlo.isVisible({ timeout: 2500 }).catch(() => false)) {
        await tlacidlo.click();
        await this.page.waitForTimeout(600);
      }
    } catch {}
  }

  // Otvori novu stranku v rovnakom kontexte (zdielaju cookies/session).
  // Pouzivane pre paralelne spracovanie kategorii.
  async novaNahradnaStranka() {
    const stranka = await this.context.newPage();
    return stranka;
  }

  async tempo() {
    const now = Date.now();
    const zdrzanie = nahodneZdrzanie(this.delayMinMs, this.delayMaxMs);
    const odPosledneho = now - this.lastFetchAt;
    if (odPosledneho < zdrzanie) {
      await new Promise(r => setTimeout(r, zdrzanie - odPosledneho));
    }
    this.lastFetchAt = Date.now();
  }

  // stranka: konkretna Page instancia (pre paralel) alebo null = this.page
  async get(url, { dumpTo = null, stranka = null } = {}) {
    const pg = stranka || this.page;
    let lastErr;
    for (let pokus = 0; pokus <= this.maxRetries; pokus++) {
      await this.tempo();
      try {
        const resp = await pg.goto(url, { waitUntil: this.waitUntil, timeout: 90000 });
        if (!resp) throw new Error('ziadna odpoved');
        if (resp.status() === 403) throw new Error('HTTP 403 (bot-detekcia)');
        await pg.waitForTimeout(this.pageLoadWaitMs);
        const html = await pg.content();
        // Uvolni DOM okamzite — dlhe scraping runs inak nakopcuju stovky MB
        pg.goto('about:blank', { waitUntil: 'commit' }).catch(() => {});
        if (html.includes('Rozumiem') && html.length < 2000) {
          throw new Error('suhlas cookies bez obsahu');
        }
        if (dumpTo) {
          const fs = await import('node:fs/promises');
          await fs.writeFile(dumpTo, html);
        }
        return html;
      } catch (e) {
        lastErr = e;
        const zdrzanie = this.retryBaseMs * 2 ** pokus;
        console.warn(`  retry ${pokus + 1}/${this.maxRetries + 1} pre ${url}: ${e.message} (pockam ${zdrzanie} ms)`);
        await pg.waitForTimeout(zdrzanie);
        await pg.goto('https://www.alza.sk/', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
      }
    }
    throw lastErr;
  }

  async close() {
    if (this.browser) await this.browser.close();
  }
}