// Značky, ktorých celé stránky Notino scraper prejde (npm run notino:znacky a nočný beh).
// Meno je z adresy značky: https://www.notino.sk/olaplex/ → 'olaplex'. Každý produkt trvá asi 5 sekúnd,
// preto sa za jeden beh prejde len časť a značky sa striedajú (notino-poradie.js).
const PARFUMY = [
  'armani', 'azzaro', 'burberry', 'bvlgari', 'calvin-klein', 'carolina-herrera', 'cartier', 'chloe', 'davidoff', 'dior',
  'dolce-gabbana', 'givenchy', 'gucci', 'guerlain', 'hermes', 'hugo-boss', 'jean-paul-gaultier', 'jimmy-choo', 'marc-jacobs',
  'mugler', 'narciso-rodriguez', 'nina-ricci', 'prada', 'rabanne', 'tom-ford', 'valentino', 'versace', 'viktor-rolf',
  'loewe', 'miu-miu',
  'acqua-di-parma', 'amouage', 'atelier-cologne', 'byredo', 'creed', 'diptyque', 'essential-parfums', 'kayali',
  'maison-margiela', 'parfums-de-marly', 'serge-lutens', 'sol-de-janeiro', 'tiffany-co', 'zarkoperfume',
];
const KOZMETIKA = [
  'olaplex', 'clinique', 'shiseido', 'redken', 'wella-professionals', 'estee-lauder', 'lancome', 'schwarzkopf-professional',
  'loreal-professionnel', 'matrix', 'yves-saint-laurent', 'smashbox', 'mac',
];
export const ZNACKY = [...PARFUMY, ...KOZMETIKA];

// Po dosiahnutí tohto počtu sa v behu ďalšia značka už nezačne (asi 2 až 4 hodiny).
export const MAX_PRODUKTOV = 1500;
