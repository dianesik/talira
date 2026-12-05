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
  ['zábava', 'Zábava'],
];

export const ZNAME_PODKATEGORIE = {
  'pleť': ['čistenie a odlíčenie', 'opaľovanie', 'pleťové krémy', 'pleťové masky', 'séra a oleje'],
  'líčenie': ['make-up a púdre', 'nechty', 'obočie', 'očné tiene', 'riasenky', 'rúže a lesky', 'tvárenky a bronzery'],
  'vlasy': ['kondicionéry', 'masky a kúry', 'séra a oleje', 'styling', 'šampóny'],
  'parfémy': ['dámske', 'pánske', 'unisex'],
  'telo': ['peelingy', 'telové mlieka a krémy'],
  'hygiena': ['dámska hygiena', 'deodoranty', 'mydlá a sprchovanie', 'zubná starostlivosť'],
  'zdravie': ['doplnky stravy'],
  'deti': ['hračky', 'prebaľovanie'],
  'móda': ['hodinky', 'okuliare', 'šperky', 'tašky a kufre'],
  'šport': ['fitness a posilňovanie', 'tenisky', 'kopačky', 'zimná obuv', 'členková obuv', 'šľapky', 'žabky', 'sandále', 'tričká s krátkym rukávom', 'tričká s dlhým rukávom', 'polo tričká', 'tielka', 'crop top', 'košele', 'mikiny', 'sveter', 'bundy', 'vetrovky', 'vesty', 'tepláky', 'nohavice', 'legíny', 'šortky', 'bermudy', 'cyklistické šortky', 'šaty', 'sukne', 'súpravy', 'body', 'dresy', 'podprsenky', 'spodné prádlo', 'spodné kompresné prádlo', 'horné kompresné prádlo', 'ponožky', 'štulpne', 'jednodielne plavky', 'dvojdielne plavky', 'vrchný diel plaviek', 'plavecké šortky', 'plavecké okuliare', 'plavecká čiapka', 'plavecké štuple do uší', 'batoh', 'taška', 'malá taška', 'tréningová taška', 'šiltovka', 'čiapka', 'kukla', 'šatka', 'rukavice', 'potítka', 'fľaše', 'lopty', 'chrániče', 'chrániče kolena', 'brankárske rukavice', 'podpery na kľuky', 'podložky', 'rukáv', 'ostatné vybavenie', 'dekorácia'],
  'domácnosť': ['dekorácie', 'kuchynské a domáce potreby', 'náradie a dielňa', 'papiernictvo'],
  'technika': ['foto a gadgety', 'káble a adaptéry', 'kancelária a ergonómia', 'myši a klávesnice', 'obaly a ochranné sklá', 'slúchadlá a audio', 'tv a video príslušenstvo'],
  'jedlo': ['detská výživa', 'káva a čaj', 'nápoje', 'orechy a sušené plody', 'sladkosti a snacky'],
  'zábava': ['stolné hry', 'videohry', 'figúrky'],
};
