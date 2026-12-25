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

  // Ďalšie kódy s vlastnou stránkou: vedú sa ako akcia e-shopu, kým kód na stránke je.
  // Produkty sa z nich neukladajú (30 % je pod hranicou 40 %).
  kuponoveAkcie: [{
    kupon: '30ALZAPOWERGUARD', nazov: 'AlzaPower a AlzaGuard', zlavaText: '-30 % s kódom 30ALZAPOWERGUARD',
    odkazUrl: 'https://www.alza.sk/alzapower-alzaguard-zlava/18905801.htm',
    info: 'Kód platí na príslušenstvo značiek AlzaPower (napríklad powerbanky, nabíjačky, káble, batérie a predlžovačky) a AlzaGuard (napríklad ochranné sklá na mobil). '
      + 'Stačí kúpiť aj jeden kus, zľava 30 % sa ráta z ceny každého z nich. Tlačidlo nižšie otvorí zoznam týchto produktov na Alze. '
      + 'Kód funguje len tam, kde je pri produkte napísané „Kúpiť s kódom 30ALZAPOWERGUARD“. Niektoré produkty majú iný kód, vtedy použi ten, ktorý je pri nich uvedený.',
  }],

  blokujZdroje: true,
  maxPages: Infinity,
  delayMinMs: 4000,
  delayMaxMs: 8000,
  retryBaseMs: 8000,
  maxRetries: 3,
  paralelneKategorie: 2,
};
