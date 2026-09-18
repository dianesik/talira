export const CONFIG = {
  baseUrl: 'https://www.alza.sk',
  // Jedine kupony, ktore nas zaujimaju (AlzaDni). Len ALZADNI50.
  coupons: ['ALZADNI50'],
  // Kategorie Alza, ktore prechadzame. Eventova stranka AlzaDni pre
  // znackove a luxusne parfemy.
  categories: [
    {
      nazov: 'Značkové a luxusné parfémy (Alza Dni)',
      url: 'https://www.alza.sk/beauty/znackove-a-luxusne-parfemy/alza-dni/18868937-e39.htm'
    }
  ],
  // Prechadzame vsetky stranky - bezne ~15. Toto je iba poistka proti
  // nekonecnemu cyklu (ak by Alza vracala duplicitne stranky).
  maxPages: 50,
  // Nahodna pauza medzi poziadavkami 30-40 s - obchadza bot-detekciu.
  delayMinMs: 30000,
  delayMaxMs: 40000,
  retryBaseMs: 8000,
  maxRetries: 3
};