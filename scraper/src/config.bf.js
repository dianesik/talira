export const CONFIG = {
  baseUrl: 'https://www.alza.sk',

  // Black Friday pouziva priame percentualne zlavy, nie kuponove kody.
  // Filter prebieha v bf-scraper.js cez minZlavaPercento.
  coupons: [],
  minZlavaPercento: 40,   // jednotný prah (docs/scrapery.md)

  // BF landing page nie je klasicka kategoria — produkty sa nacitavaju cez JS.
  // Vzdy pouzi --bf-odkryt, ktory objavi skutocne sub-kategorie
  // napr. /mobily.../black-friday/18890259-y0.htm (spravne strankuju).
  categories: [],

  // URL event stranky pre --bf-odkryt.
  alzaDniUrl: 'https://www.alza.sk/black-friday',

  blokujZdroje: true,

  maxPages: 60,

  delayMinMs: 4000,
  delayMaxMs: 8000,
  retryBaseMs: 8000,
  maxRetries: 3,

  paralelneKategorie: 2
};
