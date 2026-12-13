export const CONFIG = {
  baseUrl: 'https://www.alza.sk',

  // Filtrovanie: iba produkty s PRESNE tymito kuponmi (50 % a 40 % zlava).
  // Ostatne AlzaDni kupony (ALZADNI10, ALZADNI20...) su automaticky vylucene.
  coupons: ['ALZADNI50', 'ALZADNI40'],
  minZlavaPercento: 40,   // jednotný prah (docs/scrapery.md)

  // Kategorie sa prechadzaju pri --alzadni-odkryt automaticky z event stranky.
  // Staticka kategoria tu je fallback ak discovery zlyha - obsahuje vsetky Alza Dni produkty.
  categories: [
    {
      nazov: 'Alza Dni (vsetky)',
      url: 'https://www.alza.sk/alza-dni/e39.htm'
    }
  ],

  // URL hlavnej event stranky Alza Dni (pouziva discover.js na najdenie pod-kategorii).
  alzaDniUrl: 'https://www.alza.sk/alza-dni/e39.htm',

  // Bez resource blockingu (obrazky, CSS, fonty) je kazda stranka ~4 MB a ~5-8 s.
  // S blockingom je to ~100 kB a ~1-2 s. Vypnut len pri debugovani.
  blokujZdroje: true,

  maxPages: Infinity,

  // 4-8 s - bezpecne s resource blockingom a normalnym UA.
  // Zvys na 10000/20000 ak zacnes dostavat 403 alebo CAPTCHA.
  delayMinMs: 4000,
  delayMaxMs: 8000,
  retryBaseMs: 8000,
  maxRetries: 3,

  // Pocet kategorii spracovavanych paralelne (1 = sequencne, 2-4 = rychlejsie).
  // Nezvisuj nad 3, pri vyssich hodnotach roste riziko bot-detekcie.
  paralelneKategorie: 2
};
