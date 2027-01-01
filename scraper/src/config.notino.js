// Značky, ktorých celé stránky Notino scraper prejde (npm run notino:znacky a nočný beh).
// Meno je z adresy značky: https://www.notino.sk/olaplex/ → 'olaplex'. Každý produkt trvá asi 5 sekúnd.
export const ZNACKY = ['olaplex', 'clinique', 'shiseido', 'redken', 'wella-professionals', 'estee-lauder',
  'lancome', 'schwarzkopf-professional', 'loreal-professionnel', 'matrix', 'yves-saint-laurent', 'smashbox', 'mac'];

// Značky, ktorých produkty majú v adrese aj iné meno než stránka značky.
export const INE_ADRESY = { mac: ['mac-cosmetics'] };
