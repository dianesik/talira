const KAT = window.TaliraKategorie;
const BEAUTY = ['pleť', 'líčenie', 'vlasy', 'parfémy', 'telo', 'hygiena'];
const NA_STRANU = 24;
const AKCIE_NAJPRV = window.matchMedia('(max-width: 960px)').matches ? 3 : 6;
const maHover = window.matchMedia('(hover: hover) and (pointer: fine)');

let zlavy = [], akcie = [], loga = {};
let stav = { preMna: false, kat: 'všetky', skup: 'všetky', pod: 'všetky', typ: 'všetky', znacka: '', zorad: 'dna', kupon: false, hladat: '', zobrazene: NA_STRANU, cenaMin: 0, cenaMax: 0, minZlava: 40, maxZlava: 100, eshopFilter: '', pohlavie: '', velkost: '', ucel: '', druh: '' };
let akcieStav = { eshop: 'všetky', hladat: '', vsetky: false };
let wishlist = new Set();   // id zliav (zlavy.id, BIGINT) uložených v tabuľke wishlist
let prihlasena = false;
let zadarmo = false;        // účet zadarmo: 10 zliav dňa, bez filtrov a hľadania (TaliraUcet.uroven = 1)

// ---------------------------------------------------------------
// POMOCNÉ
// ---------------------------------------------------------------
const datum = d => new Date(d).toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric' });
const maStavy = z => maVarianty(z) && z.varianty.some(v => v && v.stav);   // bazár: varianty = kusy v rôznom stave a cene
const jePanske = z => /^pánsk/i.test(String(z.podkategoria || '').trim()) ||
    /\b(homme|uomo|for men|pour lui|pánsk\w*|men)\b/i.test(z.produkt || '');

// Značka = krátky text pred " - ". Ak je tam dlhší text (napr. celý názov produktu),
// zoberie sa najdlhšia známa značka na jeho začiatku, inak prvé slovo (príp. "The X").
const PEVNE_ZNACKY = ['The North Face', 'New Balance', 'Under Armour', 'Calvin Klein', 'Tommy Hilfiger', 'Tommy Jeans', 'Ralph Lauren', 'Hugo Boss', 'Jack & Jones', 'Jack Wolfskin', 'Helly Hansen', 'Fred Perry', 'Lacoste Sport', 'Champion Authentic', 'Lee Cooper', 'Dr. Martens', 'Marc Jacobs', 'Michael Kors', 'Armani Exchange', 'Emporio Armani', 'Dolce & Gabbana', 'Yves Saint Laurent', 'Jean Paul Gaultier', 'Paco Rabanne', 'Carolina Herrera', 'Giorgio Armani', 'Elizabeth Arden', 'Estée Lauder', 'La Roche-Posay', 'Rituals', 'Aston Martin'];
let znameZnacky = PEVNE_ZNACKY.slice();
const jeKratkaZnacka = s => s.length <= 24 && s.split(/\s+/).length <= 3 && !/\d/.test(s);

function urciZnacku(lava) {
    if (jeKratkaZnacka(lava)) return lava;
    const nizsie = lava.toLowerCase() + ' ';
    const znama = znameZnacky.find(z => nizsie.startsWith(z.toLowerCase() + ' '));
    if (znama) return lava.slice(0, znama.length);
    const slova = lava.split(/\s+/);
    return /^(the|le|la|les|el)$/i.test(slova[0]) && slova.length > 1 ? slova.slice(0, 2).join(' ') : slova[0];
}

function rozdelNazov(produkt) {
    const t = String(produkt || '').trim();
    const i = t.indexOf(' - ');
    if (i > 0) {
        const lava = t.slice(0, i).trim();
        const znacka = urciZnacku(lava);
        let nazov = (znacka === lava ? t.slice(i + 3) : t).trim();
        if (nazov.toLowerCase().startsWith(znacka.toLowerCase() + ' ')) nazov = nazov.slice(znacka.length + 1);
        return { znacka, nazov };
    }
    return { znacka: '', nazov: t };
}



function toast(text) {
    const el = document.getElementById('toast');
    el.textContent = text; el.classList.add('zobrazeny');
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('zobrazeny'), Math.max(1900, text.length * 60));
}

async function kopirujKod(e, kod) {
    e.preventDefault(); e.stopPropagation();
    try { await navigator.clipboard.writeText(kod); } catch (err) {}
    e.currentTarget.classList.add('skopirovany');
    toast(`Kód ${kod} je skopírovaný`);
}

// Deterministické poradie na celý deň
function premiesajDna(pole) {
    let s = Number(dnes().replace(/-/g, ''));
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    const a = [...pole];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}

// ---------------------------------------------------------------
// CASHBACKY VÝROBCOV – peniaze späť za nákup kdekoľvek (nie kód e-shopu)
// Overené 5. 12. 2026 na stránkach výrobcov. Po dátume "do" sa samy skryjú.
// znacky: podľa čoho sa cashback priradí k produktom (názov produktu)
// ---------------------------------------------------------------
const CASHBACKY = [
    { id: -1, eshop: 'Philips', nazov_akcie: 'Peniaze späť za vybrané produkty Philips', hodnota: 'Až 160 €',
      zlava_text: 'Peniaze späť až 160 €', od: '2026-10-01', do: '2027-01-31', kategorie: ['telo', 'hygiena', 'deti'],
      odkaz_url: 'https://www.philips.sk/c-w/akcie/cashback-philips-2026',
      info: 'Platí na vybrané produkty Philips od 45 €: epilátory Lumea, holiace strojčeky a zastrihávače, zubné kefky Sonicare a vybrané Avent. Zoznam modelov je na stránke akcie.\nKaždý nákup (jeden doklad) sa registruje zvlášť, doklady sa nedajú spájať.',
      znacky: /\bphilips\b|sonicare|\blumea\b|\bavent\b/i, minCena: 45,
      kroky: ['Kúp vybraný produkt Philips v hodnote od 45 € (napríklad v Alze, Notine, dm alebo Dr.Max) do 31. 1. 2027.',
              'Do 14 dní od nákupu zaregistruj produkt v MyPhilips a vyplň cashbackový formulár. Priprav si doklad o kúpe.',
              'Peniaze ti prídu na účet do 60 dní od schválenia.'] },
    { id: -2, eshop: 'P&G', nazov_akcie: 'Peniaze späť za Ariel, Jar, Lenor, Ambi Pur a Swiffer', hodnota: 'Až 25 €',
      zlava_text: 'Peniaze späť až 25 €', od: '2026-10-15', do: '2026-12-18', kategorie: ['domácnosť'],
      odkaz_url: 'https://www.alza.sk/usetrite-pri-nakupe-drogerie-a-ziskajte-cashback',
      info: 'Výška cashbacku závisí od sumy nákupu. Akcia môže skončiť skôr, ak sa minie jej rozpočet.',
      znacky: /\b(ariel|lenor|ambi ?pur|swiffer|jar)\b/i, len: z => z._kat === 'domácnosť',
      kroky: ['Kúp produkty Ariel, Jar, Lenor, Lenor Unstoppables, Ambi Pur alebo Swiffer do 18. 12. 2026.',
              'Odfoť doklad – musí byť na ňom dátum, predajca, názvy a ceny produktov.',
              'Nahraj ho na stránke P&G Cashback. Peniaze prídu na bankový účet.'] },
    { id: -3, eshop: 'Oral-B a Braun', nazov_akcie: 'Peniaze späť za produkty Oral-B a Braun', hodnota: 'Až 180 €',
      zlava_text: 'Peniaze späť až 180 €', od: '2026-11-01', do: '2027-01-31', kategorie: ['hygiena', 'telo'],
      odkaz_url: 'https://pg-cashback.com/sk/oralb-braun',
      info: 'Výška cashbacku závisí od sumy nákupu, začína na 10 € pri nákupe za 70 až 100 €. Organizuje Procter & Gamble.',
      znacky: /oral-?b|\bbraun\b/i,
      kroky: ['Kúp produkty Oral-B alebo Braun do 31. 1. 2027.',
              'Odfoť doklad o kúpe.',
              'Zaregistruj nákup na stránke P&G Cashback. Peniaze prídu na bankový účet.'] },
    { id: -4, eshop: 'Samsung', nazov_akcie: 'Peniaze späť za televízor Samsung s recenziou', hodnota: 'Až 4 000 €',
      zlava_text: 'Peniaze späť až 4 000 €', od: '2026-11-01', do: '2026-12-31', kategorie: ['technika'],
      odkaz_url: 'https://www.samsung.com/sk/offer/tv-cashback/',
      info: 'Platí pri nákupe vybraného televízora Samsung na samsung.sk. Výška závisí od modelu (80 € až 4 000 €). Registrácia do 31. 1. 2027.',
      znacky: /\bsamsung\b/i, len: z => /televízor|televizor|\btv\b|qled|oled|crystal uhd/i.test(z.produkt || ''),
      kroky: ['Kúp vybraný televízor Samsung na samsung.sk do 31. 12. 2026.',
              'Napíš k nemu recenziu a odfoť ju. Meno pri recenzii sa musí zhodovať s menom pri registrácii.',
              'Zaregistruj nákup aj s fotkou recenzie do 31. 1. 2027. Peniaze prídu na bankový účet.'] },
];
// ---------------------------------------------------------------
// NAY BAZÁR – podkategórie NAY, v ktorých sú bazárové kusy (rozbalené, zánovné, s kozmetickou chybou,
// s miernym poškodením). Odkaz otvorí výpis rovno s filtrom stavu tovaru: /<podkategoria>/filter/v:-7:4:3:5:6
// (na hlavných kategóriách NAY filter nefunguje). Zoznam overený na nay.sk 10. 12. 2026, zobrazí sa v akcii NAY Bazár.
// ---------------------------------------------------------------
const NAY_BAZAR_FILTER = '/filter/v:-7:4:3:5:6';
const NAY_BAZAR = [["Veľké spotrebiče",[["Práčky","pracky"],["Sušičky","susicky"],["Umývačky riadu","umyvacky-riadu"],["Chladničky","chladnicky"],["Mrazničky","mraznicky"],["Vitríny a vínotéky","vitriny-a-vinoteky"],["Sporáky","sporaky"],["Digestory","digestory"],["Mikrovlnné rúry","mikrovlnne-rury"],["Varné dosky","varne-dosky"],["Vstavané rúry","vstavane-rury"],["Zostavy veľkých spotrebičov","zostavy-velkych-spotrebicov"],["Klimatizácie","klimatizacie"],["Bojlery","bojlery"],["Gastro vybavenie","gastro-vybavenie"],["Vstavané práčky","vstavane-pracky"],["Vstavané umývačky riadu","vstavane-umyvacky"],["Vstavané chladničky","vstavane-chladnicky"],["Vstavané mrazničky","vstavane-mraznicky"],["Vstavané vitríny a vínotéky","vstavane-vitriny-a-vinoteky"],["Vstavané digestory","vstavane-digestory"],["Vstavané mikrovlnné rúry","vstavane-mikrovlnne-rury"],["Vstavané a ohrevné zásuvky","vstavane-a-ohrevne-zasuvky"]]],["Malé spotrebiče",[["Varenie na cestách","varenie-na-cestach"],["Automatické kávovary","automaticke-kavovary"],["Pákové kávovary","pakove-kavovary"],["Prekvapkávače","kavovary-na-prekvapkavanu-kavu"],["Cestovné kávovary","cestovne-kavovary"],["Mlynčeky na kávu","mlynceky-na-kavu"],["Peniče mlieka","napenovace-mlieka"],["Tyčové vysávače","tycove-vysavace"],["Robotické vysávače a čističe","roboticke-vysavace-a-cistice"],["Podlahové vysávače vreckové","podlahove-vysavace-vreckove"],["Podlahové vysávače bezvreckové","podlahove-vysavace-bezvreckove"],["Ručné vysávače a čističe","rucne-vysavace"],["Viacúčelové vysávače","viacucelove-vysavace"],["Priemyselné vysávače","priemyselne-vysavace"],["Tepovače","tepovace"],["Vysávače na popol","vysavace-na-popol"],["Čističe okien","cistice-okien"],["Parné mopy, vysávače a čističe","parne-mopy-vysavace-a-cistice"],["Mopy","mopy"],["Podlahové umývačky","podlahove-umyvacky"],["AKU vysávače a čističe","aku-vysavace-a-cistice"],["Čističky vzduchu","cisticky-vzduchu"],["Zvlhčovače vzduchu","zvlhcovace-vzduchu"],["Odvlhčovače vzduchu","odvlhcovace-vzduchu"],["Aróma difuzéry","aroma-difuzery"],["Vône do bytu","vone-do-bytu"],["Mobilné klimatizácie","mobilne-klimatizacie"],["Ochladzovače vzduchu","ochladzovace-vzduchu"],["Ventilátory","ventilatory-a-vetraky"],["Inteligentná úprava vzduchu","inteligentna-uprava-vzduchu"],["Odšťavovače","odstavovace"],["Lisy na citrusy","lisy-na-citrusy"],["Sušičky ovocia a húb","susicky-ovocia-a-hub"],["Rýchlovarné kanvice","rychlovarne-kanvice"],["Sodastream, výrobníky sody","sodastream-vyrobniky-sody"],["Dávkovače a ohrievače vody","ponorne-a-prietokove-ohrievace-vody"],["Žehličky","zehlicky"],["Parné generátory","parne-generatory"],["Naparovače odevov","naparovace-odevov"],["Odžmolkovače","odzmolkovace"],["Šijacie stroje","sijacie-stroje"],["Žehliace dosky","zehliace-dosky"],["Sušiaky na bielizeň","susiaky-na-bielizen"],["Kuchynské váhy","kuchynske-vahy"],["Elektrické krájače","elektricke-krajace"],["Fritézy","fritovacie-hrnce"],["Parné hrnce","parne-hrnce"],["Elektrické a špeciálne hrnce","elektricke-a-specialne-hrnce"],["Variče","varice"],["Minirúry","minirury"],["Domáce pekárne","domace-pekarne"],["Ryžovary","elektricke-hrnce-na-ryzu"],["Kuchynské roboty","kuchynske-roboty"],["Mlynčeky na mäso","mlynceky-na-maso"],["Sekáčiky a strúhače potravín","elektricke-sekaciky-a-struhace-potravin"],["Vykurovanie a ohrievače","vykurovanie-ohrievace-priamotopy-krby"],["Grily","grily"],["Hriankovače","hriankovace"],["Sendvičovače","sendvicovace"],["Vaflovače","vaflovace"],["Palacinkovače","palacinkovace"]]],["TV, foto, audio video",[["Televízory","televizory"],["Projektory","projektory"],["Soundbary","soundbary"],["Slúchadlá","sluchadla"],["Rádiá","radia"],["Drony","drony"],["Set-top boxy","set-top-boxy"],["DVD prehrávače","dvd-prehravace"],["Prenosné DVD prehrávače","prenosne-dvd-prehravace"],["Bezdrôtové reproduktory","bezdrotove-reproduktory"],["Party reproduktory","party-reproduktory"],["PC reproduktory","pc-reproduktory"],["Subwoofery","subwoofery"],["Reprosústavy","reprosustavy"],["Reproduktory do auta","reproduktory-do-auta"],["Mikro a Mini systémy","mikro-a-mini-systemy"],["Gramofóny","gramofony"],["Retro audio","retro-audiotechnika"],["Budíky","budiky"],["Audio pre deti","audiotechnika-pre-deti"],["Hlasové prekladače","hlasove-prekladace"],["Diktafóny","diktafony"],["MP3/MP4 prehrávače","mp3-mp4-prehravace"],["Discmany","discmany"],["Mikrofóny","mikrofony"],["Bezzrkadlovky","bezzrkadlovky"],["Kompaktné fotoaparáty","kompakty"],["Instantné fotoaparáty","instantne-fotoaparaty"],["Detské fotoaparáty","detske-fotoaparaty"],["Outdoorové fotoaparáty","outdoorove-fotoaparaty"],["Vodotesné fotoaparáty","vodotesne-fotoaparaty"],["Vlogovanie a natáčanie","vlogovacie-kamery-a-fotoaparaty"],["Streamovacie zariadenia","streamovacie-zariadenia"],["Fotopasce","fotopasce"],["Fototlačiarne","fototlaciarne"],["Fotorámčeky","fotoramceky"],["Videokamery","videokamery"],["Autokamery","autokamery"],["Webkamery","webkamery"],["Outdoorové kamery","outdoorove-kamery"],["Kamery na streamovanie","kamery-na-streamovanie"],["IP kamery","ip-kamery"],["Ďalekohľady","dalekohlady"],["Vonkajšie IP kamery","vonkajsie-ip-kamery"],["Outdoorové hodinky","sporttestery-pre-outdoor"],["Odolné telefóny","odolne-mobilne-telefony"],["Powerbanky","powerbanky-externe-baterie"],["Outdoorové termosky","outdoorove-termosky"],["GPS navigácie","gps-navigacie"],["Autorádiá","autoradia"],["FM transmittery","fm-transmittery"],["Multimediálne displeje","multimedialne-displeje-do-auta-s-android-auto-a-apple-carplay"],["Obrazovky do auta","obrazovky-do-auta"]]],["Telefóny",[["Mobilné telefóny","mobilne-telefony"],["Nositeľná elektronika","nositelna-elektronika"],["Inteligentné prstene","inteligentne-prstene"],["Vysielačky","vysielacky"],["Domáce telefóny","telefony-pre-pevnu-linku"]]],["Notebooky a IT Technika",[["Monitory","monitory"],["Notebooky","notebooky"],["Stolné počítače","stolne-pocitace"],["Počítače All in One","all-in-one"],["Tablety","tablety"],["Čítačky kníh","citacky-elektronickych-knih"],["Grafické tablety","graficke-tablety"],["Grafické karty","graficke-karty"],["Základné dosky","zakladne-dosky"],["Procesory","procesory"],["Pamäte RAM","pamate-ram"],["SSD disky","interne-ssd-disky"],["Počítačové skrine","pocitacove-skrine"],["Zdroje","pocitacove-zdroje"],["Optické mechaniky","opticke-mechaniky"],["Chladiče a ventilátory","chladice-a-ventilatory-pre-pocitac-a-notebooky"],["MacBook","macbooky"],["Mac mini","apple-mac-mini"],["Tlačiarne","tlaciarne"],["Tlačiarne s faxom","tlaciarne-s-faxem"],["3D tlačiarne","3d-tlaciarne"],["Platobné terminály","platobne-terminaly"],["Pokladničné systémy","pokladnicne-systemy"],["IP kamery a kamerové systémy","ip-kamery-a-kamerove-systemy"],["Wi-Fi routery","wi-fi-routery"],["ADSL, VDSL modemy","adsl-vdsl-modemy"],["4G/LTE modemy","4g-lte-modemy"],["Wi-Fi extender","wi-fi-extender"],["Powerline","powerline"],["Switche","switche"],["Prístupový bod (AP)","pristupovy-bod-ap"],["Sieťové karty","sietove-karty"]]],["Herná zóna",[["Herné konzoly","herne-konzoly"],["PlayStation 5","playstation-5"],["Nintendo Switch","nintendo-switch"],["Handheld konzoly","herne-konzoly-do-ruky"],["LEGO® stavebnice","lego-stavebnice"],["Herné počítače","herne-pocitace"],["Herné notebooky","herne-notebooky"],["Herné monitory","herne-monitory"],["Hry pre konzoly a PC","hry-pre-konzoly-a-pc"],["Herný nábytok","herny-nabytok"],["Virtuálna realita","virtualna-realita"],["Ovladáče na Xbox Series","gamepady-pre-xbox-series"],["Príslušenstvo pre PC hráčov","prislusenstvo-pre-pc-hracov"],["Príslušenstvo pre konzoly","prislusenstvo-pre-konzoly"],["Herné sety","herne-sety-klavesnice-s-mysou"],["Herné slúchadlá","herne-sluchadla"],["Herné klávesnice","herne-klavesnice"],["Herné myši","herne-mysi"],["Herné mikrofóny","herne-mikrofony"],["Herné Wi-Fi routery","herne-wi-fi-routery"]]],["Inteligentné produkty",[["Inteligentné zabezpečenia","inteligentne-zabezpecenia"],["Inteligentné vykurovanie a chladenie","inteligentne-vykurovanie-a-chladenie"],["Inteligentné spotrebiče","inteligentne-spotrebice"],["Smart pre domáce zvieratá","smart-starostlivost-o-domace-zvierata"],["Inteligentná záhrada a dielňa","inteligentna-zahrada-a-dielna"]]],["Starostlivosť o telo a zdravie",[["Zastrihávače","zastrihavace"],["Dámske holenie","damske-holenie"],["Pánske holenie","panske-holenie"],["Starostlivosť o ruky a nohy","starostlivost-o-ruky-a-nohy"],["Starostlivosť o pleť","starostlivost-o-plet"],["Osobné váhy","osobne-vahy"],["Inteligentné zdravie","inteligentne-zdravie"],["Fény","feny-na-vlasy"],["Kulmofény","kulmofeny"],["Kulmy","kulmy-na-vlasy"],["Trojkulmy","trojkulmy"],["Žehličky na vlasy","zehlicky-na-vlasy"],["Žehliace kefy","zehliace-kefy"],["Elektrické natáčky","elektricke-natacky"],["Zastrihávače vlasov","zastrihavace-vlasov"],["Ústne sprchy","ustne-sprchy"],["Zubné centrá","zubne-centra"],["Teplomery","lekarske-teplomery"],["Tlakomery","lekarske-tlakomery"],["Inhalátory","inhalatory"],["Pulzné oxymetre","pulzne-oxymetre"],["Svetelná terapia","infralampy-simulatory-usvitu"],["Inteligentné zdravotné hodinky","inteligentne-zdravotne-hodinky"],["Nosné odsávačky","nosne-odsavacky"],["Monitory dychu","monitory-dychu"],["Vyhrievacie prikrývky a bandáže","elektricke-vyhrievacie-prikryvky-a-bandaze"],["Masážne prístroje","masazne-pristroje"],["Okuliare proti modrému svetlu","herne-okuliare-k-pc"],["Alkoholové testery","alkoholove-testery"],["Ďalšie zdravotné pomôcky","dalsie-zdravotne-pomocky"]]],["Elektromobilita",[["Elektrokolobežky","elektrokolobezky"],["Hoverboardy","hoverboardy"],["Elektrobicykle","elektrobicykle"],["Elektrické vozítka pre deti","vozitka-pre-deti"],["Prilby","prilby"],["Príslušenstvo pre elektromobilitu","prislusenstvo-pre-elektromobilitu"]]],["Dom, dielňa, záhrada, auto",[["Grilovanie a voľný čas","grilovanie-a-volny-cas-na-zahrade"],["Elektronika pre domácich miláčikov","elektronika-a-doplnky-pre-domacich-milacikov"],["AKU náradie","aku-naradie"],["Pneumatické náradie","pneumaticke-naradie"],["Ručné náradie","rucne-naradie"],["Meracia technika","meracia-technika"],["Aplikačné pištole a lisy","aplikacne-pistole-a-lisy"],["Sady ručného náradia","sady-rucneho-naradia"],["Vŕtačky","vrtacky"],["Kladivá","kladiva"],["Rázové uťahováky","razove-utahovaky"],["Brúsky","brusky"],["Píly do dielne","pily-do-dielne"],["Horné frézky","horne-frezky"],["Drevoobrábacie stroje","drevoobrabacie-stroje"],["Kompresorová technika","kompresory"],["Miešadlá stavebných zmesí","miesadla"],["Klincovačky a sponkovačky","klincovacky-a-sponkovacky"],["Rezačky a nožnice","rezacky-a-noznice"],["Vysávače do dielne","vysavace-a-odsavace-do-dielne"],["Úložné systémy","ulozne-systemy"],["AKU záhradná technika","aku-zahradna-technika"],["Elektrická záhradná technika","elektricka-zahradna-technika"],["Benzínová záhradná technika","benzinova-zahradna-technika"],["Ručné záhradné náradie","rucne-zahradne-naradie"],["Kosačky","kosacky"],["Strunové kosačky","strunove-kosacky"],["Vysokotlakové čističe","vysokotlakove-cistice-wapky"],["Píly do záhrady","pily-do-zahrady"],["Záhradné nožnice - plotostrihy","zahradne-noznice-plotostrihy"],["Drviče konárov","drvice-a-stiepkovace-konarov"],["Čerpadlá","cerpadla"],["Krovinorezy","krovinorezy"],["Vysávače listov","vysavace-listov"],["Vodárne","vodarne"],["Manipulačná technika","zahradna-manipulacna-technika"],["Zavlažovanie","zavlazovanie"],["Štiepačky dreva","stiepacky-dreva"],["Snehové frézy a lopaty","snehove-frezy-a-lopaty"],["Hygienické systémy","hygienicke-systemy"],["Čistenie a leštenie auta","cistenie-a-lestenie-auta"],["Čistenie bazénov a víriviek","cistenie-bazenov-a-viriviek"],["Vybavenie na upratovanie Kärcher","vybavenie-na-upratovanie-karcher"],["Batohy a batožina","tasky-brasne-batohy-puzdra"],["Cestovná hygiena","cestovna-hygiena"],["Nabíjanie na cestách","nabijanie-na-cestach"],["Prenosné reproduktory","prenosne-reproduktory"],["Cestovné žehličky","cestovne-zehlicky"]]],["Žiarovky a osvetlenie",[["Žiarovky","ziarovky"],["Vnútorné osvetlenie","vnutorne-osvetlenie"],["Vonkajšie osvetlenie","vonkajsie-osvetlenie"],["LED osvetlenie","led-osvetlenie"],["LED pásiky","led-pasiky"],["Svietidlá a čelovky","svietidla-a-celovky"],["Inteligentné osvetlenie","inteligentne-osvetlenie"],["Osvetlenie podľa miestnosti","osvetlenie-podla-miestnosti"],["Štúdiové svetlá","studiove-svetla"],["Dekoratívne osvetlenie","dekorativne-osvetlenie"],["Príslušenstvo pre osvetlenie","prislusenstvo-pre-osvetlenie"]]]];
const jeNayBazar = a => a.eshop === 'NAY' && /bazár/i.test(a.nazov_akcie || '');
function nayBazarKategorie() {
    return `<div class="detail-nadpis-maly">Vyber kategóriu</div>
        <div class="bazar-kategorie">${NAY_BAZAR.map(([hlavna, pod]) => `
            <details><summary><span>${esc(hlavna)}</span><span class="pocet">${pod.length}</span></summary>
                <div class="bazar-odkazy">${pod.map(([nazov, slug]) =>
                    `<a class="chip" href="https://www.nay.sk/${esc(slug)}${NAY_BAZAR_FILTER}" target="_blank" rel="noopener">${esc(nazov)}</a>`).join('')}</div>
            </details>`).join('')}</div>`;
}
const aktivneCashbacky = () => CASHBACKY.filter(c => c.od <= dnes() && c.do >= dnes())
    .map(c => ({ ...c, platna_do: c.do, kod: '', cashback: true }));
// Akcie e-shopu pri produkte (viac naraz: eshop_akcie_ids, staršie záznamy len eshop_akcia_id)
// Poradie „Odporúčané“ (poradie.js): dobré zľavy hore, e-shopy a kategórie sa striedajú
const nastaveniePoradia = () => ({
    den: dnes(),
    znamaZnacka: z => KAT.poradieZnacky(z.znacka, z._kat) !== Infinity,
    istaUspora: z => !maVarianty(z),
    odporucana: TaliraCeny.jeOdporucana
});
const odporucane = pole => TaliraPoradie.zorad(pole, nastaveniePoradia());
// Výber dňa: každý deň iné z najlepších (nie stále tie isté 4)
const vyberDna = pole => premiesajDna(odporucane(pole).slice(0, 60)).filter(z => !odp?.jeSkryta(z));

// ---------------------------------------------------------------
// ODPORÚČANIA PODĽA SPRÁVANIA (odporucania.js, docs/algoritmus.md) – len pre členov.
// Bez súhlasu sa web učí iba do zatvorenia stránky a do prehliadača nič neuloží.
// ---------------------------------------------------------------
let odp = null, ucetId = '', otvorenaZlava = null;
let poslednyFilter = '', spat = false, filterCas;
const fotky = new Map();   // filter → profil, s ktorým sa zoradil (tlačidlo „späť“ vráti rovnaké poradie)
function spustiOdporucania(kto) {
    ucetId = kto;
    odp = TaliraOdporucania.preUcet(kto);
}
// Poradie sa prepočíta len pri zmene filtra, nie pri „Zobraziť ďalšie“ ani po zavretí detailu
function obnovOdporucania() {
    const filter = JSON.stringify({ ...stav, zobrazene: 0 });
    if (!odp || filter === poslednyFilter) return;
    poslednyFilter = filter;
    fotky.set(filter, odp.obnov(spat ? fotky.get(filter) : null));
}
// Hľadanie alebo filter sa počíta, až keď pri ňom človek aspoň 3 sekundy ostane
function naucSaZFiltra(vysledky) {
    clearTimeout(filterCas);
    const s = { ...stav }, hodnota = h => h === 'všetky' ? '' : h;
    if (!odp || !s.hladat && !hodnota(s.kat) && !s.znacka && !s.eshopFilter) return;
    filterCas = setTimeout(() => s.hladat
        ? odp.zaznamenaj('hladanie', { text: s.hladat, vysledky })
        : odp.zaznamenaj('filter', { kat: hodnota(s.kat), pod: hodnota(s.pod), znacka: s.znacka, eshop: s.eshopFilter, pohlavie: s.pohlavie, vysledky }), 3000);
}
// Detail: skryť zľavu alebo to vrátiť. Karty zmiznú hneď, ostatné ostanú na svojom mieste.
function nezaujimaMa(id, skryt) {
    const z = najdiZlavu(id);
    if (!z || !odp) return;
    skryt ? odp.nezaujimaMa(z) : odp.vratSpat(z);
    document.querySelectorAll(`.karta [data-srdce="${Number(z.id)}"]`).forEach(b => { b.closest('.karta').style.display = skryt ? 'none' : ''; });
    document.getElementById('nezaujima').innerHTML = nezaujimaHtml(z);
    document.querySelector('#nezaujima button').focus();
}
const nezaujimaHtml = z => odp.jeSkryta(z)
    ? `Túto zľavu ti už v odporúčaných neukážeme. <button type="button" class="detail-odkaz" onclick="nezaujimaMa(${Number(z.id)}, false)">Vrátiť späť</button>`
    : `<button type="button" class="detail-odkaz" onclick="nezaujimaMa(${Number(z.id)}, true)">Toto ma nezaujíma</button>`;
// Otázka pred zapamätaním: raz, až keď sa web niečo naučil, a nikdy cez otvorené okno
function opytajSaNaPamatanie() {
    const el = document.getElementById('pamatanie');
    if (!odp || !el.hidden || document.body.classList.contains('zamknute')) return;
    if (!odp.zobraz().kategorie.length && !odp.zobraz().znacky.length) return;
    if (TaliraOdporucania.smiemSaPytat(ucetId)) el.hidden = false;
}
function odpovedzNaPamatanie(ano) {
    document.getElementById('pamatanie').hidden = true;
    if (!ano) { TaliraOdporucania.nepytat(); return; }
    odp.zapamataj();
    toast(TaliraOdporucania.suhlasil(ucetId) ? 'Hotovo. Vymažeš to v sekcii Môj účet.' : 'Prehliadač ukladanie nedovolil.');
}

// Anonymné počítanie krokov cez GoatCounter (bez cookies, bez účtu a bez toho, ktorý produkt to bol)
function zmeraj(krok) {
    try { window.goatcounter?.count?.({ path: krok, title: krok, event: true }); } catch (e) {}
}
document.addEventListener('click', e => {
    if (e.target.closest('#detail a[target="_blank"], #listky a[target="_blank"]')) zmeraj('klik-do-eshopu');
    if (otvorenaZlava && e.target.closest('#detail .detail-akcie a, #detail .detail-ine a')) odp?.zaznamenaj('preklik', otvorenaZlava);
});

function akciePre(z) {
    const ids = [...(Array.isArray(z.eshop_akcie_ids) ? z.eshop_akcie_ids : []), z.eshop_akcia_id].filter(Boolean).map(Number);
    return [...new Set(ids)].map(id => akcie.find(a => a.id === id && !a.kod && !a.cashback && a.id !== undefined)).filter(Boolean);
}
// Množstevná akcia (1+1 zadarmo, 2+1 zadarmo) – ukazuje sa aj pri produkte s kódom
const jeMnozstevna = a => /^\d\+\d\b/.test(a.nazov_akcie || '');
function cashbackPre(z) {
    const n = `${z.znacka || ''} ${z.produkt || ''}`;
    return akcie.find(a => a.cashback && a.znacky.test(n) && (!a.len || a.len(z)) && (!a.minCena || Number(z.nova_cena) >= a.minCena));
}

// ---------------------------------------------------------------
// NAČÍTANIE
// ---------------------------------------------------------------
// Odkazy do e-shopov nie sú v zozname zliav (najväčší stĺpec), načítajú sa až pri otvorení detailu
const odkazy = new Map();   // id zľavy → odkaz_url
async function nacitajOdkazy(ids) {
    const chybaju = ids.filter(id => !odkazy.has(id));
    if (!chybaju.length) return true;
    const { data, error } = await _supabase.from('zlavy').select('id, odkaz_url').in('id', chybaju);
    if (error) { console.error('odkazy', error.message); return false; }
    data.forEach(r => odkazy.set(r.id, r.odkaz_url || ''));
    return true;
}
// Atribúty odkazu: kým adresu nepoznáme, drží si ID zľavy v data-odkaz
const naOdkaz = id => odkazy.has(id) ? `href="${esc(odkazy.get(id) || '#')}"` : `href="#" data-odkaz="${Number(id)}"`;
async function doplnOdkazy() {
    const cakaju = () => [...document.querySelectorAll('#detail [data-odkaz]')];
    const ids = [...new Set(cakaju().map(a => Number(a.dataset.odkaz)))];
    if (!ids.length || !await nacitajOdkazy(ids)) return;
    cakaju().forEach(a => {
        const id = Number(a.dataset.odkaz);
        if (odkazy.has(id)) { a.href = odkazy.get(id) || '#'; a.removeAttribute('data-odkaz'); }
    });
}
// Klik skôr, než adresa prišla: kartu otvoríme hneď (inak by ju prehliadač zablokoval) a adresu doplníme
document.getElementById('detail').addEventListener('click', async e => {
    const a = e.target.closest('a[data-odkaz]');
    if (!a) return;
    e.preventDefault();
    const id = Number(a.dataset.odkaz), okno = window.open('', '_blank');
    if (okno) okno.opener = null;
    const url = await nacitajOdkazy([id]) && odkazy.get(id);
    if (!/^https?:/i.test(url || '')) { okno?.close(); toast('Teraz sa to nepodarilo. Skús to o chvíľu znova.'); return; }
    if (okno) okno.location.href = url; else window.location.href = url;
});

async function nacitaj() {
    const [lg, zl, ak, arch, nast, uroven, pocty] = await TaliraData;   // sťahuje index-data.js
    zadarmo = uroven < 2;
    const relacia = await TaliraUcet.relacia;
    if (!zadarmo && relacia) spustiOdporucania(relacia.user.id);   // pred prvým vykreslením, aby sa karty potom nepreskupili
    (lg.data || []).forEach(e => { if (e.nazov) loga[e.nazov.toLowerCase()] = e.logo_url; });
    znameZnacky = [...new Set(PEVNE_ZNACKY.concat(zl.map(z => { const t = String(z.produkt || ''); const i = t.indexOf(' - '); return i > 0 ? t.slice(0, i).trim() : ''; }).filter(s => s && jeKratkaZnacka(s))))]
        .sort((a, b) => b.length - a.length);
    zlavy = spojSkupiny(spojFarby(zl.map(z => ({ ...z, produkt: TaliraText.cistyNazov(z.produkt) })).map(z => { const _kat = KAT.hlavna(z.kategoria) || 'ostatné', _pod = KAT.podkat(z.podkategoria); return { ...z, _kat, _pod, _skup: KAT.skupina(_kat, _pod), _druh: DRUHY.druh(_pod, z.produkt), pohlavie: DRUHY.pohlavie(_pod, z.produkt, z.pohlavie), ...rozdelNazov(z.produkt) }; })));
    CENA_STROP = Math.max(50, Math.ceil(Math.max(0, ...zlavy.map(z => Number(z.nova_cena) || 0)) / 10) * 10);
    akcie = ak.map(a => ({ ...a, ...rozdelZlavu(a.zlava_text) })).concat(aktivneCashbacky());

    const nastavenia = Object.fromEntries((nast.data || []).map(r => [r.kluc, r.hodnota]));
    nastaveniaWebu = nastavenia;
    vyplnPas(nastavenia);
    vyplnPozdrav(pocty && pocty.data);
    if (zadarmo) ukazUcetZadarmo(pocty && pocty.data);
    vyplnAkcie();
    urlDoStav();              // obnova filtrov zo zdieľaného odkazu pred vykreslením
    vyplnKategorie();
    vykresliEshopChipy();
    vykresli();
    if (arch.count) document.getElementById('archiv-pocet').textContent = arch.count.toLocaleString('sk-SK');
}

// ---------------------------------------------------------------
// BANNER – každá položka niekam vedie
// ---------------------------------------------------------------
// Obsah pásu nastavuje admin (Nastavenia → Bežiaci pás → Index), vykresľuje pas.js
// Značky, pri ktorých je veľká zľava „wow“ – v páse idú dopredu
const WOW_ZNACKY = new Set(['apple', 'samsung', 'sony', 'dyson', 'bose', 'jbl', 'marshall', 'sennheiser', 'garmin', 'dji', 'gopro', 'lego', 'nintendo',
    'playstation', 'xbox', 'philips hue', 'delonghi', "de'longhi", 'kitchenaid', 'smeg', 'nespresso', 'braun', 'oral-b', 'rowenta', 'babyliss', 'ghd',
    'the north face', 'nike', 'jordan', 'adidas', 'new balance', 'salomon', 'hoka', 'asics', 'columbia', 'helly hansen', 'timberland', 'ugg', 'converse',
    'vans', 'puma', 'under armour', 'lacoste', 'tommy hilfiger', 'calvin klein', 'michael kors', 'guess', 'hugo boss', 'boss', 'ralph lauren', 'levi\'s',
    'daniel wellington', 'casio', 'tissot', 'fossil', 'swarovski', 'pandora',
    'dior', 'chanel', 'guerlain', 'yves saint laurent', 'giorgio armani', 'armani', 'prada', 'gucci', 'versace', 'dolce & gabbana', 'hermes', 'hermès',
    'tom ford', 'jo malone', 'lancome', 'lancôme', 'estee lauder', 'estée lauder', 'clinique', 'shiseido', 'clarins', 'sisley', 'kerastase', 'kérastase',
    'olaplex', 'la roche-posay', 'vichy', 'bioderma', 'cerave', 'the ordinary', 'charlotte tilbury', 'huda beauty', 'benefit', 'mac', 'mac cosmetics',
    'narciso rodriguez', 'viktor & rolf', 'paco rabanne', 'rabanne', 'carolina herrera', 'jean paul gaultier', 'givenchy', 'valentino', 'bvlgari',
    'burberry', 'chloe', 'chloé', 'montblanc', 'davidoff', 'kenzo', 'mugler', 'azzaro', 'diesel', 'moschino', 'marc jacobs', 'ariana grande']);

// Bežiaci pás: „−50 % Nike“ po značkách (nie názvy produktov). Poradie:
// 1. značky, ktoré si vybrala, a značky z jej kategórií, 2. značky produktov, ktoré admin označil hviezdičkou,
// 3. ostatné. V každej skupine idú dopredu „wow“ značky a drahšie produkty, potom väčšia zľava.
function znackyDoPasu() {
    const skupiny = new Map();
    for (const z of zlavy) {
        const zn = String(z.znacka || '').trim();
        if (!zn || !(z.zlavnene_percento > 0)) continue;
        const k = zn.toLowerCase();
        if (!skupiny.has(k)) skupiny.set(k, { znacka: zn, id: z.id, perc: [], ceny: [], moje: 0, hviezda: false });
        const s = skupiny.get(k);
        s.perc.push(Number(z.zlavnene_percento));
        s.ceny.push(Number(z.povodna_cena) || 0);
        if (z.banner_index) s.hviezda = true;
        // 2 = značku si vybrala výslovne, 1 = zľava z jej kategórií
        if (maPreferencie() && jeMoje(z)) s.moje = Math.max(s.moje, mojeZnacky.includes(lenSlova(zn)) ? 2 : 1);
    }
    const skore = s => (WOW_ZNACKY.has(s.znacka.toLowerCase()) ? 1000 : 0)
        + Math.min(300, s.ceny.reduce((a, b) => a + b, 0) / s.ceny.length) + Math.max(...s.perc) / 2;
    return [...skupiny.values()]
        .sort((a, b) => (b.moje - a.moje) || (b.hviezda - a.hviezda) || (skore(b) - skore(a)))
        .map(s => {
            const max = Math.max(...s.perc), min = Math.min(...s.perc);
            // účet zadarmo nemá filter podľa značky, klik mu otvorí priamo zľavu
            return { id: zadarmo ? s.id : 'zn:' + s.znacka, text: `${max !== min ? 'až ' : ''}−${max} % ${s.znacka}` };
        });
}

function vyplnPas(nastavenia) {
    const kupony = akcie.filter(a => a.kod).map(a => ({ id: a.id, text: `${a.eshop}: kód ${a.kod}${a.hodnota ? ' ' + a.hodnota : ''}` }));
    const k = TaliraPas.konfig(nastavenia, 'index');
    // Zľavy v páse idú vždy automaticky, aj keď ich admin v nastavení pásu nemá
    if (k.zapnuty !== false && !k.polozky.some(p => p && p.typ === 'zlavy' && p.zap !== false)) k.polozky.push({ typ: 'zlavy', zap: true, pocet: 8 });
    const pas = document.getElementById('pas');
    TaliraPas.vykresli(pas, TaliraPas.polozky(k, { kupony, zlavy: znackyDoPasu() }));
    TaliraPas.pripojDotyk(pas);
}
document.getElementById('pas-stopa').addEventListener('click', e => {
    const b = e.target.closest('[data-pas-typ]');
    if (!b) return;
    if (b.dataset.pasTyp === 'zlavy' && String(b.dataset.id).startsWith('zn:')) {
        vyberKategoriu('všetky', { znacka: b.dataset.id.slice(3) });
        const ciel = document.getElementById('vybrane') || document.getElementById('mriezka');
        const hlava = document.querySelector('.hlavicka');
        window.scrollTo({ top: ciel.getBoundingClientRect().top + scrollY - (hlava ? hlava.offsetHeight : 0) - 16, behavior: tichyPohyb ? 'auto' : 'smooth' });
    } else if (b.dataset.pasTyp === 'zlavy') otvorDetail(Number(b.dataset.id));
    if (b.dataset.pasTyp === 'kupony') otvorAkciu(Number(b.dataset.id));
});

// ---------------------------------------------------------------
// POZDRAV
// ---------------------------------------------------------------
function vyplnPozdrav(pocty) {
    pocitadlo('c-zlavy', pocty ? pocty.zliav : zlavy.length);
    pocitadlo('c-eshopy', pocty ? pocty.eshopov : new Set(zlavy.map(x => String(x.eshop || '').toLowerCase()).filter(Boolean)).size);
    pocitadlo('c-max', pocty ? Number(pocty.najviac) || 0 : Math.max(0, ...zlavy.map(z => Number(z.zlavnene_percento) || 0)), n => `−${n} %`);
}

// ---------------------------------------------------------------
// ÚČET ZADARMO – filtre, hľadanie, „Pre mňa“ a nákupný zoznam sú pre členov.
// Skrýva ich trieda ucet-zadarmo v index.css; naozaj ich zamyká databáza.
// ---------------------------------------------------------------
const PRE_CLENOV = [
    ['Všetky zľavy', 'Všetko, čo dnes v e-shopoch nájdeme, nielen desať vybraných zliav.'],
    ['Hľadanie a filtre', 'Nájdeš konkrétny produkt, značku, veľkosť alebo cenu.'],
    ['Pre mňa', 'Zľavy len z kategórií a značiek, ktoré ťa bavia.'],
    ['Nákupný zoznam', 'Vlastnými slovami napíšeš, čo potrebuješ, a my to nájdeme v zľavách.'],
    ['E-maily o zlacnení', 'Napíšeme ti, keď zlacnie niečo z tvojho wishlistu.'],
    ['Wishlist bez limitu', `S účtom zadarmo sa doň zmestí ${TaliraUcet.WISHLIST_ZADARMO} vecí.`],
];
const IKONA_ZAMOK = '<svg class="znak" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
function ukazUcetZadarmo(pocty) {
    document.body.classList.add('ucet-zadarmo');
    document.getElementById('zadarmo-popis').hidden = false;
    const dalsich = pocty ? pocty.zliav - zlavy.length : 0;
    const el = document.getElementById('clenstvo');
    el.innerHTML = `<h3>${dalsich > 0 ? `Ďalších <span class="kurziva">${dalsich.toLocaleString('sk-SK')} zliav</span> je pre členov` : 'Ďalšie zľavy sú <span class="kurziva">pre členov</span>'}</h3>
        <p>Ťukni na to, čo ťa zaujíma.</p>
        <div class="clenstvo-zamky">${PRE_CLENOV.map(([n], i) => `<button type="button" class="chip" onclick="otvorClenstvo(${i})">${IKONA_ZAMOK} ${n}</button>`).join('')}</div>`;
    el.hidden = false;
    document.querySelector('#ai-sekcia .ai-popis').textContent = 'Napíšeš, čo hľadáš, a nájdeme ti to v zľavách. Je to pre členov.';
}
function otvorClenstvo(i = 0) {
    const [nazov, text] = PRE_CLENOV[i];
    otvorOkno(`
        <div class="detail-telo">
            <h2>${nazov} <span class="kurziva">pre členov</span></h2>
            <p>${text}</p>
            <div class="detail-nadpis-maly">Členovia majú aj</div>
            <ul class="clenstvo-zoznam">${PRE_CLENOV.filter((_, j) => j !== i).map(([n]) => `<li>${n}</li>`).join('')}</ul>
            <div class="detail-info"><span>Tvoj účet ostáva zadarmo. Sám sa na platený nezmení.</span></div>
        </div>`, true);
}


// ---------------------------------------------------------------
// AKCIE E-SHOPOV – filter podľa e-shopu, hľadanie, návod
// ---------------------------------------------------------------
function vyplnAkcie() {
    if (!akcie.length) { document.getElementById('akcie-sekcia').style.display = 'none'; return; }
    const pocty = {};
    akcie.forEach(a => pocty[a.eshop] = (pocty[a.eshop] || 0) + 1);
    const eshopy = Object.keys(pocty).sort((a, b) => pocty[b] - pocty[a] || a.localeCompare(b, 'sk'));
    document.getElementById('akcie-filtre').innerHTML =
        `<button class="chip ${akcieStav.eshop === 'všetky' ? 'aktivny' : ''}" data-akcie-eshop="všetky">Všetky <span class="pocet">${akcie.length}</span></button>` +
        eshopy.map(e => `<button class="chip ${akcieStav.eshop === e ? 'aktivny' : ''}" data-akcie-eshop="${esc(e)}">${logo(e).replace('eshop-logo', '')}${esc(e)} <span class="pocet">${pocty[e]}</span></button>`).join('');
    vykresliAkcie();
}

function vykresliAkcie() {
    const h = akcieStav.hladat;
    const vyber = akcie.filter(a =>
        (akcieStav.eshop === 'všetky' || a.eshop === akcieStav.eshop) &&
        (!h || `${a.eshop} ${a.nazov_akcie} ${a.zlava_text} ${a.kod}`.toLowerCase().includes(h)));
    const zobraz = akcieStav.vsetky || h || akcieStav.eshop !== 'všetky' ? vyber : vyber.slice(0, AKCIE_NAJPRV);
    document.getElementById('akcie-pocet').textContent = `${akcie.length} aktívnych`;
    document.getElementById('listky').innerHTML = zobraz.length ? zobraz.map(listok).join('')
        : `<div class="akcie-prazdne">Takú akciu teraz nemáme. Skús iný e-shop alebo slovo.</div>`;
    const viac = document.getElementById('akcie-viac');
    const skryte = vyber.length - zobraz.length;
    viac.hidden = !(skryte > 0 || (akcieStav.vsetky && vyber.length > AKCIE_NAJPRV && !h && akcieStav.eshop === 'všetky'));
    document.getElementById('akcie-viac-btn').textContent = skryte > 0 ? `Zobraziť všetky akcie (${vyber.length})` : 'Zobraziť menej';
}
function prepniVsetkyAkcie() { akcieStav.vsetky = !akcieStav.vsetky; vykresliAkcie(); }

function listok(a) {
    const platnost = a.platna_do ? `Platí do ${datum(a.platna_do)}` : 'Platí do odvolania';
    return `
    <article class="listok${a.cashback ? ' listok--cashback' : ''}">
        <button class="listok-telo" onclick="otvorAkciu(${Number(a.id)})" aria-label="Ako získať zľavu: ${esc(a.nazov_akcie)}">
            <span class="listok-eshop">${logo(a.eshop)}<span>${esc(a.eshop)}</span>${a.cashback ? '<span class="listok-cashback">Cashback</span>' : ''}</span>
            <span class="listok-nazov">${esc(a.nazov_akcie)}</span>
            <span class="listok-spodok"><span>${platnost}</span><span class="ako-na-to">Ako na to →</span></span>
        </button>
        <div class="listok-ustrizok">
            ${a.hodnota ? `<div class="listok-zlava ${a.hodnota.length > 7 ? 'dlhe' : ''}">${esc(a.hodnota)}</div>` : ''}
            ${a.kod ? `<span class="kod" role="button" tabindex="0" data-kod="${esc(a.kod)}" onclick="kopirujKod(event, this.dataset.kod)" title="Skopírovať kód">${esc(a.kod)}</span>` : ''}
            <a class="do-eshopu" href="${esc(a.odkaz_url || '#')}" target="_blank" rel="noopener">${a.cashback ? 'Podmienky' : 'Do e-shopu'} ${IKONA_SIPKA}</a>
        </div>
    </article>`;
}

// Návod k akcii – kroky podľa toho, či je to kód, a poznámky z adminu (stĺpec info)
// ============ AKO INAK UŠETRIŤ – návody v okne ============
const TIPY = {
    tastetown: {
        stitok: 'Jedlo a káva', nazov: 'TasteTown',
        uvod: 'TasteTown je aplikácia, v ktorej kaviarne, reštaurácie a bary dávajú zľavy (v aplikácii sa volajú „deals“). Napríklad druhá káva zadarmo, jedlo za polovicu alebo drink k obedu. Na Slovensku zatiaľ funguje len v Bratislave, ďalej v Česku (Praha, Brno, Ostrava) a v Poľsku (Varšava, Krakov). Oplatí sa, ak bývaš v Bratislave alebo keď cestuješ.',
        kod: '5WN9ET', kodText: 'Zadaj ho pri registrácii a prvý mesiac máš zadarmo.',
        kroky: ['Stiahni si aplikáciu TasteTown z App Store alebo Google Play.',
                'Zaregistruj sa. Keď sa aplikácia opýta na kód, zadaj <b>5WN9ET</b>. Prvý mesiac máš zadarmo.',
                'Na mapke si nájdi podnik, kam chceš ísť, a pozri si jeho zľavu. Pri každej je napísané, v aké dni a hodiny platí.',
                'Príď do podniku v čase, keď zľava platí. Pri objednávaní povedz, že máš TasteTown, a ukáž zľavu v aplikácii. Obsluha ti vysvetlí, čo si v rámci nej môžeš objednať.',
                'Po využití zľavu v aplikácii potvrď (odškrtni), aby sa zaznamenala.'],
        dobre: ['Po bezplatnom mesiaci sa platí predplatné, približne 6 € mesačne (ročné vychádza lacnejšie). Presnú cenu uvidíš v aplikácii.',
                'Ak nechceš pokračovať, zruš predplatné ešte pred koncom bezplatného mesiaca.',
                'Zliav na jeden deň býva v podniku obmedzený počet, preto sa oplatí ísť skôr.'],
        odkazy: [['App Store', 'https://apps.apple.com/sk/app/tastetown/id6504561628'], ['Google Play', 'https://play.google.com/store/search?q=TasteTown&c=apps']],
    },
    munch: {
        stitok: 'Jedlo', nazov: 'Munch',
        uvod: 'Munch má dve veci. <b>Balíčky</b>: jedlo, ktoré pekárne, reštaurácie a obchody nestihli predať, kúpiš zvyčajne za polovicu, napríklad pečivo v hodnote 6 € za 3 €. Na balíčky netreba predplatné, platíš len za balíček. A <b>Munch predplatné</b> s ďalšími zľavami podobne ako TasteTown, napríklad 1+1, ktoré sa dajú využiť počas celého dňa. Funguje najmä v Bratislave a okolí.',
        nadpisKrokov: 'Ako kúpiť balíček',
        kroky: ['Stiahni si aplikáciu Munch z App Store alebo Google Play a zaregistruj sa.',
                'Na mape alebo v zozname si nájdi podnik vo svojom okolí. Pri každom balíčku vidíš cenu, čo približne dostaneš a v akom čase si ho vyzdvihneš, napríklad od 17:00 do 18:00.',
                'Balíček si <b>kúp vopred v aplikácii</b>. Bez toho ti ho v podniku nevydajú.',
                'Príď v uvedenom čase, ukáž objednávku v aplikácii a balíček si zober.'],
        dobre: ['Balíčky sa vyzdvihujú väčšinou večer, keď podnik zatvára. Nie sú teda na obed cez deň, skôr na večeru alebo raňajky na druhý deň.',
                'Čo presne v balíčku bude, je často prekvapenie. Závisí od toho, čo podniku ostalo.',
                'Balíčkov býva málo. Obľúbené podniky si ulož a aplikácia ti dá vedieť, keď niečo pribudne.',
                'Zľavy z predplatného (napríklad 1+1) sú niečo iné ako balíčky: platia počas dňa, ale treba mať zaplatené predplatné. Podmienky a cenu uvidíš v aplikácii.',
                'Zober si vlastnú tašku alebo krabičku.'],
        odkazy: [['Stránka Munch', 'https://munch.eco']],
    },
    vinted: {
        stitok: 'Oblečenie', nazov: 'Vinted',
        uvod: 'Vinted je bazár na oblečenie, topánky, doplnky aj kozmetiku. Kupovať aj predávať sa dá z mobilu, a ten, kto predáva, neplatí žiadne poplatky.',
        nadpisKrokov: 'Ako predať vec, ktorú nenosíš',
        kroky: ['Stiahni si aplikáciu Vinted (alebo otvor vinted.sk) a vytvor si účet.',
                'Vec odfoť pri dennom svetle na jednoduchom pozadí, z viacerých strán. Odfoť aj visačku a prípadné chybičky, ušetrí ti to otázky.',
                'Klikni na Predať, pridaj fotky a vyplň názov, značku, veľkosť, stav a cenu. Pomôže pozrieť, za koľko sa predávajú podobné veci.',
                'Keď niekto vec kúpi, Vinted ti pošle štítok alebo kód na odoslanie. Balík zabaľ a odnes na výdajné miesto prepravcu, ktorého si vybral kupujúci.',
                'Keď kupujúci balík prevezme a potvrdí, že je v poriadku, peniaze prídu do tvojej peňaženky vo Vinted. Odtiaľ si ich pošleš na bankový účet.'],
        dobre: ['<b>Poštovné platí kupujúci, nie ty.</b> Pripočíta sa mu pri kúpe spolu s malým poplatkom za ochranu kupujúceho.',
                'Keď kupuješ, plať vždy cez tlačidlo Kúpiť priamo vo Vinted. Pri platbe mimo aplikácie (napríklad prevodom) nie si chránená.',
                'Ak ti príde niečo iné, než bolo v inzeráte, nahlás to do 2 dní. Kým to nepotvrdíš, peniaze predávajúci nedostane.',
                'Keď predávaš, balík si pred odoslaním odfoť.'],
        odkazy: [['Vinted.sk', 'https://www.vinted.sk']],
    },
    magenta: {
        stitok: 'Pre zákazníkov Telekomu', nazov: 'Magenta Moments',
        uvod: 'Magenta Moments je vernostný program Telekomu. Ak máš od Telekomu paušál, internet alebo televíziu, je pre teba zadarmo. Stačí si občas otvoriť aplikáciu Telekom.',
        nadpisVyhod: 'Čo tam rozdávajú',
        vyhody: ['Zľavové kupóny v hodnote 5 € alebo 10 € do obchodov partnerov.',
                 'Veci zadarmo, ktoré si vyzdvihneš na predajni Telekomu. Naposledy to boli napríklad vykrajovačky na pečenie alebo čiapky.',
                 'Zľavy u partnerov, súťaže o elektroniku a v aplikácii aj darčekové karty.'],
        kroky: ['Stiahni si aplikáciu Telekom a prihlás sa svojím Telekom účtom.',
                'Otvor sekciu Magenta Moments a pozri si aktuálne ponuky. Pri každej je napísané, čo dostaneš a dokedy platí.',
                'Ponuku, ktorá sa ti páči, aktivuj. Kupón potom použiješ u partnera, darček si vyzdvihneš na predajni Telekomu (ukážeš ho v aplikácii).',
                'Do súťaží sa zapojíš cez ikonku srdiečka.'],
        dobre: ['Ponuky sa menia často a darčekov býva obmedzený počet. Oplatí sa pozrieť do aplikácie aspoň raz za týždeň.',
                'Najviac darčekov býva pred Vianocami.'],
        odkazy: [['Stránka Telekomu', 'https://www.telekom.sk']],
    },
    cashback: {
        stitok: 'Pri každom nákupe', nazov: 'Cashbackové portály',
        uvod: 'Cashbackový portál ti vráti časť peňazí z nákupu v e-shope, zvyčajne 1 až 10 %. Funguje to tak, že do e-shopu prejdeš cez odkaz portálu. Peniaze sa ti zbierajú na účte portálu a keď ich máš dosť, pošleš si ich do banky.',
        kroky: ['Zaregistruj sa na Refundo alebo Tipli. Je to zadarmo.',
                'Pred nákupom si e-shop nájdi na portáli a klikni na odkaz do e-shopu. Pohodlnejšie je nainštalovať si ich doplnok do prehliadača, ktorý ti to pripomenie sám.',
                'Nakúp ako zvyčajne. Môžeš použiť aj zľavu alebo kód z Taliry.',
                'Cashback sa ti o pár dní ukáže ako čakajúci. Potvrdí sa, keď uplynie lehota na vrátenie tovaru, čo môže trvať aj niekoľko týždňov.',
                'Keď nazbieraš minimálnu sumu, pošleš si peniaze na účet.'],
        dobre: ['Ak tovar vrátiš, cashback za neho prepadne.',
                'Niektoré zľavové kódy z iných stránok môžu cashback zrušiť. Podmienky sú pri každom e-shope na portáli.'],
        odkazy: [['Refundo', 'https://www.refundo.sk'], ['Tipli', 'https://www.tipli.sk']],
    },
};
function otvorTip(id) {
    const t = TIPY[id];
    if (!t) return;
    const zoznam = p => `<ul class="tip-body">${p.map(x => `<li>${x}</li>`).join('')}</ul>`;
    otvorOkno(`
        <div class="detail-telo">
            <div class="detail-cesta">${esc(t.stitok)}</div>
            <h2>${esc(t.nazov)}</h2>
            <p class="tip-uvod">${t.uvod}</p>
            ${t.kod ? `<div class="detail-kupon"><span>Kód od Taliry</span><span class="kod" role="button" tabindex="0" data-kod="${esc(t.kod)}" onclick="kopirujKod(event, this.dataset.kod)">${esc(t.kod)}</span><span>${esc(t.kodText)}</span></div>` : ''}
            ${t.vyhody ? `<div class="detail-nadpis-maly">${esc(t.nadpisVyhod)}</div>${zoznam(t.vyhody)}` : ''}
            <div class="detail-nadpis-maly">${esc(t.nadpisKrokov || 'Ako na to')}</div>
            <ol class="kroky">${t.kroky.map(k => `<li><span>${k}</span></li>`).join('')}</ol>
            <div class="detail-nadpis-maly">Dobré vedieť</div>
            ${zoznam(t.dobre)}
            <div class="tip-tlacidla">${t.odkazy.map(([n, u]) => `<a class="btn-tmave" href="${esc(u)}" target="_blank" rel="noopener">${esc(n)} ${IKONA_SIPKA}</a>`).join('')}</div>
        </div>`, true);
}

function otvorAkciu(id) {
    const a = akcie.find(x => x.id === id);
    if (!a) return;
    const kroky = a.cashback ? a.kroky : jeNayBazar(a)
        ? ['Nižšie vyber kategóriu. Odkaz otvorí NAY rovno s bazárovými kusmi.',
           'Pri kuse pozri stav a popis vady. Ktorý stav sa ti hodí, je v časti Dobré vedieť.',
           'Cenu nového kusu NAY ukazuje priamo na karte („Nové …“), takže hneď vidíš, koľko ušetríš.']
        : /druh(ý|y)\s+(kus|produkt)/i.test(a.zlava_text || '')
        ? [`Otvor e-shop ${esc(a.eshop)} cez tlačidlo nižšie a vlož do košíka aspoň dva produkty.`,
           'Zľava na druhý, lacnejší kus sa odpočíta v košíku automaticky.',
           'Pred zaplatením si skontroluj cenu v košíku.']
        : jeMnozstevna(a)
        ? [`Otvor produkty označené ${esc(a.nazov_akcie)} a vlož do košíka ${a.nazov_akcie.split(/\D+/).slice(0, 2).reduce((x, y) => x + Number(y), 0)} rôzne z nich.`,
           'Najlacnejší z nich sa odpočíta v košíku automaticky.',
           'Pred zaplatením si skontroluj cenu v košíku.']
        : a.kod
        ? [`Skopíruj kód <span class="kod" role="button" tabindex="0" data-kod="${esc(a.kod)}" onclick="kopirujKod(event, this.dataset.kod)">${esc(a.kod)}</span>`,
           `Otvor e-shop ${esc(a.eshop)} cez tlačidlo nižšie a vlož produkty do košíka.`,
           'V košíku vlož kód do poľa pre zľavový kód alebo kupón. Zľava sa odpočíta pred zaplatením.']
        : [`Otvor e-shop ${esc(a.eshop)} cez tlačidlo nižšie. Dostaneš sa rovno na stránku s akciou.`,
           'Zľava sa odpočíta sama, žiadny kód nepotrebuješ.',
           'Pred zaplatením si skontroluj cenu v košíku.'];
    const kategorie = (a.kategorie || []).map(k => KAT.nazov(k)).filter(Boolean).join(', ');
    otvorOkno(`
        <div class="detail-telo">
            <div class="detail-cesta">${logo(a.eshop)}${esc(a.eshop)}${kategorie ? ' · ' + esc(kategorie) : ''}</div>
            <h2>${esc(a.nazov_akcie)}</h2>
            <div class="detail-kupon"><b>${esc(a.zlava_text || a.hodnota)}</b></div>
            <div class="detail-nadpis-maly">Ako získať zľavu</div>
            <ol class="kroky">${kroky.map(k => `<li><span>${k}</span></li>`).join('')}</ol>
            ${a.info ? `<div class="detail-nadpis-maly">Dobré vedieť</div><div class="detail-info"><p>${esc(a.info)}</p></div>` : ''}
            <div class="detail-info">
                <span>${a.platna_do ? `Platí do <b>${new Date(a.platna_do).toLocaleDateString('sk-SK')}</b>` : '<b>Platí do odvolania</b>'}${a.platna_od ? ` · od ${new Date(a.platna_od).toLocaleDateString('sk-SK')}` : ''}</span>
                ${a.rytmus_obmeny ? `<span>${esc(a.rytmus_obmeny)}</span>` : ''}
            </div>
            ${akciaProdukty(a)}
            ${jeNayBazar(a) ? nayBazarKategorie() : ''}
            <a class="btn-tmave" href="${esc(a.odkaz_url || '#')}" target="_blank" rel="noopener">${a.cashback ? 'Podmienky a registrácia' : `Prejsť do e-shopu ${esc(a.eshop)}`} ${IKONA_SIPKA}</a>
        </div>`, true);
}
// Produkty v Talire, na ktoré sa akcia alebo cashback vzťahuje
function akciaProdukty(a) {
    const p = zlavy.filter(z => a.cashback ? cashbackPre(z) === a : akciePre(z).includes(a));
    if (!p.length) return '';
    return `<div class="detail-nadpis-maly">V zľavách na Talire (${p.length})</div>
        <ul class="cashback-produkty">${p.slice(0, a.cashback ? 6 : 30).map(z => `<li><button type="button" onclick="otvorDetail(${Number(z.id)})"><span>${esc(z.znacka ? z.znacka + ' ' : '')}${esc(z.nazov)}</span><b>${cena(z.nova_cena)}</b></button></li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------
// E-SHOP CHIPY – dynamicky po načítaní dát
// ---------------------------------------------------------------
// Ten istý produkt vo viacerých e-shopoch (rovnaké skupina_id) = jedna karta s najnižšou cenou,
// ostatné ponuky sú v z._ine (zobrazia sa v detaile a počítajú sa vo filtri e-shopov).
function spojSkupiny(zoznam) {
    const skup = new Map(), von = [];
    for (const z of zoznam) {
        if (!z.skupina_id) { von.push(z); continue; }
        if (!skup.has(z.skupina_id)) { skup.set(z.skupina_id, []); von.push(skup.get(z.skupina_id)); }
        skup.get(z.skupina_id).push(z);
    }
    return von.map(x => {
        if (!Array.isArray(x)) return x;
        const s = x.slice().sort((a, b) => (Number(a.nova_cena) || 1e9) - (Number(b.nova_cena) || 1e9) || (Number(b.zlavnene_percento) || 0) - (Number(a.zlavnene_percento) || 0));
        const ine = s.slice(1).filter(o => o.eshop !== s[0].eshop);
        return ine.length ? { ...s[0], _ine: ine } : s[0];
    });
}
// Farby toho istého modelu (A3 Sport, Sport Vision: každá farba má vlastný odkaz, cenu a veľkosti)
// = jedna karta s najnižšou cenou; farby sú v z._farby (v detaile výber podľa fotky), veľkosti sa zjednotia pre filter.
const ESHOPY_FARBY = new Set(['A3 Sport', 'Sport Vision']);
function spojFarby(zoznam) {
    const skup = new Map(), von = [];
    for (const z of zoznam) {
        if (!ESHOPY_FARBY.has(z.eshop)) { von.push(z); continue; }
        const k = [z.eshop, String(z.produkt || '').toLowerCase().trim(), String(z.podkategoria || '').toLowerCase(), z.pohlavie || ''].join('|');
        if (!skup.has(k)) { skup.set(k, []); von.push(skup.get(k)); }
        skup.get(k).push(z);
    }
    return von.map(x => {
        if (!Array.isArray(x)) return x;
        if (x.length === 1) return x[0];
        const s = x.slice().sort((a, b) => (Number(a.nova_cena) || 1e9) - (Number(b.nova_cena) || 1e9));
        const velkosti = new Map();
        s.forEach(o => (Array.isArray(o.varianty) ? o.varianty : []).forEach(v => { if (v && v.velikost && !velkosti.has(v.velikost)) velkosti.set(v.velikost, v); }));
        return { ...s[0], varianty: velkosti.size ? [...velkosti.values()] : s[0].varianty,
            _farby: s.map(o => ({ id: o.id, farba: o.farba || null, obrazok_url: o.obrazok_url, nova_cena: o.nova_cena, povodna_cena: o.povodna_cena, zlavnene_percento: o.zlavnene_percento })) };
    });
}
const pocetFarieb = n => n + (n < 5 ? ' farby' : ' farieb');
const eshopyZlavy = z => [z.eshop].concat((z._ine || []).map(o => o.eshop)).filter(Boolean);
const najdiZlavu = id => zlavy.find(x => x.id === id) || zlavy.find(x => (x._ine || []).some(o => o.id === id) || (x._farby || []).some(o => o.id === id));

function vykresliEshopChipy() {
    const pocty = {};
    zlavy.forEach(z => new Set(eshopyZlavy(z)).forEach(e => { pocty[e] = (pocty[e] || 0) + 1; }));
    const eshopy = Object.keys(pocty).sort();
    if (eshopy.length <= 1) {
        document.getElementById('filter-eshopy').style.display = 'none';
        return;
    }
    const el = document.getElementById('filter-eshopy');
    el.style.display = '';
    el.innerHTML = '<span class="filter-stitok">E-shop</span>' +
        `<button class="chip ${!stav.eshopFilter ? 'aktivny' : ''}" data-eshop="">Všetky <span class="pocet">${zlavy.length}</span></button>` +
        eshopy.map(e => `<button class="chip ${stav.eshopFilter === e ? 'aktivny' : ''}" data-eshop="${esc(e)}">${logo(e)}${esc(e)} <span class="pocet">${pocty[e]}</span></button>`).join('');
}

// ---------------------------------------------------------------
// KATEGÓRIE – lišta so všetkými hlavnými a panel s podkategóriami
// ---------------------------------------------------------------
function vyplnKategorie() {
    const pocty = {};
    zlavy.forEach(z => pocty[z._kat] = (pocty[z._kat] || 0) + 1);
    const polozka = (k, nazov, pocet) => `<button class="kat-polozka ${stav.kat === k ? 'aktivna' : ''} ${pocet ? '' : 'prazdna'}" data-kat="${esc(k)}" ${k !== 'všetky' ? 'aria-haspopup="true" aria-expanded="false"' : ''}>${esc(nazov)}${pocet ? ` <span class="pocet">${pocet}</span>` : ''}</button>`;
    document.getElementById('kat-lista').innerHTML =
        polozka('všetky', 'Všetko', zlavy.length) + KAT.HLAVNE.filter(([k]) => pocty[k] || stav.kat === k).map(([k, n]) => polozka(k, n, pocty[k] || 0)).join('');
    const akt = document.querySelector('.kat-polozka.aktivna');
    if (akt && stav.kat !== 'všetky') { const l = document.getElementById('kat-lista'); if (akt.offsetLeft < l.scrollLeft || akt.offsetLeft + akt.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = akt.offsetLeft - 40; }
    katFadeOkraje();
}

// Fade okraje lišty kategórií podľa pozície posunu
function katFadeOkraje() {
    const lista = document.getElementById('kat-lista');
    if (!lista) return;
    const max = lista.scrollWidth - lista.clientWidth;
    document.getElementById('kat-nav').classList.toggle('fade-l', lista.scrollLeft > 4);
    document.getElementById('kat-nav').classList.toggle('fade-r', max > 4 && lista.scrollLeft < max - 4);
}

// Podkategórie zoskupené (Šport: Obuv, Oblečenie, Plávanie…), z každej skupiny prvých 6 + „ďalšie".
// Prázdne podkategórie sa nezobrazia (počty sa rátajú z aktuálnych zliav).
const KP_NAJPRV = 6;
const dalsie = n => `+ ${n} ${n === 1 ? 'ďalšia' : n < 5 ? 'ďalšie' : 'ďalších'}`;
const jeUzke = window.matchMedia('(max-width: 960px)');
// kreslená ikona: znak šípky ukazujú niektoré telefóny ako emoji
const IKONA_SIPKA = '<svg class="znak" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';
const IKONA_LUPA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

function skupinyKategorie(kat, vKat) {
    const podPocty = new Map();
    vKat.forEach(z => { if (z._pod) podPocty.set(z._pod, (podPocty.get(z._pod) || 0) + 1); });
    const podlaPoctu = (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sk');
    let skupiny = [];
    if (KAT.SKUPINY[kat]) {
        const mapa = new Map();
        for (const [p, n] of podPocty) {
            const s = KAT.skupina(kat, p);
            if (!mapa.has(s)) mapa.set(s, []);
            mapa.get(s).push([p, n]);
        }
        skupiny = KAT.SKUPINY[kat].map(x => x[0]).concat('Ostatné')
            .filter(s => mapa.has(s)).map(s => ({ nazov: s, pod: mapa.get(s).sort(podlaPoctu) }));
    } else if (podPocty.size) {
        skupiny = [{ nazov: '', pod: [...podPocty].sort(podlaPoctu) }];
    }
    return { skupiny, pocetPod: podPocty.size };
}

function obsahPanela(kat) {
    const vKat = zlavy.filter(z => z._kat === kat);
    const spocitaj = f => { const m = new Map(); vKat.forEach(z => { const v = f(z); if (v) m.set(v, (m.get(v) || 0) + 1); }); return [...m]; };
    const typy = kat === 'parfémy' ? spocitaj(z => z.typ_parfumu).sort((a, b) => b[1] - a[1]) : [];
    const znacky = spocitaj(z => z.znacka).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const akcieKat = akcie.filter(a => (a.kategorie || []).includes(kat)).slice(0, 3);
    const podlaZlavy = [...vKat].sort((a, b) => (b.zlavnene_percento || 0) - (a.zlavnene_percento || 0));
    const top = podlaZlavy.find(z => !jePanske(z)) || podlaZlavy[0];
    const { skupiny, pocetPod } = skupinyKategorie(kat, vKat);
    if (typy.length) skupiny.push({ nazov: 'Typ vône', typ: true, pod: typy });

    const hlava = `<div class="kp-hlava"><div><strong>${esc(KAT.nazov(kat))}</strong><span>${vKat.length} ${vKat.length === 1 ? 'zľava' : vKat.length < 5 ? 'zľavy' : 'zliav'}</span></div>
        <button type="button" class="kp-zavri" data-panel-zavriet aria-label="Zavrieť">✕</button></div>`;
    if (!vKat.length) {
        return hlava + `<div class="obal kat-panel-vnutro"><div class="kat-stlpec"><p style="margin:0;color:var(--farba-textu-jemny)">V tejto kategórii práve nie je žiadna zľava od 40 %. Keď sa objaví, nájdeš ju tu.</p></div></div>`;
    }
    const skupinaHtml = s => {
        const spolu = s.pod.reduce((a, x) => a + x[1], 0);
        const attr = s.typ ? 'data-panel-typ' : 'data-panel-pod';
        const polozky = s.pod.map(([p, n], i) =>
            `<li class="${i >= KP_NAJPRV ? 'kp-skryte' : ''}" data-hladaj="${esc(String(p).toLowerCase())}"><button type="button" class="kat-odkaz" ${attr}="${esc(p)}"><span>${esc(velke(p))}</span><span class="pocet">${n}</span></button></li>`).join('');
        const celaSkupina = s.nazov && !s.typ
            ? `<li class="kp-len-mobil"><button type="button" class="kat-odkaz silny" data-panel-skup="${esc(s.nazov)}"><span>Všetko: ${esc(s.nazov)}</span><span class="pocet">${spolu}</span></button></li>` : '';
        const viac = s.pod.length > KP_NAJPRV ? `<button type="button" class="kp-viac" data-kp-viac>${dalsie(s.pod.length - KP_NAJPRV)}</button>` : '';
        const nazov = s.nazov
            ? `<button type="button" class="kp-skupina-nazov" ${s.typ ? 'data-kp-typ-hlava' : `data-panel-skup="${esc(s.nazov)}"`} aria-expanded="false"><span>${esc(s.nazov)}</span><span class="pocet">${spolu}</span></button>` : '';
        return `<section class="kp-skupina${s.nazov ? '' : ' plocha'}">${nazov}<ul>${celaSkupina}${polozky}</ul>${viac}</section>`;
    };
    const odkaz = (data, text, pocet) =>
        `<li><button type="button" class="kat-odkaz" ${data}><span>${text}</span>${pocet !== undefined ? `<span class="pocet">${pocet}</span>` : ''}</button></li>`;
    const neprehliadni = [
        ...akcieKat.map(a => `<li><button type="button" class="kat-odkaz" data-panel-akcia="${Number(a.id)}"><span><b>${esc(a.eshop)}</b> · ${esc(a.nazov_akcie)}</span><small>${esc(a.kod ? 'kód ' + a.kod : a.hodnota || '')}</small></button></li>`),
        top ? `<li><button type="button" class="kat-odkaz" data-panel-produkt="${Number(top.id)}"><span><b>Najväčšia zľava: −${esc(top.zlavnene_percento)} %</b></span><small>${esc(top.znacka ? top.znacka + ' · ' : '')}${esc(top.nazov)}</small></button></li>` : ''
    ].join('');

    return hlava + `<div class="obal kat-panel-vnutro"><div class="kp-telo">
        <div class="kp-hlavny">
            <div class="kp-nastroje">
                <button type="button" class="kp-vsetko" data-panel-kat="${esc(kat)}">Všetko v kategórii <span>${vKat.length}</span></button>
                ${pocetPod > 12 ? `<label class="kp-hladat">${IKONA_LUPA}<input type="search" data-kp-hladat placeholder="Hľadať v ${pocetPod} podkategóriách" aria-label="Hľadať podkategóriu" autocomplete="off"></label>` : ''}
            </div>
            <div class="kp-skupiny">${skupiny.map(skupinaHtml).join('')}</div>
            <p class="kp-nic" hidden>Takú podkategóriu tu nemáme. Skús iné slovo.</p>
        </div>
        <div class="kat-stlpec neprehliadni"><h4>Neprehliadni</h4><ul>${neprehliadni || '<li><small>Dnes nič navyše.</small></li>'}</ul></div>
        <div class="kat-stlpec kp-bok">
            ${znacky.length ? `<div><h4>Obľúbené značky</h4><div class="kp-znacky">${znacky.map(([zn, n]) => `<button type="button" class="chip" data-panel-znacka="${esc(zn)}">${esc(zn)} <span class="pocet">${n}</span></button>`).join('')}</div></div>` : ''}
            <div><h4>Rýchly výber</h4><ul>${odkaz('data-panel-zorad="zlava"', 'Najväčšie zľavy')}${odkaz('data-panel-zorad="nove"', 'Novinky')}${odkaz('data-panel-cena="20"', 'Do 20 €')}${odkaz('data-panel-cena="50"', 'Do 50 €')}</ul></div>
        </div>
    </div></div>`;
}

let panelKat = null, panelCas, blokujKlikDo = 0;
function otvorPanel(kat) {
    clearTimeout(panelCas);
    if (kat === 'všetky') return zavriPanel();
    const panel = document.getElementById('kat-panel');
    if (panelKat !== kat || !panel.classList.contains('otvoreny')) panel.innerHTML = obsahPanela(kat);
    panelKat = kat;
    panel.classList.remove('hlada');
    panel.classList.toggle('skupinovy', !!KAT.SKUPINY[kat]);
    panel.classList.add('otvoreny');
    panel.scrollTop = 0;
    document.body.classList.add('panel-otvoreny');
    if (jeUzke.matches) document.body.classList.add('zamknute');
    document.querySelectorAll('.kat-polozka').forEach(b => {
        b.classList.toggle('otvorena', b.dataset.kat === kat);
        b.setAttribute('aria-expanded', b.dataset.kat === kat);
    });
}
function zavriPanel() {
    if (!panelKat) return;
    panelKat = null;
    document.getElementById('kat-panel').classList.remove('otvoreny');
    document.body.classList.remove('panel-otvoreny');
    if (!document.getElementById('detail-obal').classList.contains('otvorene') && !document.getElementById('filter-riadky').classList.contains('otvorene'))
        document.body.classList.remove('zamknute');
    document.querySelectorAll('.kat-polozka.otvorena').forEach(b => { b.classList.remove('otvorena'); b.setAttribute('aria-expanded', 'false'); });
    blokujKlikDo = Date.now() + 450;   // „duchové" ťuknutie po zatvorení neotvorí produkt pod panelom
}

function vyberKategoriu(kat, doplnok = {}) {
    Object.assign(stav, { kat, pod: 'všetky', skup: 'všetky', typ: 'všetky', znacka: '', velkost: '', druh: '', zobrazene: NA_STRANU }, doplnok);
    vyplnKategorie();
    vykresli(true);
}

// Myš: panel sa otvorí pri prejdení. Dotyk: ťuknutie vyberie kategóriu a otvorí spodný panel.
const katNav = document.getElementById('kat-nav');
document.getElementById('kat-lista').addEventListener('scroll', katFadeOkraje, { passive: true });
TaliraPosuv.pripoj(document.getElementById('kat-lista'), katNav);
TaliraPosuv.pripoj(document.getElementById('pod-lista'), document.getElementById('produkty-sekcia'));
window.addEventListener('resize', katFadeOkraje);
let jeMys = maHover.matches;
document.addEventListener('pointerdown', e => { jeMys = e.pointerType === 'mouse'; }, true);
katNav.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse' || jeUzke.matches) return;
    jeMys = true;
    clearTimeout(panelCas);
    const b = e.target.closest('.kat-polozka');
    if (b) panelCas = setTimeout(() => otvorPanel(b.dataset.kat), 120);
});
katNav.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse' && !jeUzke.matches && !document.activeElement?.matches('[data-kp-hladat]')) panelCas = setTimeout(zavriPanel, 220);
});

katNav.addEventListener('click', e => {
    const b = e.target.closest('.kat-polozka');
    if (b) {
        const kat = b.dataset.kat;
        if (!jeMys && panelKat === kat) { zavriPanel(); return; }
        vyberKategoriu(kat);
        if (jeMys && !jeUzke.matches) zavriPanel(); else otvorPanel(kat);
        return;
    }
    const panel = document.getElementById('kat-panel');
    // „+ N ďalších" – rozbalí skupinu na mieste
    const viac = e.target.closest('[data-kp-viac]');
    if (viac) {
        const sk = viac.closest('.kp-skupina');
        sk.classList.toggle('rozbalena');
        viac.textContent = sk.classList.contains('rozbalena') ? 'Menej' : dalsie(sk.querySelectorAll('.kp-skryte').length);
        return;
    }
    // Na mobile je názov skupiny akordeón (vo vnútri je „Všetko: skupina")
    const hlavaSk = e.target.closest('.kp-skupina-nazov');
    if (hlavaSk && (jeUzke.matches || hlavaSk.hasAttribute('data-kp-typ-hlava'))) {
        if (!jeUzke.matches) return;
        const sk = hlavaSk.closest('.kp-skupina');
        const otvor = !sk.classList.contains('otvorena');
        sk.classList.toggle('otvorena', otvor);
        hlavaSk.setAttribute('aria-expanded', otvor);
        return;
    }
    const t = e.target.closest('[data-panel-kat],[data-panel-pod],[data-panel-skup],[data-panel-typ],[data-panel-znacka],[data-panel-akcia],[data-panel-produkt],[data-panel-zorad],[data-panel-cena],[data-panel-zavriet]');
    if (!t || !panel.contains(t)) return;
    const kat = panelKat, d = t.dataset;
    zavriPanel();
    if (d.panelAkcia) return otvorAkciu(Number(d.panelAkcia));
    if (d.panelProdukt) return otvorDetail(Number(d.panelProdukt));
    if (d.panelZavriet !== undefined) return;
    const doplnok = {};
    if (d.panelPod) { doplnok.pod = d.panelPod; doplnok.skup = KAT.skupina(kat, d.panelPod) || 'všetky'; }
    if (d.panelSkup) doplnok.skup = d.panelSkup;
    if (d.panelTyp) doplnok.typ = d.panelTyp;
    if (d.panelZnacka) doplnok.znacka = d.panelZnacka;
    if (d.panelZorad) { doplnok.zorad = d.panelZorad; nastavZoradenieChip(d.panelZorad); }
    if (d.panelCena) { stav.cenaMin = 0; stav.cenaMax = Number(d.panelCena); synchronizujSlidery(); }
    vyberKategoriu(kat, doplnok);
});
// Hľadanie v podkategóriách
katNav.addEventListener('input', e => {
    if (!e.target.matches('[data-kp-hladat]')) return;
    const q = e.target.value.trim().toLowerCase();
    const panel = document.getElementById('kat-panel');
    panel.classList.toggle('hlada', !!q);
    let nieco = false;
    panel.querySelectorAll('.kp-skupina').forEach(sk => {
        let v = 0;
        sk.querySelectorAll('li[data-hladaj]').forEach(li => { const ok = !q || li.dataset.hladaj.includes(q); li.hidden = !ok; if (ok) v++; });
        sk.hidden = q && !v;
        if (v) nieco = true;
    });
    panel.querySelector('.kp-nic').hidden = nieco || !q;
});
// Ťuknutie mimo panela ho zavrie a udalosť sa pohltí – neotvorí sa produkt pod ním
document.getElementById('kat-clona').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); zavriPanel(); });
document.addEventListener('click', e => {
    if (Date.now() < blokujKlikDo && e.target.closest('.karta, .listok, .chip, a')) { e.preventDefault(); e.stopPropagation(); return; }
    if (panelKat && !e.composedPath().includes(katNav)) {
        zavriPanel();
        if (!maHover.matches || jeUzke.matches) { e.preventDefault(); e.stopPropagation(); }
    }
}, true);
jeUzke.addEventListener('change', zavriPanel);

// Rýchle podkategórie pod nadpisom: skupiny → po výbere skupiny jej podkategórie
function vyplnPodListu() {
    const el = document.getElementById('pod-lista');
    if (stav.kat === 'všetky' || stav.hladat) { el.innerHTML = ''; return; }
    const vKat = zlavy.filter(z => z._kat === stav.kat);
    const { skupiny } = skupinyKategorie(stav.kat, vKat);
    if (!skupiny.length) { el.innerHTML = ''; return; }
    const chip = (attr, text, n, akt) => `<button type="button" class="chip ${akt ? 'aktivny' : ''}" ${attr}>${esc(text)} <span class="pocet">${n}</span></button>`;
    let html = '';
    if (KAT.SKUPINY[stav.kat] && stav.skup === 'všetky') {
        html = skupiny.map(s => chip(`data-rychla-skup="${esc(s.nazov)}"`, s.nazov, s.pod.reduce((a, x) => a + x[1], 0), false)).join('');
    } else {
        const s = KAT.SKUPINY[stav.kat] ? skupiny.find(x => x.nazov === stav.skup) : skupiny[0];
        if (s) html = s.pod.slice(0, 14).map(([p, n]) => chip(`data-rychla-pod="${esc(p)}"`, velke(p), n, stav.pod === p)).join('');
    }
    el.innerHTML = html + `<button type="button" class="chip chip-vsetky-pod" data-rychla-panel>Všetky podkategórie</button>`;
}
document.getElementById('pod-lista').addEventListener('click', e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    if (b.dataset.rychlaPanel !== undefined) { e.stopPropagation(); return otvorPanel(stav.kat); }
    if (b.dataset.rychlaSkup) Object.assign(stav, { skup: b.dataset.rychlaSkup, pod: 'všetky' });
    if (b.dataset.rychlaPod) {
        stav.pod = stav.pod === b.dataset.rychlaPod ? 'všetky' : b.dataset.rychlaPod;
        if (stav.pod !== 'všetky') stav.skup = KAT.skupina(stav.kat, stav.pod) || 'všetky';
    }
    stav.zobrazene = NA_STRANU;
    vykresli();
});

function nastavZoradenieChip(zorad) {
    document.querySelectorAll('[data-zorad]').forEach(b => b.classList.toggle('aktivny', b.dataset.zorad === zorad));
}

// Zdieľateľný URL stav filtrov – pri každom vykreslení uložíme filtre do adresy
function stavDoURL() {
    const p = new URLSearchParams();
    if (stav.kat !== 'všetky') p.set('kat', stav.kat);
    if (stav.skup !== 'všetky') p.set('skup', stav.skup);
    if (stav.pod !== 'všetky') p.set('pod', stav.pod);
    if (stav.typ !== 'všetky') p.set('typ', stav.typ);
    if (stav.znacka) p.set('znacka', stav.znacka);
    if (stav.eshopFilter) p.set('eshop', stav.eshopFilter);
    if (stav.druh) p.set('druh', stav.druh);
    if (stav.pohlavie) p.set('pre', stav.pohlavie);
    if (stav.velkost) p.set('vel', stav.velkost);
    if (stav.ucel) p.set('ucel', stav.ucel);
    if (stav.cenaMin > 0) p.set('cmin', stav.cenaMin);
    if (stav.cenaMax > 0) p.set('cena', stav.cenaMax);
    if (stav.minZlava > ZLAVA_MIN) p.set('zlava', stav.minZlava);
    if (stav.maxZlava < ZLAVA_MAX) p.set('zmax', stav.maxZlava);
    if (stav.zorad && stav.zorad !== 'dna') p.set('zorad', stav.zorad);
    if (stav.hladat) p.set('q', stav.hladat);
    const qs = p.toString();
    history.replaceState(null, '', qs ? location.pathname + '?' + qs : location.pathname);
}
// Obnova filtrov z adresy pri načítaní (zdieľaný odkaz)
function urlDoStav() {
    if (zadarmo) return;   // zdieľaný odkaz s filtrami: účet zadarmo filtre nemá
    const p = new URLSearchParams(location.search);
    const cislo = k => Math.max(0, Number(p.get(k)) || 0);
    if (p.get('kat')) stav.kat = p.get('kat');
    if (p.get('skup')) stav.skup = p.get('skup');
    if (p.get('pod')) stav.pod = p.get('pod');
    if (p.get('typ')) stav.typ = p.get('typ');
    if (p.get('znacka')) stav.znacka = p.get('znacka');
    if (p.get('eshop')) stav.eshopFilter = p.get('eshop');
    if (p.get('druh')) stav.druh = p.get('druh');
    if (p.get('pre')) stav.pohlavie = p.get('pre');
    if (p.get('vel')) stav.velkost = p.get('vel');
    if (p.get('ucel')) stav.ucel = p.get('ucel');
    if (p.get('cmin')) stav.cenaMin = cislo('cmin');
    if (p.get('cena')) stav.cenaMax = cislo('cena');
    if (p.get('zlava')) stav.minZlava = Math.min(ZLAVA_MAX, Math.max(ZLAVA_MIN, cislo('zlava')));
    if (p.get('zmax')) stav.maxZlava = Math.min(ZLAVA_MAX, Math.max(stav.minZlava, cislo('zmax')));
    if (p.get('zorad')) stav.zorad = p.get('zorad');
    if (p.get('q')) { stav.hladat = p.get('q'); const h = document.getElementById('hladat'); if (h) h.value = stav.hladat; }
    synchronizujSlidery();
    document.querySelectorAll('[data-zorad]').forEach(b => b.classList.toggle('aktivny', b.dataset.zorad === stav.zorad));
}

// ---------------------------------------------------------------
// ROZSAHY – cena a zľava: dva úchyty + polia na presnú hodnotu, zladené oboma smermi
// ---------------------------------------------------------------
const ZLAVA_MIN = 40, ZLAVA_MAX = 100;   // Talira ukazuje len zľavy od 40 %
let CENA_STROP = 500;                    // prepočíta sa podľa najdrahšej zľavy
const POZ = 1000;                        // jemnosť slidera ceny
// Cena má na slideri mierne „zhustený" začiatok – lacné veci sa dajú nastaviť po eurách
const cenaZPozicie = poz => Math.round(CENA_STROP * Math.pow(poz / POZ, 2));
const cenaNaPoziciu = c => Math.round(Math.sqrt(Math.min(1, Math.max(0, c / CENA_STROP))) * POZ);

const ROZSAHY = {
    cena: {
        el: () => document.getElementById('rozsah-cena'),
        hodnoty: () => [stav.cenaMin || 0, stav.cenaMax || CENA_STROP],
        nastav: (od, do_) => { stav.cenaMin = od > 0 ? od : 0; stav.cenaMax = do_ < CENA_STROP ? do_ : 0; },
        naPoz: cenaNaPoziciu, zPoz: cenaZPozicie, min: 0, max: () => CENA_STROP,
        popis: (od, do_) => od <= 0 && do_ >= CENA_STROP ? 'Všetky ceny' : od <= 0 ? `do ${do_} €` : do_ >= CENA_STROP ? `od ${od} €` : `${od} – ${do_} €`,
    },
    zlava: {
        el: () => document.getElementById('rozsah-zlava'),
        hodnoty: () => [Math.max(ZLAVA_MIN, stav.minZlava || ZLAVA_MIN), stav.maxZlava || ZLAVA_MAX],
        nastav: (od, do_) => { stav.minZlava = od; stav.maxZlava = do_; },
        naPoz: v => v, zPoz: v => v, min: ZLAVA_MIN, max: () => ZLAVA_MAX,
        popis: (od, do_) => od <= ZLAVA_MIN && do_ >= ZLAVA_MAX ? 'Od 40 %' : do_ >= ZLAVA_MAX ? `od ${od} %` : `${od} – ${do_} %`,
    },
};

function vykresliRozsah(kluc, ajPolia = true) {
    const r = ROZSAHY[kluc], el = r.el();
    if (!el) return;
    const [od, do_] = r.hodnoty();
    const sOd = el.querySelector('[data-od]'), sDo = el.querySelector('[data-do]');
    const maxPoz = Number(sOd.max), minPoz = Number(sOd.min);
    sOd.value = r.naPoz(od); sDo.value = r.naPoz(do_);
    const pct = v => ((v - minPoz) / (maxPoz - minPoz)) * 100;
    const vypln = el.querySelector('.rozsah-vypln');
    vypln.style.left = pct(Number(sOd.value)) + '%';
    vypln.style.right = (100 - pct(Number(sDo.value))) + '%';
    // úchyt, ktorý je bližšie k okraju, musí byť navrchu (inak sa nedá chytiť)
    sOd.style.zIndex = Number(sOd.value) > maxPoz - (maxPoz - minPoz) * 0.1 ? 3 : 2;
    if (ajPolia) {
        el.querySelector('[data-pole-od]').value = od;
        el.querySelector('[data-pole-do]').value = do_;
    }
    el.querySelector('[data-pole-od]').max = r.max();
    el.querySelector('[data-pole-do]').max = r.max();
    const popis = el.querySelector('[data-popis]');
    popis.textContent = r.popis(od, do_);
    popis.classList.toggle('aktivny', kluc === 'cena' ? !!(stav.cenaMin || stav.cenaMax) : (stav.minZlava > ZLAVA_MIN || stav.maxZlava < ZLAVA_MAX));
}
function synchronizujSlidery() {
    const sc = document.querySelector('#rozsah-cena [data-od]');
    if (sc) { sc.max = POZ; document.querySelector('#rozsah-cena [data-do]').max = POZ; }
    vykresliRozsah('cena');
    vykresliRozsah('zlava');
}
let rozsahRaf;
function prekresliPoFiltri() {
    stav.zobrazene = NA_STRANU;
    cancelAnimationFrame(rozsahRaf);
    rozsahRaf = requestAnimationFrame(() => vykresli());
}
Object.keys(ROZSAHY).forEach(kluc => {
    const r = ROZSAHY[kluc], el = r.el();
    const sOd = el.querySelector('[data-od]'), sDo = el.querySelector('[data-do]');
    const pOd = el.querySelector('[data-pole-od]'), pDo = el.querySelector('[data-pole-do]');
    // slider → stav a polia
    const zoSlidera = e => {
        let a = Number(sOd.value), b = Number(sDo.value);
        if (a > b) { if (e.target === sOd) sOd.value = a = b; else sDo.value = b = a; }
        r.nastav(r.zPoz(a), r.zPoz(b));
        vykresliRozsah(kluc);
        prekresliPoFiltri();
    };
    sOd.addEventListener('input', zoSlidera);
    sDo.addEventListener('input', zoSlidera);
    // pole → stav a slider (pri písaní s malým oneskorením, Enter/odchod hneď)
    const zPola = (e, hned) => {
        clearTimeout(el._cas);
        const uloz = () => {
            const max = r.max();
            let a = pOd.value === '' ? r.min : Math.round(Number(pOd.value));
            let b = pDo.value === '' ? max : Math.round(Number(pDo.value));
            if (isNaN(a)) a = r.min; if (isNaN(b)) b = max;
            a = Math.min(max, Math.max(r.min, a)); b = Math.min(max, Math.max(r.min, b));
            if (a > b) { if (e.target === pOd) b = a; else a = b; }
            r.nastav(a, b);
            vykresliRozsah(kluc, hned);
            prekresliPoFiltri();
        };
        if (hned) uloz(); else el._cas = setTimeout(uloz, 450);
    };
    [pOd, pDo].forEach(p => {
        p.addEventListener('input', e => zPola(e, false));
        p.addEventListener('change', e => zPola(e, true));
        p.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); zPola(e, true); p.blur(); } });
    });
});

// Vybrané filtre ako štítky so zrušením
function vyplnVybrane() {
    const stitky = [];
    if (stav.skup !== 'všetky' && stav.pod === 'všetky') stitky.push(['skup', `${KAT.nazov(stav.kat)} › ${stav.skup}`]);
    if (stav.pod !== 'všetky') stitky.push(['pod', `${KAT.nazov(stav.kat)} › ${velke(stav.pod)}`]);
    if (stav.typ !== 'všetky') stitky.push(['typ', `Typ: ${stav.typ}`]);
    if (stav.druh) stitky.push(['druh', stav.druh]);
    if (stav.znacka) stitky.push(['znacka', `Značka: ${stav.znacka}`]);
    if (stav.eshopFilter) stitky.push(['eshopFilter', `E-shop: ${stav.eshopFilter}`]);
    if (stav.pohlavie) stitky.push(['pohlavie', (POHLAVIA.find(p => p[0] === stav.pohlavie) || [, stav.pohlavie])[1]]);
    if (stav.velkost) stitky.push(['velkost', `Veľkosť ${stav.velkost}`]);
    if (stav.ucel) stitky.push(['ucel', `Účel: ${stav.ucel}`]);
    if (stav.cenaMin > 0 || stav.cenaMax > 0) stitky.push(['cena', `Cena ${ROZSAHY.cena.popis(...ROZSAHY.cena.hodnoty())}`]);
    if (stav.minZlava > ZLAVA_MIN || stav.maxZlava < ZLAVA_MAX) stitky.push(['zlava', `Zľava ${ROZSAHY.zlava.popis(...ROZSAHY.zlava.hodnoty())}`]);
    document.getElementById('vybrane').innerHTML = stitky.map(([k, t]) =>
        `<span class="vybrany-stitok">${esc(t)}<button type="button" data-zrus="${k}" aria-label="Zrušiť ${esc(t)}">✕</button></span>`).join('')
        + (stitky.length > 1 ? `<button type="button" class="zrus-vsetky" data-zrus-vsetky>Zrušiť všetky</button>` : '');
    // počet aktívnych filtrov na mobilnom tlačidle
    const n = stitky.length + (stav.zorad !== 'dna' ? 1 : 0);
    document.getElementById('filtre-tlacidlo').innerHTML = `Filtre a zoradenie${n ? ` <span class="pocet-filtrov">${n}</span>` : ''}`;
}
function zrusVsetkyFiltre() {
    nastavPreMna(false);
    Object.assign(stav, { skup: 'všetky', pod: 'všetky', typ: 'všetky', znacka: '', eshopFilter: '', pohlavie: '', velkost: '', ucel: '', druh: '', cenaMin: 0, cenaMax: 0, minZlava: ZLAVA_MIN, maxZlava: ZLAVA_MAX, zobrazene: NA_STRANU });
    document.querySelectorAll('[data-eshop]').forEach(x => x.classList.toggle('aktivny', x.dataset.eshop === ''));
    synchronizujSlidery();
    vykresli();
}
document.getElementById('vybrane').addEventListener('click', e => {
    if (e.target.closest('[data-zrus-vsetky]')) return zrusVsetkyFiltre();
    const b = e.target.closest('[data-zrus]');
    if (!b) return;
    const k = b.dataset.zrus;
    if (k === 'skup') stav.skup = 'všetky';
    if (k === 'pod') stav.pod = 'všetky';
    if (k === 'typ') stav.typ = 'všetky';
    if (k === 'znacka') stav.znacka = '';
    if (k === 'eshopFilter') {
        stav.eshopFilter = '';
        document.querySelectorAll('[data-eshop]').forEach(x => x.classList.toggle('aktivny', x.dataset.eshop === ''));
    }
    if (k === 'pohlavie' || k === 'velkost' || k === 'ucel' || k === 'druh') stav[k] = '';
    if (k === 'cena') { stav.cenaMin = 0; stav.cenaMax = 0; }
    if (k === 'zlava') { stav.minZlava = ZLAVA_MIN; stav.maxZlava = ZLAVA_MAX; }
    synchronizujSlidery();
    stav.zobrazene = NA_STRANU;
    vykresli();
});

// ---------------------------------------------------------------
// ZORADENIE, FILTRE, HĽADANIE
// ---------------------------------------------------------------
document.getElementById('filter-riadky').addEventListener('click', e => {
    const z = e.target.closest('.chip');
    if (!z) return;
    if (z.dataset.zorad !== undefined) {
        stav.zorad = z.dataset.zorad;
        document.querySelectorAll('[data-zorad]').forEach(b => b.classList.toggle('aktivny', b.dataset.zorad === stav.zorad));
    }
    if (z.dataset.eshop !== undefined) {
        stav.eshopFilter = z.dataset.eshop;
        document.querySelectorAll('[data-eshop]').forEach(b => b.classList.toggle('aktivny', b.dataset.eshop === stav.eshopFilter));
    }
    if (z.dataset.detail) stav[z.dataset.detail] = z.dataset.hodnota;
    if (z.dataset.filter) {
        stav[z.dataset.filter] = !stav[z.dataset.filter];
        z.classList.toggle('aktivny', stav[z.dataset.filter]);
    }
    stav.zobrazene = NA_STRANU;
    vykresli();
});
// Mobilný bottom-sheet filtrov
function prepniFiltre(otvor) {
    document.getElementById('filter-riadky').classList.toggle('otvorene', otvor);
    document.getElementById('filtre-clona').classList.toggle('otvorene', otvor);
    document.body.classList.toggle('zamknute', otvor);
}
document.getElementById('akcie-filtre').addEventListener('click', e => {
    const b = e.target.closest('[data-akcie-eshop]');
    if (!b) return;
    akcieStav.eshop = b.dataset.akcieEshop;
    document.querySelectorAll('[data-akcie-eshop]').forEach(x => x.classList.toggle('aktivny', x === b));
    vykresliAkcie();
});

document.getElementById('akcie-hladat').addEventListener('input', e => { akcieStav.hladat = e.target.value.trim().toLowerCase(); vykresliAkcie(); });

let hladatCas;
document.getElementById('hladat').addEventListener('input', e => {
    clearTimeout(hladatCas);
    hladatCas = setTimeout(() => { stav.hladat = e.target.value.trim().toLowerCase(); stav.zobrazene = NA_STRANU; vykresli(true); }, 200);
});

// ---------------------------------------------------------------
// PRODUKTY
// ---------------------------------------------------------------
// „Pre mňa“: produkt z niektorej mojej kategórie ALEBO s mojou značkou v názve
let mojeKategorie = new Set(), mojeZnacky = [];
const lenSlova = t => ` ${String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
const jeMoje = z => mojeKategorie.has(z._kat) || mojeZnacky.some(zn => lenSlova(z.produkt).includes(zn));

async function nacitajPreferencie() {
    const [k, b] = await Promise.all([
        _supabase.from('user_categories').select('kategoria').is('podkategoria', null),
        _supabase.from('user_brands').select('znacka')
    ]);
    if (k.error || b.error) throw (k.error || b.error);
    mojeKategorie = new Set((k.data || []).map(r => r.kategoria));
    mojeZnacky = (b.data || []).map(r => lenSlova(r.znacka)).filter(z => z.trim());
    odp?.nastavVybrane({ kategorie: [...mojeKategorie], znacky: mojeZnacky });
}

const maPreferencie = () => mojeKategorie.size > 0 || mojeZnacky.length > 0;
let nastaveniaWebu = {};

// Výber si zapamätá aj prehliadač – vstupná stránka (odhlásená) podľa neho ukáže zľavy
function ulozPrefLokalne() {
    try { localStorage.setItem('talira_pref', JSON.stringify({ k: [...mojeKategorie], z: mojeZnacky.map(x => x.trim()) })); } catch (e) {}
}

// Po prihlásení: načítaj jej výber; ak ešte nič nevybrala a úvod nevidela, ukáž okno s výberom
async function personalizuj(s) {
    if (zadarmo) return;   // „Pre mňa“ je pre členov
    try { await nacitajPreferencie(); } catch (e) { return; }
    ulozPrefLokalne();
    if (maPreferencie()) { vyplnPas(nastaveniaWebu); zapniPreMna(); vykresli(); return; }
    const { data, error } = await _supabase.from('profiles').select('uvod_hotovy').eq('id', s.user.id).maybeSingle();
    if (error || !data || data.uvod_hotovy || !window.TaliraUvod) return;   // bez migrácie 20261207 sa okno neukáže
    TaliraUvod.spusti({ supabase: _supabase, pouzivatel: s.user.id, zlavy, kat: KAT, znameZnacky, poUlozeni: async vybrala => {
        if (!vybrala) return;
        try { await nacitajPreferencie(); } catch (e) { return; }
        ulozPrefLokalne();
        vyplnPas(nastaveniaWebu);
        zapniPreMna();
        stav.zobrazene = NA_STRANU;
        vykresli(true);
        toast('Hotovo, zľavy pre teba sú navrchu');
    } });
}

function nastavPreMna(zapnute, pomoc = '') {
    stav.preMna = zapnute;
    const btn = document.getElementById('pre-mna');
    btn.classList.toggle('aktivny', zapnute);
    btn.setAttribute('aria-pressed', zapnute);
    document.getElementById('pre-mna-pomoc').innerHTML = pomoc;
}

// Po prihlásení (a po výbere v úvodnom okne) je hlavná stránka o jej zľavách – ostatné jedným klikom
const UCET = '<a href="ucet.html">Môj účet</a>';
const POMOC_PRE_MNA = `Podľa výberu v sekcii ${UCET}. <button type="button" class="odkaz-ui" onclick="prepniPreMna()">Ukázať všetky zľavy</button>`;
function zapniPreMna() { if (maPreferencie()) nastavPreMna(true, POMOC_PRE_MNA); }

async function prepniPreMna() {
    if (stav.preMna) { nastavPreMna(false); stav.zobrazene = NA_STRANU; vykresli(true); return; }
    const btn = document.getElementById('pre-mna');
    btn.disabled = true;
    try {
        await nacitajPreferencie();   // vždy čerstvé – mohli sa zmeniť v inej karte
    } catch (e) {
        console.error('preferencie', e);
        nastavPreMna(false, 'Teraz sa to nepodarilo načítať. Skús to znova.');
        return;
    } finally {
        btn.disabled = false;
    }
    if (!mojeKategorie.size && !mojeZnacky.length) { nastavPreMna(false, `Najprv si vyber kategórie alebo značky v sekcii ${UCET}.`); return; }
    nastavPreMna(true, POMOC_PRE_MNA);
    stav.zobrazene = NA_STRANU;
    vykresli(true);
}

// ---------------------------------------------------------------
// POHLAVIE, VEĽKOSŤ, ÚČEL – údaje z detailu produktu (A3 Sport, Sport Vision);
// pri holení, deodorantoch, šperkoch, hodinkách… sa pohlavie odhadne z názvu (druhy.js).
// DRUH – tretia úroveň v podkategórii (Strojčeky, Žiletky…), z názvu produktu (druhy.js).
// ---------------------------------------------------------------
const DRUHY = window.TaliraDruhy;
const POHLAVIA = [['ženy', 'Ženy'], ['muži', 'Muži'], ['unisex', 'Unisex'], ['deti', 'Deti']];
const PORADIE_VELKOSTI = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL'];
const velkostiProduktu = z => Array.isArray(z.varianty)
    ? [...new Set(z.varianty.map(v => String(v && v.velikost || '').replace(/^EU\s*/i, '').trim()).filter(Boolean))] : [];
const JE_VELKOST_OBLECENIA = /^(XXS|2XS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|XS\/S|S\/M|M\/L|L\/XL)$/i;
const jeVelkostObuvi = h => { const m = /^(\d{2})(?:[.,]5| [12]\/3)?$/.exec(h); return !!m && +m[1] >= 16 && +m[1] <= 52; };
function sedeDetail(z, s) {
    if (s.druh && z._druh !== s.druh) return false;
    // Dámske a pánske zahŕňa aj unisex
    if (s.pohlavie && !(z.pohlavie === s.pohlavie || (z.pohlavie === 'unisex' && (s.pohlavie === 'ženy' || s.pohlavie === 'muži')))) return false;
    if (s.velkost && !velkostiProduktu(z).includes(s.velkost)) return false;
    if (s.ucel && z.ucel !== s.ucel) return false;
    return true;
}
function zoradVelkosti(a, b) {
    const na = parseFloat(String(a).replace(',', '.')), nb = parseFloat(String(b).replace(',', '.'));
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    const ia = PORADIE_VELKOSTI.indexOf(String(a).toUpperCase()), ib = PORADIE_VELKOSTI.indexOf(String(b).toUpperCase());
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (!isNaN(na) !== !isNaN(nb)) return isNaN(na) ? -1 : 1;
    return String(a).localeCompare(String(b), 'sk');
}
// Riadky filtrov podľa toho, čo je v aktuálnom výbere (bez filtra, ktorý sa práve kreslí).
// vsetky = výsledok filtrovane(); znova sa filtruje len pre riadok, v ktorom je niečo vybrané.
function vyplnDetailneFiltre(vsetky) {
    const el = document.getElementById('filter-detaily');
    const bez = k => { if (!stav[k]) return vsetky; const p = stav[k]; stav[k] = ''; const v = filtrovane(); stav[k] = p; return v; };
    const riadok = (kluc, stitok, hodnoty) => {
        if (hodnoty.length < 2 && !stav[kluc]) return '';
        return `<div class="filter-riadok" data-detail-riadok="${kluc}"><span class="filter-stitok">${stitok}</span>
            <button class="chip ${!stav[kluc] ? 'aktivny' : ''}" data-detail="${kluc}" data-hodnota="">Všetko</button>`
            + hodnoty.map(([h, text, n]) => `<button class="chip ${stav[kluc] === h ? 'aktivny' : ''}" data-detail="${kluc}" data-hodnota="${esc(h)}">${esc(text)} <span class="pocet">${n}</span></button>`).join('')
            + '</div>';
    };
    const pocty = (zoznam, f) => { const m = new Map(); zoznam.forEach(z => f(z).forEach(h => h && m.set(h, (m.get(h) || 0) + 1))); return m; };

    // Druh len vo vybranej podkategórii, ktorá druhy má; poradie podľa druhy.js
    const poradieDruhov = stav.pod !== 'všetky' ? DRUHY.druhyPre(stav.pod) : [];
    const pD = poradieDruhov.length ? pocty(bez('druh'), z => [z._druh]) : new Map();
    const druhy = poradieDruhov.filter(d => pD.has(d)).map(d => [d, d, pD.get(d)]);
    const pP = pocty(bez('pohlavie'), z => [z.pohlavie]);
    const pohl = POHLAVIA.filter(([k]) => pP.has(k)).map(([k, n]) => [k, n, pP.get(k) + (k === 'ženy' || k === 'muži' ? (pP.get('unisex') || 0) : 0)]);
    const pV = pocty(bez('velkost'), velkostiProduktu);
    const velk = [...pV.keys()].sort(zoradVelkosti).map(h => [h, h, pV.get(h)]);
    const pU = pocty(bez('ucel'), z => [z.ucel]);
    const ucel = [...pU.entries()].sort((a, b) => b[1] - a[1]).map(([h, n]) => [h, h, n]);

    // Veľkosti dávajú zmysel až vo vybranej kategórii. Keď je ich veľa (Šport: topánky aj tričká),
    // rozdelia sa na oblečenie (S, M, L…) a obuv (36, 38½…); zvláštne (Univ., rozsahy, podprsenky) sa vynechajú.
    let velkRiadky = '';
    if (stav.kat !== 'všetky') {
        if (velk.length <= 30) velkRiadky = riadok('velkost', 'Veľkosť', velk);
        else {
            const oble = velk.filter(([h]) => JE_VELKOST_OBLECENIA.test(h));
            const obuv = velk.filter(([h]) => jeVelkostObuvi(h));
            const ma = r => r.length >= 2 || r.some(([h]) => h === stav.velkost);
            velkRiadky = (ma(oble) ? riadok('velkost', 'Veľkosť oblečenia', oble) : '') + (ma(obuv) ? riadok('velkost', 'Veľkosť obuvi', obuv) : '');
            // vybraná veľkosť, ktorá nie je v žiadnom riadku, ostane v štítkoch hore (dá sa zrušiť)
        }
    }
    el.innerHTML = riadok('druh', 'Druh', druhy) + riadok('pohlavie', 'Pre koho', pohl) + velkRiadky + riadok('ucel', 'Účel', ucel);
}

function filtrovane() {
    // druh z inej podkategórie (zmena podkategórie v menu) už neplatí
    if (stav.druh && !DRUHY.druhyPre(stav.pod).includes(stav.druh)) stav.druh = '';
    let v = zlavy.filter(z =>
        (!stav.preMna || jeMoje(z)) &&
        (stav.kat === 'všetky' || z._kat === stav.kat) &&
        (stav.skup === 'všetky' || z._skup === stav.skup) &&
        (stav.pod === 'všetky' || z._pod === stav.pod) &&
        (stav.typ === 'všetky' || z.typ_parfumu === stav.typ) &&
        (!stav.znacka || String(z.znacka || '').toLowerCase() === stav.znacka.toLowerCase()) &&
        (!stav.kupon || z.kupon_kod) &&
        (!stav.hladat || TaliraText.zhoda(stav.hladat, z.produkt, z.znacka, z.eshop, z._kat, z.podkategoria, z.typ_parfumu)) &&
        (!stav.eshopFilter || eshopyZlavy(z).includes(stav.eshopFilter)) &&
        sedeDetail(z, stav) &&
        (stav.minZlava <= ZLAVA_MIN || Number(z.zlavnene_percento) >= stav.minZlava) &&
        (stav.maxZlava >= ZLAVA_MAX || Number(z.zlavnene_percento) <= stav.maxZlava) &&
        (!stav.cenaMin || Number(z.nova_cena) >= stav.cenaMin) &&
        (!stav.cenaMax || Number(z.nova_cena) <= stav.cenaMax));
    if (zadarmo) return v;   // poradie určila databáza
    if (stav.zorad === 'dna') v = odp ? odp.zorad(v, nastaveniePoradia()) : odporucane(v);
    if (stav.zorad === 'zlava') v.sort((a, b) => (b.zlavnene_percento || 0) - (a.zlavnene_percento || 0));
    if (stav.zorad === 'nove') v.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    if (stav.zorad === 'lacne') v.sort((a, b) => (a.nova_cena || 0) - (b.nova_cena || 0));
    if (stav.zorad === 'drahe') v.sort((a, b) => (b.nova_cena || 0) - (a.nova_cena || 0));
    return v;
}

function _cenyFilter(c, rozsah) {
    if (rozsah === '0-20')   return c <= 20;
    if (rozsah === '20-50')  return c > 20 && c <= 50;
    if (rozsah === '50-100') return c > 50 && c <= 100;
    if (rozsah === '100+')   return c > 100;
    return true;
}

// Teta klub cena (samostatne od bežnej ceny), akcia 1+1 a bonus s podmienkou (druhý kus −50 %) — text pod názvom produktu
function klubText(z) {
    // Pilulka: 1+1, 2+1, −35 % pri 2 ks… — podmienka akcie zo scrapera (cena je za kus pri jej splnení)
    if (z.eshop === 'Pilulka' && z.akcia_typ) return z.akcia_poznamka || z.akcia_typ;
    if (z.akcia_typ === 'bonus') return z.akcia_poznamka || '';
    if (z.akcia_typ === '1+1') return '1+1 · cena za kus pri kúpe 2 ks · Teta klub';
    if (z.klubova_cena) return `Teta klub ${cena(z.klubova_cena)}${z.akcia_poznamka ? ' ' + String(z.akcia_poznamka).replace(/^\*/, '').trim() : ''}`;
    return '';
}

function karta(z, i = 0, dovod = '') {
    const od = maVarianty(z) ? 'od ' : '';
    const stitky = TaliraCeny.stitky(z);
    const koniec = TaliraCeny.koniec(z, akcie);
    const konciCoskoro = koniec && (Date.parse(koniec) - Date.parse(dnes())) / 864e5 <= 3;
    const obr = String(z.obrazok_url || '').trim();
    const srdceAkt = wishlist.has(z.id);
    return `
    <article class="karta zjav" style="--i:${i % 12}" onclick="otvorDetail(${Number(z.id)})" tabindex="0">
        <div class="karta-foto">
            ${stitky.nalepka ? `<span class="nalepka">${esc(stitky.nalepka)}</span>` : ''}
            <button class="srdce ${srdceAkt ? 'aktivne' : ''}" data-srdce="${Number(z.id)}" onclick="prepniSrdce(event, ${Number(z.id)})" aria-label="Uložiť do wishlistu" aria-pressed="${srdceAkt}">
                <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.2-8.6C1.3 8.4 3 5 6.4 5c2 0 3.6 1.2 4.6 2.7C12 6.2 13.6 5 15.6 5 19 5 20.7 8.4 19.2 11.4 17 15.6 12 20 12 20z"/></svg>
            </button>
            ${obr ? `<img src="${esc(obr)}" alt="${esc(z.produkt)}" loading="lazy" onerror="this.remove()">` : ''}
        </div>
        <div class="karta-info">
            <div class="karta-eshop">${logo(z.eshop)}<span>${esc(z.eshop)}${z._ine ? ` <i class="karta-aj">+ ${z._ine.length === 1 ? esc(z._ine[0].eshop) : z._ine.length + ' e-shopy'}</i>` : ''}${z._farby ? ` <i class="karta-aj">· ${pocetFarieb(z._farby.length)}</i>` : ''}</span></div>
            ${z.znacka ? `<div class="karta-znacka">${esc(z.znacka)}</div>` : ''}
            <div class="karta-nazov">${esc(z.nazov)}</div>
            ${z.kupon_kod ? `<div class="karta-kupon">+ kód ${esc(z.kupon_kod)}</div>` : ''}
            ${(ak => ak.length && !z.kupon_kod ? `<div class="karta-kupon">+ ${esc(ak.map(a => a.zlava_text).filter(Boolean).join(' · '))}</div>` : '')(akciePre(z))}
            ${cashbackPre(z) ? `<div class="karta-kupon">+ cashback ${esc(cashbackPre(z).hodnota.toLowerCase())}</div>` : ''}
            ${klubText(z) ? `<div class="karta-klub">${esc(klubText(z))}</div>` : ''}
            ${(klubText(z) ? [] : akciePre(z).filter(jeMnozstevna)).map(a => `<div class="karta-klub">${esc(a.nazov_akcie)}</div>`).join('')}
            <div class="karta-ceny">
                <div class="ceny-maly">
                    ${z.povodna_cena ? `<span class="cena-stara">${cena(z.povodna_cena)}</span>` : ''}
                    ${stitky.maly ? `<span class="usetris">${esc(stitky.maly)}</span>` : ''}
                </div>
                <span class="cena">${od}${cena(z.nova_cena)}</span>
            </div>
            ${TaliraCeny.popis(z)}
            ${konciCoskoro ? `<div class="karta-koniec">Platí do ${datum(koniec)}</div>` : ''}
            ${dovod ? `<div class="karta-dovod">${esc(dovod)}</div>` : ''}
        </div>
    </article>`;
}

function vykresli(posunNaVrch) {
    obnovOdporucania();
    const vsetky = filtrovane();
    naucSaZFiltra(vsetky);
    vyplnDetailneFiltre(vsetky);
    const bezFiltra = stav.kat === 'všetky' && !stav.hladat && !stav.kupon && !stav.znacka && !stav.cenaMin && !stav.cenaMax
        && stav.minZlava <= ZLAVA_MIN && stav.maxZlava >= ZLAVA_MAX && !stav.eshopFilter && !stav.pohlavie && !stav.velkost && !stav.ucel && !stav.druh;

    // Výber dňa: ak má vybrané kategórie/značky, 4 zľavy z jej výberu (z rôznych e-shopov);
    // inak zľavy, ktoré označil admin (hero_vyber), v jeho poradí;
    // inak automaticky 4 dámske beauty produkty s veľkou zľavou z rôznych e-shopov.
    let vyber = [], heroPouzite = false;
    if (bezFiltra && !zadarmo) {
        const hero = zlavy.filter(z => z.hero_vyber && z.obrazok_url)
            .sort((a, b) => (a.hero_poradie || 0) - (b.hero_poradie || 0)).slice(0, 4);
        const osobne = [];
        if (maPreferencie()) {
            const pocty = {};
            for (const z of vyberDna(zlavy.filter(z => jeMoje(z) && z.obrazok_url && (z.zlavnene_percento || 0) >= 40))) {
                if ((pocty[z.eshop] || 0) >= 2) continue;
                pocty[z.eshop] = (pocty[z.eshop] || 0) + 1;
                osobne.push(z);
                if (osobne.length === 4) break;
            }
        }
        if (osobne.length === 4) {
            vyber = osobne;
        } else if (stav.preMna) {
            // v režime Pre mňa neukazujeme výber, ktorý nie je z jej kategórií a značiek
        } else if (hero.length) {
            vyber = hero;
            heroPouzite = true;
        } else {
            const pocty = {};
            for (const z of vyberDna(zlavy.filter(z => BEAUTY.includes(z._kat) && !jePanske(z) && z.obrazok_url && (z.zlavnene_percento || 0) >= 45))) {
                if ((pocty[z.eshop] || 0) >= 2) continue;
                pocty[z.eshop] = (pocty[z.eshop] || 0) + 1;
                vyber.push(z);
                if (vyber.length === 4) break;
            }
        }
    }
    const maVyber = heroPouzite ? vyber.length >= 1 : vyber.length === 4;
    document.getElementById('vyber-obal').style.display = maVyber ? '' : 'none';
    if (maVyber) document.getElementById('vyber').innerHTML = vyber.map((z, i) => karta(z, i)).join('');

    const zoznam = maVyber ? vsetky.filter(z => !vyber.includes(z)) : vsetky;
    const nadpis = zadarmo ? '10 zliav <span class="kurziva">dňa</span>' : stav.hladat ? `Výsledky pre „${esc(stav.hladat)}“`
        : stav.kat === 'všetky' && (stav.znacka || stav.eshopFilter) ? `Zľavy <span class="kurziva">${esc([stav.znacka, stav.eshopFilter].filter(Boolean).join(' · '))}</span>`
        : stav.kat === 'všetky' ? (stav.preMna ? 'Zľavy <span class="kurziva">pre teba</span>' : 'Všetky <span class="kurziva">zľavy</span>')
        : `${esc(KAT.nazov(stav.kat))}${stav.pod !== 'všetky' ? ` <span class="kurziva">› ${esc(velke(stav.pod))}</span>` : stav.skup !== 'všetky' ? ` <span class="kurziva">› ${esc(stav.skup)}</span>` : ''}`;
    document.getElementById('nadpis-produkty').innerHTML = nadpis;
    const sklon = n => n === 1 ? 'zľava' : n > 1 && n < 5 ? 'zľavy' : 'zliav';
    document.getElementById('produkty-pocet').textContent = vsetky.length ? `${vsetky.length.toLocaleString('sk-SK')} ${sklon(vsetky.length)}` : '';
    document.getElementById('filtre-zobraz').textContent = vsetky.length ? `Zobraziť ${vsetky.length.toLocaleString('sk-SK')} ${sklon(vsetky.length)}` : 'Nič sa nenašlo';
    vyplnPodListu();
    vyplnVybrane();

    const mriezka = document.getElementById('mriezka');
    mriezka.innerHTML = zoznam.length
        ? zoznam.slice(0, stav.zobrazene).map((z, i) => karta(z, i, odp && stav.zorad === 'dna' ? odp.dovod(z, true) : '')).join('')
        : `<div class="prazdne"><strong>Nič sme nenašli.</strong>Skús iné slovo alebo uvoľni filtre.<br><button type="button" class="odkaz-ui" style="margin-top:16px" onclick="stav.hladat='';document.getElementById('hladat').value='';zrusVsetkyFiltre()">Zrušiť filtre</button></div>`;

    const ukazane = Math.min(stav.zobrazene, zoznam.length);
    document.getElementById('viac').hidden = zoznam.length <= NA_STRANU;
    document.getElementById('postup').style.width = (zoznam.length ? ukazane / zoznam.length * 100 : 0) + '%';
    document.getElementById('viac-text').textContent = `Vidíš ${ukazane} z ${zoznam.length}`;
    document.getElementById('viac-btn').style.display = ukazane < zoznam.length ? '' : 'none';
    stavDoURL();

    if (posunNaVrch) {
        const ciel = document.getElementById(maVyber ? 'produkty-sekcia' : 'nadpis-produkty');
        const y = ciel.getBoundingClientRect().top + window.scrollY - document.querySelector('.hlavicka').offsetHeight - 20;
        if (window.scrollY > y || stav.kat !== 'všetky' || stav.hladat) window.scrollTo({ top: y, behavior: tichyPohyb ? 'auto' : 'smooth' });
    }
}

function ukazViac() { stav.zobrazene += NA_STRANU; vykresli(); }

// ---------------------------------------------------------------
// WISHLIST – tabuľka wishlist v Supabase (RLS: každá vidí len svoje)
// ---------------------------------------------------------------
function oznacSrdcia(id, aktivne) {
    document.querySelectorAll(`[data-srdce="${id}"]`).forEach(b => { b.classList.toggle('aktivne', aktivne); b.setAttribute('aria-pressed', aktivne); });
}

async function nacitajWishlist() {
    const { data, error } = await _supabase.from('wishlist').select('zlava_id').not('zlava_id', 'is', null);
    if (error) { console.error('wishlist', error.message); return; }
    wishlist = new Set((data || []).map(r => Number(r.zlava_id)));
    wishlist.forEach(id => oznacSrdcia(id, true));
    prenesStaryWishlist();
}

// Srdiečka z prototypu (localStorage) presunieme raz do účtu a lokálnu kópiu zmažeme
async function prenesStaryWishlist() {
    let stare = [];
    try { stare = JSON.parse(localStorage.getItem('talira-wishlist-prototyp') || '[]'); } catch (e) {}
    const nove = stare.map(Number).filter(id => !wishlist.has(id) && zlavy.some(z => z.id === id));
    if (nove.length) {
        if (!await nacitajOdkazy(nove)) return;
        const riadky = nove.map(id => { const z = zlavy.find(x => x.id === id); return { zlava_id: id, nazov: z.produkt, url: odkazy.get(id), cena_pri_pridani: z.nova_cena }; });
        const { error } = await _supabase.from('wishlist').upsert(riadky, { onConflict: 'user_id,zlava_id', ignoreDuplicates: true });
        if (error) { console.error('prenos wishlistu', error.message); return; }
        nove.forEach(id => { wishlist.add(id); oznacSrdcia(id, true); });
    }
    try { localStorage.removeItem('talira-wishlist-prototyp'); } catch (e) {}
}

async function prepniSrdce(e, id) {
    e.stopPropagation();
    if (!prihlasena) { window.location.href = 'prihlasenie.html'; return; }
    const btn = e.currentTarget;
    if (btn.disabled) return;
    const ma = wishlist.has(id);
    // Optimisticky prepni hneď, pri chybe vráť späť
    ma ? wishlist.delete(id) : wishlist.add(id);
    oznacSrdcia(id, !ma);
    document.querySelectorAll(`[data-srdce="${id}"]`).forEach(b => b.disabled = true);
    let error;
    if (ma) {
        ({ error } = await _supabase.from('wishlist').delete().eq('zlava_id', id));
    } else {
        const z = zlavy.find(x => x.id === id) || {};
        await nacitajOdkazy([id]);   // k zľave ukladáme aj adresu do e-shopu
        ({ error } = await _supabase.from('wishlist').insert({ zlava_id: id, nazov: z.produkt || null, url: odkazy.get(id) || null, cena_pri_pridani: z.nova_cena ?? null }));
        if (error && error.code === '23505') error = null;   // už tam je – v poriadku
    }
    document.querySelectorAll(`[data-srdce="${id}"]`).forEach(b => b.disabled = false);
    if (error) {
        console.error('wishlist', error.message);
        ma ? wishlist.add(id) : wishlist.delete(id);
        oznacSrdcia(id, ma);
        return toast(TaliraUcet.chybaWishlistu(error));
    }
    const ulozena = najdiZlavu(id);
    if (odp && ulozena) { ma ? odp.odober('wishlist', ulozena) : odp.zaznamenaj('wishlist', ulozena); opytajSaNaPamatanie(); }
    if (!ma) zmeraj('ulozene-do-wishlistu');
    toast(ma ? 'Odstránené z wishlistu' : 'Uložené do wishlistu');
}

// ---------------------------------------------------------------
// DETAIL PRODUKTU A OKNO
// ---------------------------------------------------------------
// Otvorené okno má záznam v histórii: „späť“ na telefóne zavrie okno, nie celú stránku.
let oknoVHistorii = false, cakamNaSpat = false;
window.addEventListener('popstate', e => {
    if (cakamNaSpat) {   // okno zavreté krížikom, zoznam sa nemení
        cakamNaSpat = false;
        if (oknoVHistorii) history.pushState({ taliraOkno: 1 }, '', location.href);   // medzitým sa otvorilo ďalšie okno
        return;
    }
    if (oknoVHistorii) { oknoVHistorii = false; zavriDetail(); return; }
    // Návrat zo zoznamu, kam viedol odkaz v detaile: filtre z adresy, miesto na stránke zo záznamu
    const n = e.state?.navrat;
    zavriDetail();
    nastavFiltre({});
    urlDoStav();
    if (n) { stav.zobrazene = n.zobrazene; stav.kupon = n.kupon; nastavPreMna(n.preMna, n.preMna ? POMOC_PRE_MNA : ''); }
    zladOvladanie();
    spat = true; vykresli(); spat = false;
    if (n) requestAnimationFrame(() => window.scrollTo({ top: n.y, behavior: 'instant' }));
});
function otvorOkno(html, uzke) {
    otvorenaZlava = null;
    if (!oknoVHistorii) {
        history.replaceState({ navrat: { y: window.scrollY, zobrazene: stav.zobrazene, kupon: stav.kupon, preMna: stav.preMna } }, '', location.href);
        history.pushState({ taliraOkno: 1 }, '', location.href);
        oknoVHistorii = true;
    }
    const d = document.getElementById('detail');
    d.className = 'detail' + (uzke ? ' uzky' : '');
    document.getElementById('detail-rama').className = 'detail-rama' + (uzke ? ' uzky' : '');
    d.innerHTML = html;
    d.scrollTop = 0;
    document.getElementById('detail-obal').classList.add('otvorene');
    document.body.classList.add('zamknute');
}

// Podobné zľavy v detaile: rovnaká podkategória (a druh, ak ho poznáme), podobná cena, nie pre iné pohlavie
function podobneZlavy(z) {
    if (!z._pod) return '';
    const c = Number(z.nova_cena) || 0;
    const hodiSa = o => o.id !== z.id && o._kat === z._kat && o._pod === z._pod && o.obrazok_url
        && (!z._druh || o._druh === z._druh)
        && (!z.pohlavie || !o.pohlavie || z.pohlavie === 'unisex' || o.pohlavie === 'unisex' || z.pohlavie === o.pohlavie)
        && Number(o.nova_cena) >= c / 2 && Number(o.nova_cena) <= c * 2;
    const p = odporucane(zlavy.filter(o => hodiSa(o) && !odp?.jeSkryta(o))).slice(0, 4);
    if (p.length < 2) return '';
    return `<section class="detail-podobne">
        <div class="podobne-hlava"><h3>Podobné <span class="kurziva">zľavy</span></h3>
            <button type="button" class="odkaz-ui" onclick="prejdiNa(${Number(z.id)}, 'podobne')">Zobraziť všetky →</button></div>
        <div class="podobne">${p.map(o => { const st = TaliraCeny.stitky(o); return `<button type="button" class="podobna" onclick="otvorDetail(${Number(o.id)})">
            ${st.nalepka ? `<span class="nalepka">${esc(st.nalepka)}</span>` : ''}
            <img src="${esc(o.obrazok_url)}" alt="" loading="lazy">
            ${o.znacka ? `<span class="podobna-znacka">${esc(o.znacka)}</span>` : ''}
            <span class="podobna-nazov">${esc(o.nazov)}</span>
            <span class="podobna-cena"><span class="cena">${maVarianty(o) ? 'od ' : ''}${cena(o.nova_cena)}</span>${o.povodna_cena ? `<span class="cena-stara">${cena(o.povodna_cena)}</span>` : ''}</span>
        </button>`; }).join('')}</div>
    </section>`;
}

// Z detailu na všetky zľavy s rovnakou značkou, e-shopom alebo kategóriou. Ostatné filtre sa zrušia,
// aby zoznam ukázal naozaj všetko. „Späť“ v prehliadači vráti pôvodný zoznam aj miesto na stránke.
function prejdiNa(id, kam) {
    if (zadarmo) return otvorClenstvo(1);
    const z = najdiZlavu(id);
    if (!z) return;
    const pod = z._pod ? { pod: z._pod, skup: z._skup || 'všetky' } : {};
    const ciel = {
        znacka: { znacka: z.znacka },
        eshop: { eshopFilter: z.eshop },
        kat: { kat: z._kat },
        pod: { kat: z._kat, ...pod },
        podobne: { kat: z._kat, ...pod, druh: z._druh || '', pohlavie: z.pohlavie === 'unisex' ? '' : z.pohlavie || '' },
    }[kam];
    // Okno zavrieme bez history.back(): jeho záznam v histórii prevezme nový zoznam
    oknoVHistorii = false;
    zavriDetail();
    nastavFiltre(ciel);
    vykresli(true);
}
function nastavFiltre(ciel) {
    nastavPreMna(false);
    Object.assign(stav, { kat: 'všetky', skup: 'všetky', pod: 'všetky', typ: 'všetky', znacka: '', kupon: false, hladat: '', eshopFilter: '', pohlavie: '', velkost: '', ucel: '', druh: '',
        cenaMin: 0, cenaMax: 0, minZlava: ZLAVA_MIN, maxZlava: ZLAVA_MAX, zorad: 'dna', zobrazene: NA_STRANU }, ciel);
    document.getElementById('hladat').value = stav.hladat;
    zladOvladanie();
}
// Lišta kategórií, čipy e-shopov, zoradenie a posuvníky podľa stavu
function zladOvladanie() {
    vyplnKategorie();
    vykresliEshopChipy();
    synchronizujSlidery();
    document.querySelectorAll('[data-zorad]').forEach(b => b.classList.toggle('aktivny', b.dataset.zorad === stav.zorad));
    document.querySelectorAll('[data-filter]').forEach(b => b.classList.toggle('aktivny', !!stav[b.dataset.filter]));
}

// Hlavné kritériá poradia – musia sedieť s poradie.js a odporucania.js
function otvorPoradie() {
    otvorOkno(`
        <div class="detail-telo">
            <h2>Ako zoraďujeme <span class="kurziva">zľavy</span></h2>
            <p>V poradí „Odporúčané“ sú vyššie zľavy, ktoré:</p>
            <ol class="kroky">
                <li><span>patria do kategórií a značiek, ktoré máš vybrané v účte,</span></li>
                <li><span>podobajú sa na to, čo na Talire pozeráš, ukladáš, hľadáš a filtruješ: značkou, druhom, cenou, e-shopom a tým, pre koho sú,</span></li>
                <li><span>majú veľkú zľavu a ušetria veľa eur,</span></li>
                <li><span>pribudli nedávno,</span></li>
                <li><span>sú od známej značky.</span></li>
            </ol>
            <p>Najväčšiu váhu má tvoj výber, potom to, čo pozeráš, a potom výška zľavy a ušetrené eurá. Kým o tebe nič nevieme, rozhoduje len samotná zľava.</p>
            <p>Keď už vieme, čo ťa zaujíma, na začiatku je najviac zliav pre teba. Čím ideš nižšie, tým viac pribúda ostatných. E-shopy a kategórie striedame a každý deň poradie trochu obmeníme.</p>
            <p>Zo zdravotných a detských vecí sa neučíme. Čo si web pamätá, uvidíš a vymažeš v sekcii ${UCET}.</p>
            <div class="detail-info"><span>E-shopy si u nás <b>nemôžu zaplatiť</b> vyššie miesto.</span></div>
        </div>`, true);
}

function otvorDetail(id) {
    const z = najdiZlavu(id);
    if (!z) return;
    zmeraj('otvoreny-detail');
    const od = maVarianty(z) ? 'od ' : '';
    const usetris = TaliraCeny.uspora(z), stitky = TaliraCeny.stitky(z);
    const koniec = TaliraCeny.koniec(z, akcie);
    const srdceAkt = wishlist.has(z.id);
    const dovod = odp && stav.zorad === 'dna' ? odp.dovod(z) : '';
    const odkaz = (kam, text, popis) => `<button type="button" class="detail-odkaz" title="${esc(popis)}" onclick="prejdiNa(${Number(z.id)}, '${kam}')">${esc(text)}</button>`;
    otvorOkno(`
        <div class="detail-foto">
            ${stitky.nalepka ? `<span class="nalepka">${esc(stitky.nalepka)}</span>` : ''}
            ${z.obrazok_url ? `<img src="${esc(z.obrazok_url)}" alt="${esc(z.produkt)}" onerror="this.remove()">` : ''}
        </div>
        <div class="detail-telo">
            <div class="detail-cesta">${logo(z.eshop)}${odkaz('eshop', z.eshop, 'Všetky zľavy z e-shopu ' + z.eshop)} · ${odkaz('kat', KAT.nazov(z._kat) || z.kategoria || '', 'Všetky zľavy v tejto kategórii')}${z._pod ? ' · ' + odkaz('pod', velke(z._pod), 'Všetky zľavy v tejto podkategórii') : ''}</div>
            <h2>${z.znacka ? `<span class="znacka">${odkaz('znacka', z.znacka, 'Všetky zľavy značky ' + z.znacka)}</span>` : ''}${esc(z.nazov)}</h2>
            <div class="detail-ceny">
                <span class="cena">${od}${cena(z.nova_cena)}</span>
                ${z.povodna_cena ? `<span class="cena-stara">${cena(z.povodna_cena)}</span>` : ''}
                ${usetris ? `<span class="usetris">Ušetríš ${cena(usetris)}${z.zlavnene_percento ? ` (${esc(z.zlavnene_percento)} %)` : ''}</span>` : ''}
            </div>
            ${TaliraCeny.popis(z)}
            ${z.kupon_kod ? `<div class="detail-kupon">Zadaj kód v košíku <span class="kod" role="button" tabindex="0" data-kod="${esc(z.kupon_kod)}" onclick="kopirujKod(event, this.dataset.kod)">${esc(z.kupon_kod)}</span></div>` : ''}
            ${klubText(z) ? `<div class="detail-kupon">${esc(klubText(z))}</div>` : ''}
            ${akciePre(z).filter(a => !z.kupon_kod || jeMnozstevna(a)).map(a => `<button type="button" class="detail-kupon detail-cashback" onclick="otvorAkciu(${a.id})"><span><b>Akcia e-shopu: ${esc(a.zlava_text)}</b><br>${jeMnozstevna(a) ? 'Najlacnejší produkt z ponuky v košíku' : esc(a.nazov_akcie)}${a.platna_do ? `, platí do ${new Date(a.platna_do).toLocaleDateString('sk-SK')}` : ''}.</span><span class="ako-na-to">Ako na to →</span></button>`).join('')}
            ${(cb => cb ? `<button type="button" class="detail-kupon detail-cashback" onclick="otvorAkciu(${cb.id})"><span><b>Cashback od výrobcu: ${esc(cb.hodnota.toLowerCase())} späť</b><br>${esc(cb.eshop)} vráti časť ceny, nákup do ${new Date(cb.do).toLocaleDateString('sk-SK')}.</span><span class="ako-na-to">Ako na to →</span></button>` : '')(cashbackPre(z))}
            ${z._ine ? `<div class="detail-ine"><span class="detail-ine-nadpis">Ten istý produkt aj v iných e-shopoch</span>${z._ine.map(o => `<a ${naOdkaz(o.id)} target="_blank" rel="noopener">${logo(o.eshop)}<span>${esc(o.eshop)}</span><b>${cena(o.nova_cena)}</b><em>→</em></a>`).join('')}</div>` : ''}
            ${z._farby ? `<div class="detail-ine detail-farby"><span class="detail-ine-nadpis">${pocetFarieb(z._farby.length)} – vyber si</span>${z._farby.map(o => `<a ${naOdkaz(o.id)} target="_blank" rel="noopener">${o.obrazok_url ? `<img src="${esc(o.obrazok_url)}" alt="" loading="lazy" onerror="this.remove()">` : ''}<span>${o.farba ? esc(velke(o.farba)) : (o.id === z.id ? 'Na obrázku hore' : 'Iná farba')}${o.zlavnene_percento ? ` <small>−${esc(o.zlavnene_percento)} %</small>` : ''}</span><b>${cena(o.nova_cena)}</b><em>→</em></a>`).join('')}</div>` : ''}
            ${maStavy(z) ? `<div class="detail-ine"><span class="detail-ine-nadpis">Bazárové kusy – vyber si stav</span>${z.varianty.map(v => `<a ${v.url ? `href="${esc(v.url)}"` : naOdkaz(z.id)} target="_blank" rel="noopener"><span>${esc(v.nazov)}${v.poznamka ? `<br><small>${esc(v.poznamka)}</small>` : ''}</span><b>${cena(v.nova)}</b><em>→</em></a>`).join('')}</div>` : ''}
            <div class="detail-akcie">
                <a class="btn-tmave" ${naOdkaz(z.id)} target="_blank" rel="noopener">Kúpiť v e-shope →</a>
                <button class="srdce ${srdceAkt ? 'aktivne' : ''}" data-srdce="${Number(z.id)}" onclick="prepniSrdce(event, ${Number(z.id)})" aria-label="Uložiť do wishlistu">
                    <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9.2-8.6C1.3 8.4 3 5 6.4 5c2 0 3.6 1.2 4.6 2.7C12 6.2 13.6 5 15.6 5 19 5 20.7 8.4 19.2 11.4 17 15.6 12 20 12 20z"/></svg>
                </button>
            </div>
        </div>
        <div class="detail-info detail-info-bok">
            ${koniec ? `<span>Zľava platí do <b>${new Date(koniec).toLocaleDateString('sk-SK')}</b>.</span>` : ''}
            ${z.created_at ? `<span>Zľavu sme pridali <b>${new Date(z.created_at).toLocaleDateString('sk-SK')}</b>.</span>` : ''}
            ${maVarianty(z) && !maStavy(z) ? `<span>Dostupné v <b>${z.varianty.length}</b> variantoch – vyberieš si v e-shope.</span>` : ''}
            <span>Cenu si pred nákupom skontroluj v košíku e-shopu.</span>
            ${dovod ? `<span>Prečo to vidíš: ${esc(dovod)}.</span>` : ''}
            ${odp ? `<span id="nezaujima" role="status">${nezaujimaHtml(z)}</span>` : ''}
        </div>
        ${podobneZlavy(z)}`);
    otvorenaZlava = z;
    odp?.zaznamenaj('detail', z);
    doplnOdkazy();
}
function zavriDetail() {
    document.getElementById('detail-obal').classList.remove('otvorene');
    document.body.classList.remove('zamknute');
    otvorenaZlava = null;
    setTimeout(opytajSaNaPamatanie, 600);
    if (oknoVHistorii) { oknoVHistorii = false; cakamNaSpat = true; history.back(); }
}
document.getElementById('detail-obal').addEventListener('mousedown', e => { if (e.target.id === 'detail-obal') zavriDetail(); });
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { zavriDetail(); zavriPanel(); prepniFiltre(false); }
    if (e.key === 'Enter' && e.target.classList?.contains('karta')) e.target.click();
});

const hornyRiadok = document.querySelector('.hlavicka-riadok');
new ResizeObserver(() => document.documentElement.style.setProperty('--vyska-riadku', hornyRiadok.offsetHeight + 'px')).observe(hornyRiadok);

// ---------------------------------------------------------------
// AI NÁKUPNÝ ZOZNAM (bod 12) – AI z textu nájde zľavy, uloží sa k účtu
// ---------------------------------------------------------------
let aiBezi = false;
async function aiHladat() {
    const text = document.getElementById('ai-text').value.trim();
    const vys = document.getElementById('ai-vysledky');
    if (!text) { vys.innerHTML = '<p class="ai-stav">Napíš, čo potrebuješ.</p>'; return; }
    if (aiBezi || !Array.isArray(zlavy) || !zlavy.length) return;
    aiBezi = true;
    const btn = document.getElementById('ai-btn');
    btn.disabled = true; btn.textContent = 'Hľadám…';
    vys.innerHTML = '<p class="ai-stav">Prehľadávam dnešné zľavy…</p>';
    try {
        const katalog = zlavy.map(z => ({ id: z.id, z: z.znacka || '', n: z.nazov || z.produkt || '', k: z.kategoria || '', c: z.nova_cena, p: z.zlavnene_percento }));
        const { data: rel } = await _supabase.auth.getSession();
        if (!rel.session) { vys.innerHTML = '<p class="ai-stav">Na hľadanie sa musíš prihlásiť.</p>'; return; }
        const r = await fetch('/.netlify/functions/ai-zoznam', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + rel.session.access_token },
            body: JSON.stringify({ text, katalog })
        });
        const data = await r.json().catch(() => ({}));
        // prihlásenie / členstvo / denný limit – hlášku zo servera ukážeme priamo
        if (r.status === 401 || r.status === 403 || r.status === 429) { vys.innerHTML = `<p class="ai-stav">${esc(data.error || 'Skús to neskôr.')}</p>`; return; }
        if (!r.ok) throw new Error(data.error || ('Chyba ' + r.status));
        aiVykresliVysledky(data.polozky || []);
    } catch (e) {
        console.error('nákupný zoznam', e);
        vys.innerHTML = '<p class="ai-stav">Teraz sa to nepodarilo. Skús to o chvíľu znova.</p>';
    } finally {
        aiBezi = false; btn.disabled = false; btn.textContent = 'Nájsť zľavy';
    }
}
function aiVykresliVysledky(polozky) {
    const vys = document.getElementById('ai-vysledky');
    if (!polozky.length) { vys.innerHTML = '<p class="ai-stav">Nenašli sme nič vhodné. Skús to inými slovami.</p>'; return; }
    const mapa = new Map(zlavy.map(z => [Number(z.id), z]));
    vys.innerHTML = polozky.map(p => {
        const karty = (p.navrhy || []).map(id => mapa.get(Number(id))).filter(Boolean);
        const hl = esc(p.hladane || '');
        if (!karty.length) return `<div class="ai-skupina"><h3 class="ai-skupina-nadpis">${hl}</h3><p class="ai-stav">Nič vhodné sme nenašli.</p></div>`;
        return `<div class="ai-skupina"><h3 class="ai-skupina-nadpis">${hl}</h3><div class="ai-navrhy">${karty.map(z => aiKarta(z, p.hladane || '')).join('')}</div></div>`;
    }).join('');
}
function aiKarta(z, hladane) {
    const foto = z.obrazok_url ? `<img class="ai-karta-foto" src="${esc(z.obrazok_url)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '<span class="ai-karta-foto"></span>';
    return `<div class="ai-karta">${foto}
        <div class="ai-karta-telo">
            ${z.znacka ? `<div class="ai-karta-znacka">${esc(z.znacka)}</div>` : ''}
            <div class="ai-karta-nazov">${esc(z.nazov || z.produkt || '')}</div>
            <div class="ai-karta-cena"><b>${cena(z.nova_cena)}</b>${z.zlavnene_percento ? ` · −${esc(z.zlavnene_percento)} %` : ''}</div>
            ${TaliraCeny.popis(z)}
        </div>
        <button class="ai-pridaj" title="Pridať do zoznamu" data-id="${Number(z.id)}" data-hladane="${esc(hladane)}">+</button>
    </div>`;
}
document.getElementById('ai-vysledky').addEventListener('click', async e => {
    const b = e.target.closest('.ai-pridaj');
    if (!b) return;
    if (!prihlasena) { if (confirm('Na uloženie zoznamu sa prihlás. Prejsť na prihlásenie?')) window.location.href = 'prihlasenie.html'; return; }
    const id = Number(b.dataset.id), z = zlavy.find(x => Number(x.id) === id);
    b.disabled = true;
    const { error } = await _supabase.from('ai_zoznam').insert({ zlava_id: id, nazov: z ? (z.produkt || z.nazov) : null, hladane: b.dataset.hladane || '' });
    if (error) { b.disabled = false; toast('Nepodarilo sa uložiť.'); return; }
    b.textContent = '✓';
    toast('Pridané do zoznamu.');
    nacitajAiZoznam();
});
async function nacitajAiZoznam() {
    if (!prihlasena) return;
    const { data, error } = await _supabase.from('ai_zoznam').select('id, hladane, nazov, zlava_id, hotovo').order('created_at', { ascending: false });
    const obal = document.getElementById('ai-ulozene'), zoz = document.getElementById('ai-ulozene-zoznam');
    if (error || !data || !data.length) { obal.hidden = true; return; }
    obal.hidden = false;
    zoz.innerHTML = data.map(r => `
        <div class="ai-polozka ${r.hotovo ? 'hotova' : ''}" data-id="${r.id}">
            <input type="checkbox" ${r.hotovo ? 'checked' : ''} aria-label="Hotové">
            <div class="ai-polozka-telo"><strong>${esc(r.nazov || r.hladane || 'Položka')}</strong>${r.hladane ? ` <span style="color:var(--farba-textu-jemny)">· ${esc(r.hladane)}</span>` : ''}</div>
            <button class="ai-polozka-zmaz" aria-label="Zmazať">✕</button>
        </div>`).join('');
}
document.getElementById('ai-ulozene-zoznam').addEventListener('click', async e => {
    const riadok = e.target.closest('.ai-polozka'); if (!riadok) return;
    const id = Number(riadok.dataset.id);
    if (e.target.closest('.ai-polozka-zmaz')) {
        const { error } = await _supabase.from('ai_zoznam').delete().eq('id', id);
        if (!error) nacitajAiZoznam();
        return;
    }
    if (e.target.matches('input[type=checkbox]')) {
        const hotovo = e.target.checked;
        riadok.classList.toggle('hotova', hotovo);
        await _supabase.from('ai_zoznam').update({ hotovo }).eq('id', id);
    }
});

// Srdiečka ukážeme len prihlásenej (body.prihlasena), wishlist načítame až keď sú zľavy aj session
TaliraUcet.relacia.then(s => { prihlasena = !!s; document.body.classList.toggle('prihlasena', prihlasena); });
// index.html?uvod=1 – náhľad úvodného okna pre prihlásenú (aj keď ho už videla), nič neuloží.
// Čítame hneď, kým stavDoURL adresu neprepíše.
const NAHLAD_UVODU = new URLSearchParams(location.search).has('uvod');
Promise.all([nacitaj(), TaliraUcet.relacia]).then(([, s]) => {
    if (NAHLAD_UVODU && window.TaliraUvod) {
        TaliraUvod.spusti({ supabase: _supabase, pouzivatel: null, zlavy, kat: KAT, znameZnacky, nahlad: true });
        return;
    }
    if (s) { nacitajWishlist(); nacitajAiZoznam(); personalizuj(s); }
});
