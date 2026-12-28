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
  'pleť': ['čistenie a odlíčenie', 'opaľovanie', 'pleťové krémy', 'pleťové masky', 'séra a oleje', 'tonikum a esencia', 'starostlivosť o pery', 'pomôcky a prístroje', 'darčekové sety'],
  'líčenie': ['make-up a púdre', 'nechty', 'obočie', 'očné tiene', 'riasenky', 'rúže a lesky', 'tvárenky a bronzery', 'očné linky a ceruzky'],
  'vlasy': ['kondicionéry', 'masky a kúry', 'séra a oleje', 'styling', 'šampóny', 'farby na vlasy', 'darčekové sety'],
  'parfémy': ['dámske', 'pánske', 'unisex'],
  'telo': ['peelingy', 'telové mlieka a krémy', 'hmly a spreje', 'darčekové sety'],
  'hygiena': ['dámska hygiena', 'deodoranty', 'mydlá a sprchovanie', 'toaletný papier a obrúsky', 'zubná starostlivosť', 'holenie a zastrihávače'],
  'zdravie': ['doplnky stravy', 'lieky a zdravotnícke potreby', 'masáže a relaxácia'],
  'deti': ['hračky', 'prebaľovanie', 'spánok a polohovanie', 'kočíky a autosedačky', 'pestúnky a bezpečnosť', 'detská kozmetika'],
  'móda': ['hodinky', 'okuliare', 'peňaženky', 'šperky', 'tašky a kufre'],
  'šport': ['fitness a posilňovanie', 'tenisky', 'kopačky', 'zimná obuv', 'členková obuv', 'šľapky', 'žabky', 'sandále', 'tričká s krátkym rukávom', 'tričká s dlhým rukávom', 'polo tričká', 'tielka', 'crop top', 'košele', 'mikiny', 'sveter', 'bundy', 'vetrovky', 'vesty', 'tepláky', 'nohavice', 'legíny', 'šortky', 'bermudy', 'cyklistické šortky', 'šaty', 'sukne', 'súpravy', 'body', 'dresy', 'termoprádlo', 'podprsenky', 'spodné prádlo', 'spodné kompresné prádlo', 'horné kompresné prádlo', 'ponožky', 'štulpne', 'boxerky', 'kompresné prádlo-komplet', 'bikiny', 'jednodielne plavky', 'horný diel plaviek', 'spodný diel plaviek', 'plavecké šortky', 'plavecké okuliare', 'plavecká čiapka', 'plavecké štuple do uší', 'batoh', 'taška', 'malá taška', 'tréningová taška', 'šiltovka', 'čiapka', 'kukla', 'šatka', 'rukavice', 'potítka', 'fľaše', 'peňaženky', 'rakety', 'lopty', 'chrániče', 'chrániče kolena', 'brankárske rukavice', 'podpery na kľuky', 'podložky', 'rukáv', 'ostatné vybavenie', 'dekorácia', 'cyklistika', 'outdoor a kempovanie', 'zimné športy', 'vodné športy', 'stielka'],
  'domácnosť': ['dekorácie', 'kuchynské a domáce potreby', 'náradie a dielňa', 'papiernictvo', 'veľké spotrebiče', 'chladničky a mrazničky', 'práčky a sušičky', 'umývačky riadu', 'rúry a varné dosky', 'odsávače pár', 'klimatizácie', 'kávovary', 'mixéry a roboty', 'grily a toastery', 'mikrovlnné rúry', 'ostatné kuchynské spotrebiče', 'osobné váhy', 'žehlenie', 'ventilátory a ohrievače', 'čistenie vzduchu', 'ostatné domáce spotrebiče', 'vysávače', 'smart home a svietidlá', 'pracie prostriedky', 'čistiace prostriedky', 'umývanie riadu', 'upratovanie a odpad', 'vône a osviežovače', 'záhradná technika'],
  'technika': ['foto a gadgety', 'káble a adaptéry', 'kancelária a ergonómia', 'myši a klávesnice', 'obaly a ochranné sklá', 'slúchadlá a audio', 'tv a video príslušenstvo', 'televízie', 'mobily', 'notebooky', 'tablety', 'smart hodinky a fitness', 'monitory', 'projektory', 'počítače', 'počítačové komponenty', 'drony a kamery', 'elektromobilita', 'počítačové príslušenstvo', 'nabíjačky a powerbanky', 'batérie', 'tonery a atramenty'],
  'jedlo': ['detská výživa', 'káva a čaj', 'nápoje', 'orechy a sušené plody', 'sladkosti a snacky', 'kaše a raňajky', 'varenie a pečenie'],
  'zábava': ['stolné hry', 'videohry', 'figúrky', 'knihy a tvorenie'],
};
