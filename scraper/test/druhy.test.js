// Druhy v podkategóriách (druhy.js v koreni webu) – pravidlá podľa slov v názve produktu.
// Príklady sú skutočné názvy zo zliav; keď pravidlo upravíš, test ukáže, čo sa pokazilo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { ZNAME_PODKATEGORIE } from '../src/taxonomia.js';

const okno = {};
vm.runInNewContext(readFileSync(new URL('../../web/druhy.js', import.meta.url), 'utf8'), { window: okno });
const { DRUHY, druh, druhyPre, pohlavie } = okno.TaliraDruhy;

test('každá podkategória s druhmi existuje v taxonómii', () => {
  const vsetky = new Set(Object.values(ZNAME_PODKATEGORIE).flat());
  for (const pod of Object.keys(DRUHY)) assert.ok(vsetky.has(pod), `neznáma podkategória v druhy.js: ${pod}`);
});

const PRIKLADY = {
  'lieky a zdravotnícke potreby': [
    ['3M Futuro Kolenná bandáž Ultra stabilizačná', 'Ortézy a bandáže'],
    ['McDavid - NRG kolenná ortéza Spring Hinge S', 'Ortézy a bandáže'],
    ['Masticlife - Helicobacter pylori test z krvi 1 ks', 'Zdravotnícke pomôcky'],
    ['Capsagamma - 53 mg/100 g krém 40 g', 'Lieky'],
  ],
  'doplnky stravy': [
    ['GymBeam - Horčík chelát (bisglycinát) kapsuly', 'Minerály'],
    ['GymBeam - Vitamín C 1 000 mg, 90 tabliet', 'Vitamíny'],
    ['Nutrend - ISO Whey Prozero slaný karamel 500 g', 'Proteíny a športová výživa'],
  ],
  'holenie a zastrihávače': [
    ['Holiaci strojček Braun Series 5 52-B7000cc modrý (bazár)', 'Strojčeky'],
    ['Zastrihávač fúzov Braun XT5200 BL (bazár)', 'Zastrihávače'],
    ['Braun - Silk·épil 9 Flex 3D', 'Epilátory'],
    ['Braun - Cassette 52S Box, 1 ks', 'Žiletky a hlavice'],
    ['Gillette - UEFA Champions League Special Edition ProGlide 200 ml', 'Peny a gély'],
  ],
  'zubná starostlivosť': [
    ['Oral-B - iO Series 5 Matt Black elektrická zubná kefka', 'Elektrické kefky'],
    ['Oral-B - iO originálne náhradné okrúhle kefkové hlavice 8 ks', 'Náhradné hlavice'],
    ['Elmex - zubná kefka Super Soft Tripack', 'Manuálne kefky'],
    ['parodontax zubná pasta Ultra Clean 75 ml', 'Zubné pasty'],
    ['Listerine - ústna voda 500 ml', 'Ústne vody'],
    ['Siguro - FlossJet I730W', 'Medzizubné a ústne sprchy'],
  ],
  'deodoranty': [
    ['Nivea - antiperspirant sprej Derma Control Clinical Ultra 150 ml', 'Antiperspiranty'],
    ['STR8 dezodorant 150 ml', 'Deodoranty'],
  ],
  'mydlá a sprchovanie': [
    ['Kit&Kin - Mydlo na ruky (500ml)', 'Mydlá na ruky'],
    ['STR8 sprchovací gél 400 ml', 'Sprchové gély'],
  ],
  'pleťové krémy': [
    ['Lumene - Nordic Eye Cream 15 ml', 'Očné krémy'],
    ['Lumene - Nordic C Glow Renew Night Cream 50 ml', 'Nočné krémy'],
    ['DR. HAUSCHKA Rose Day Cream Light 30 ml', 'Denné krémy'],
  ],
  'čistenie a odlíčenie': [
    ['Nivea micelárna voda 400 ml', 'Micelárne vody'],
    ['Innisfree - Apple Seed Cleansing Oil 150 ml', 'Odličovacie oleje'],
    ['Innisfree - Cleansing Foam 150 g', 'Peny a gély'],
  ],
  'make-up a púdre': [
    ['MAC Cosmetics - Pro Longwear Concealer NC42 9 ml', 'Korektory'],
    ['Nars - Light Reflecting Foundation 30 ml', 'Make-upy'],
  ],
  'šperky': [
    ['Daniel Wellington - prsteň oceľový 5-Link DW00400976, veľkosť 54', 'Prstene'],
    ['Luca - BARRA Kruhové náušnice IP zlatá oceľ', 'Náušnice'],
    ['Pandora - Moments 594462C01-16 6,98 g (Ag 925/1000)', 'Náramky'],
    ['Pandora - 793781C01, biely prívesok (Ag 925/1000, 1,8 g)', 'Prívesky'],
    ['Rosefield - náhrdelník JTNMG-J444', 'Náhrdelníky'],
  ],
  'hodinky': [
    ['Tissot - PRX Digital T137.263.11.030.00', 'Digitálne'],
    ['Fossil - Carlie ES5330', 'Analógové'],
  ],
  'okuliare': [
    ['SPY - RAFE 56 Black Clear', 'Slnečné'],
    ['Adidas - AOR027 CM1378 053.000 54 18 145, Red', 'Dioptrické'],
  ],
  'náradie a dielňa': [
    ['BOSCH Vrták do kladív SDS-max-4, 520 mm', 'Príslušenstvo'],
    ['NAC Vŕtačka AKU CDB-25-LI-20 V (bez AKU)', 'Aku náradie'],
    ['Yato Kľúč maticový plochý rázový 41 mm', 'Ručné náradie'],
  ],
  'kuchynské a domáce potreby': [
    ['Tefal - Precision K289S555 Súprava nožov 4 ks + blok', 'Nože'],
    ['Tefal - Experience G33404 panvica 24 cm', 'Riad a hrnce'],
    ['Q-Home vrecia na odpad 30 l 12 ks', 'Upratovanie'],
    ['Gastro - Box s vekom Connect 700 ml, žltý', 'Úložné'],
  ],
  'vysávače': [
    ['Roborock - Q10 VF black', 'Robotické'],
    ['Siguro - TURBOVac Star Pro Max BLDC VT-P700L', 'Tyčové'],
    ['Tesla - AeroStar T300 – bezvreckový podlahový vysávač', 'Podlahové'],
  ],
  'pracie prostriedky': [
    ['Ariel - gélové tablety Color 44 ks', 'Kapsuly'],
    ['Persil Color Gel prací prostriedok 22 praní 990 ml', 'Gély'],
    ['Ariel prášok Alpine Fresh 3,465kg / 63 praní', 'Prášky'],
    ['Lenor aviváž Gold Orchid 59 PD 1239 ml', 'Aviváže a vône'],
    ['PERSIL Expert Freshness By Silan Box 2,97 (54 praní)', 'Prášky'],
  ],
  'slúchadlá a audio': [
    ['Lamax - Buds1 ANC', 'Do uší'],
    ['JBL - Tour One M3', 'Cez hlavu'],
    ['Párty reproduktor JVC XS-EP424B čierny (bazár)', 'Reproduktory'],
    ['Sony HT-S2000, Dolby Atmos 3.1', 'Soundbary'],
  ],
  'obaly a ochranné sklá': [
    ['3mk - FlexibleGlass pre Realme C75x', 'Ochranné sklá a fólie'],
    ['AlzaGuard - Shockproof Case pre Google Pixel 9', 'Obaly a puzdrá'],
  ],
  'myši a klávesnice': [
    ['Myš Logitech G502 X biela (bazár)', 'Myši'],
    ['Klávesnica Logitech G515 TKL, CZ/SK layout čierna (bazár)', 'Klávesnice'],
    ['Klávesnica s myšou Trust GXT 838 Azor Gaming Combo, CZ/SK', 'Sety'],
  ],
  'kancelária a ergonómia': [
    ['AlzaErgo - Chair Delta 1 čierna', 'Stoličky'],
    ['Rapture - AURORA 300, 120x60cm, čierny', 'Stoly'],
    ['AlzaErgo - Arm S50S Heavy Duty strieborný', 'Držiaky a podstavce'],
  ],
  'nabíjačky a powerbanky': [
    ['Vention - 10000 mAh Mini Power Bank', 'Powerbanky'],
    ['AlzaPower - Car Charger X520 Fast Charge strieborná', 'Do auta'],
    ['Swissten - sieťový adaptér GaN 1× USB-C 35 W', 'Sieťové nabíjačky'],
  ],
  'cyklistika': [
    ['Olpran - Cabro Over 29" 19"', 'Bicykle'],
    ['Dunlop - pumpa na bicykel s manometrom', 'Pumpy a náradie'],
    ['Dunlop - Predný košík na bicykel 20 l', 'Nosiče a doplnky'],
    ['ABUS Moventor 2.0 MIPS velvet black S', 'Prilby'],
    ['Abus - 6412C/85 BK Tresor', 'Zámky'],
    ['Schwalbe - Racing Ralph 26 × 2,25 new Addix Perf. TLR skl.', 'Plášte a diely'],
  ],
  'fitness a posilňovanie': [
    ['Stormred - Kettlebell 2 kg', 'Činky a záťaže'],
    ['GymBeam - Yoga Mat Green', 'Podložky na cvičenie'],
    ['Stormred - Walking Pad 12 km/h s náklonom', 'Bežecké pásy a stroje'],
    ['GymBeam - Reflexná vesta Pulse S/M', 'Doplnky a príslušenstvo'],
  ],
  'videohry': [
    ['Arma - 3: Contact – PC Digital', 'PC'],
    ['The Outer Worlds 2 – PS5', 'PlayStation'],
    ['DayZ - Xbox One', 'Xbox'],
    ['Ninja - Gaiden: Ragebound – Nintendo Switch', 'Nintendo Switch'],
  ],
  'hračky': [
    ['Maľuj vodou A4 Princezné', 'Knihy a vzdelávacie hračky'],
    ['Lucy & Leo 262 Múdre kocky – Anglická abeceda', 'Knihy a vzdelávacie hračky'],
    ['Toybit - Magnetická stavebnica Minecraft TNT world 100 ks', 'Stavebnice'],
    ['Plush - Mimoni Stuart 30 cm', 'Bábiky a plyšáky'],
    ['Buddy - Toys BPC 5311 Nakladač Cat', 'Autíčka a vozidlá'],
    ['Buddy - toys BGP 4114 Lekársky vozík', 'Hry na povolania'],
    ['Vulli - Kúpeľová herná sada žirafa Sophie', 'Pre najmenších'],
  ],
};

for (const [pod, priklady] of Object.entries(PRIKLADY)) {
  test(`druhy: ${pod}`, () => {
    for (const [nazov, ocakavany] of priklady) assert.equal(druh(pod, nazov), ocakavany, nazov);
  });
}

test('masáže a relaxácia nemajú druhy; neznáma podkategória → bez druhu', () => {
  assert.equal(druhyPre('masáže a relaxácia').length, 0);
  assert.equal(druh('masáže a relaxácia', 'Beurer - EM 89'), '');
  assert.equal(druh('niečo iné', 'Holiaci strojček'), '');
});

test('starý názov podkategórie funguje cez alias', () => {
  assert.equal(druh('lieky a zdravotnícke', 'McDavid - NRG kolenná ortéza'), 'Ortézy a bandáže');
  assert.equal(druh('Holenie a depilácia', 'Braun - Silk·épil 9'), 'Epilátory');
});

test('pohlavie: z e-shopu má prednosť, inak odhad z názvu len v určených podkategóriách', () => {
  assert.equal(pohlavie('holenie a zastrihávače', 'Braun - Silk·épil 9 Flex 3D', ''), 'ženy');
  assert.equal(pohlavie('holenie a zastrihávače', 'Holiaci strojček Braun Series 5', ''), 'muži');
  assert.equal(pohlavie('deodoranty', 'Nivea - dámsky dezodorant v spreji', ''), 'ženy');
  assert.equal(pohlavie('deodoranty', 'Nivea Men antiperspirant', ''), 'muži');
  assert.equal(pohlavie('šperky', 'Fossil - unisex náramok oceľový', ''), 'unisex');
  assert.equal(pohlavie('hodinky', 'Fossil - Scarlette dámske hodinky', ''), 'ženy');
  assert.equal(pohlavie('deodoranty', 'Nivea - antiperspirant 200 ml', ''), '');
  assert.equal(pohlavie('tenisky', 'Adidas - Barricade 13 W', 'muži'), 'muži');
  assert.equal(pohlavie('šampóny', 'Men Expert šampón', ''), '');
});
