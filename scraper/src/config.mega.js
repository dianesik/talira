// Alza „Mega výpredaj" (alza-mega-scraper.js), od 25. 12. 2026.
export const CONFIG = {
  baseUrl: 'https://www.alza.sk',

  // Kódy sa menia (VYPREDAJ40SK, VYPREDAJ50SK…), preto sa neporovnáva celý kód, ale číslo v ňom.
  cislaKodov: [40, 45, 50],

  eventUrl: 'https://www.alza.sk/mega-vypredaj/e49.htm',
  nazovAkcie: 'Mega výpredaj',

  // Podkategórie sa hľadajú na event stránke; toto je záloha, ak sa nenájdu.
  categories: [{ nazov: 'Mega výpredaj', url: 'https://www.alza.sk/mega-vypredaj/e49.htm' }],
  // Odkazy bez názvu v adrese (/mega-vypredaj/<id>-e49.htm)
  nazvyPodlaId: { 18855843: 'SmartHome', 18876334: 'Potraviny', 18855766: 'Drogéria' },

  blokujZdroje: true,
  maxPages: Infinity,
  delayMinMs: 4000,
  delayMaxMs: 8000,
  retryBaseMs: 8000,
  maxRetries: 3,
  paralelneKategorie: 2,
};
