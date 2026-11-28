// Zoznam hlavných kategórií a známych podkategórií Talira pre scraper (AI zaraďovanie).
// MUSÍ byť zhodný s kategorie.js (HLAVNE a ZNAME_PODKATEGORIE) — hlída to test
// scraper/test/taxonomia.test.js. Keď pridáš podkategóriu v kategorie.js, pridaj ju aj sem.

export const HLAVNE = [
  ['pleť', 'Pleť'],
  ['líčenie', 'Líčenie'],
  ['vlasy', 'Vlasy'],
  ['parfémy', 'Parfémy'],
  ['telo', 'Telo'],
  ['hygiena', 'Hygiena'],
  ['zdravie', 'Zdravie'],
  ['deti', 'Deti'],
  ['móda', 'Móda'],
  ['šport', 'Šport'],
  ['domácnosť', 'Domácnosť'],
  ['technika', 'Technika'],
  ['jedlo', 'Jedlo'],
];

export const ZNAME_PODKATEGORIE = {
  'pleť': ['čistenie a odlíčenie', 'opaľovanie', 'pleťové krémy', 'pleťové masky', 'séra a oleje'],
  'líčenie': ['make-up a púdre', 'nechty', 'obočie', 'očné tiene', 'riasenky', 'rúže a lesky', 'tvárenky a bronzery'],
  'vlasy': ['kondicionéry', 'masky a kúry', 'séra a oleje', 'styling', 'šampóny'],
  'parfémy': ['dámske', 'pánske', 'unisex'],
  'telo': ['peelingy', 'telové mlieka a krémy'],
  'hygiena': [],
  'zdravie': ['doplnky stravy'],
  'deti': ['hračky', 'prebaľovanie'],
  'móda': [],
  'šport': ['fitness a posilňovanie'],
  'domácnosť': [],
  'technika': ['foto a gadgety', 'kancelária a ergonómia', 'myši a klávesnice', 'slúchadlá a audio'],
  'jedlo': [],
};
