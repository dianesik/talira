export const CONFIG = {
  baseUrl: 'https://www.alza.sk',
  // Jedine kupony, ktore nas zaujimaju (AlzaDni). Len ALZADNI50.
  coupons: ['ALZADNI50'],
  // Kategorie Alza, ktore prechadzame. Pridavaj dalsie URL (slug + id).
  categories: [
    {
      nazov: 'Príslušenstvo k čítačkám kníh',
      url: 'https://www.alza.sk/prislusenstvo-k-citackam-knih/18852443.htm'
    }
  ],
  // Max pocet stranok na kategoriu (pagination: index, ~1 / 2 / 3)
  maxPages: 1,
  // Pauza medzi poziadavkami (ml) - klucove kvoli bot-detekcii Alza.
  delayMs: 4000,
  retryBaseMs: 8000,
  maxRetries: 3
};