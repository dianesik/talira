import { chromium } from 'playwright';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function nahodneZdrzanie(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export class Fetcher {
  constructor({ baseUrl, delayMinMs = 30000, delayMaxMs = 40000, maxRetries = 3, retryBaseMs = 8000 } = {}) {
    this.baseUrl = baseUrl;
    this.delayMinMs = delayMinMs;
    this.delayMaxMs = delayMaxMs;
    this.maxRetries = maxRetries;
    this.retryBaseMs = retryBaseMs;
    this.browser = null;
    this.lastFetchAt = 0;
  }

  async start() {
    this.browser = await chromium.launch({ headless: true });
    this.context = await this.browser.newContext({
      userAgent: UA,
      viewport: { width: 1440, height: 900 },
      locale: 'sk-SK'
    });
    this.page = await this.context.newPage();
    await this.page.goto('https://www.alza.sk/', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    await this.page.waitForTimeout(2000);
    // Suhlas s cookies (akitvne tlacidlo) - ak sa zobrazi, skus kliknut.
    try {
      const tlacidlo = this.page.locator('button:has-text("Rozumiem")').first();
      if (await tlacidlo.isVisible({ timeout: 2500 }).catch(() => false)) {
        await tlacidlo.click();
        await this.page.waitForTimeout(800);
      }
    } catch {}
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

  async get(url, { dumpTo = null } = {}) {
    let lastErr;
    for (let pokus = 0; pokus <= this.maxRetries; pokus++) {
      await this.tempo();
      try {
        const resp = await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
        if (!resp) throw new Error('ziadna odpoved');
        if (resp.status() === 403) throw new Error('HTTP 403 (bot-detekcia)');
        await this.page.waitForTimeout(1200);
        const html = await this.page.content();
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
        await this.page.waitForTimeout(zdrzanie);
        await this.page.goto('https://www.alza.sk/', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
      }
    }
    throw lastErr;
  }

  async close() {
    if (this.browser) await this.browser.close();
  }
}