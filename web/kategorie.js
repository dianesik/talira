/* =====================================================================
   KATEGÓRIE TALIRA – jeden zoznam pre index.html, archiv.html a admin.html

   Keď admin hlási „nezaradenú kategóriu" alebo „novú podkategóriu":
   - nová kategória zo scrapera -> pridaj ju do ZLUCENIE (do ktorej hlavnej patrí)
     alebo ako novú hlavnú do HLAVNE
   - nová podkategória -> pridaj ju do ZNAME_PODKATEGORIE pri jej hlavnej
     kategórii (prípadne do PODKAT_ZLUCENIE, ak je to len iný názov existujúcej)
   Všetko malými písmenami.
   ===================================================================== */
(function () {
    const HLAVNE = [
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

    /* kategória zo scrapera / databázy -> hlavná kategória */
    const ZLUCENIE = {
        'kozmetika (pleťová)': 'pleť',
        'pleťová kozmetika': 'pleť',
        'dekoratívna kozmetika': 'líčenie',
        'make-up': 'líčenie',
        'vlasová kozmetika': 'vlasy',
        'parfum': 'parfémy',
        'parfumy': 'parfémy',
        'telová kozmetika': 'telo',
    };

    /* rôzne názvy tej istej podkategórie -> jeden názov.
       Podkategória = typ produktu (krém, sérum, rúž), nie účinok (hydratácia). */
    const PODKAT_ZLUCENIE = {
        // parfémy
        'dámske parfémy': 'dámske', 'dámske vône': 'dámske',
        'pánske parfémy': 'pánske', 'pánske vône': 'pánske',
        'unisex parfémy': 'unisex', 'unisex vône': 'unisex',
        // pleť
        'čistiaca kozmetika': 'čistenie a odlíčenie',
        'hydratácia': 'pleťové krémy',
        'sérum': 'séra a oleje',
        'maska na tvár': 'pleťové masky',
        // vlasy
        'vlasové séra': 'séra a oleje',
        'olejčeky na vlasy': 'séra a oleje',
        'vlasové masky a séra': 'masky a kúry',
        'stylingové produkty': 'styling',
        // líčenie
        'foundation a bázy': 'make-up a púdre',
        'nadácie a pudre': 'make-up a púdre',
        'púder a korektor': 'make-up a púdre',
        'bronzer a tvárenka': 'tvárenky a bronzery',
        'riasenky a mihalnice': 'riasenky',
        'lak na nechty': 'nechty',
        // telo
        'telové mlieko a krémy': 'telové mlieka a krémy',
        // technika
        'myši': 'myši a klávesnice',
        'klávesnice': 'myši a klávesnice',
        // šport – plavky
        'dvojdielne plavky': 'bikiny',
        'vrchný diel plaviek': 'horný diel plaviek',
        // zdravie (2026-12-11 premenované)
        'lieky a zdravotnícke': 'lieky a zdravotnícke potreby',
        // hygiena / telo – rovnaké podkategórie pod iným názvom
        'holenie a depilácia': 'holenie a zastrihávače',
        'dezodoranty': 'deodoranty',
        // deti
        'bábiky': 'hračky',
        'technológia': 'hračky',
    };

    /* podkategórie, ktoré nič nespresňujú (rovnaké ako kategória) – nezobrazujú sa */
    const PODKAT_SKIP = new Set(['parfémy', 'eau de cologne', 'vlasová kozmetika', 'kozmetika']);

    /* podkategórie, o ktorých vieme – čokoľvek iné admin nahlási ako nové */
    const ZNAME_PODKATEGORIE = {
        'pleť': ['čistenie a odlíčenie', 'opaľovanie', 'pleťové krémy', 'pleťové masky', 'séra a oleje', 'tonikum a esencia', 'starostlivosť o pery', 'pomôcky a prístroje', 'darčekové sety'],
        'líčenie': ['make-up a púdre', 'nechty', 'obočie', 'očné tiene', 'riasenky', 'rúže a lesky', 'tvárenky a bronzery', 'očné linky a ceruzky'],
        'vlasy': ['kondicionéry', 'masky a kúry', 'séra a oleje', 'styling', 'šampóny', 'farby na vlasy', 'darčekové sety'],
        'parfémy': ['dámske', 'pánske', 'unisex'],
        'telo': ['peelingy', 'telové mlieka a krémy', 'hmly a spreje', 'darčekové sety'],
        'hygiena': ['dámska hygiena', 'deodoranty', 'mydlá a sprchovanie', 'toaletný papier a obrúsky', 'zubná starostlivosť', 'holenie a zastrihávače'],
        'zdravie': ['doplnky stravy', 'lieky a zdravotnícke potreby', 'masáže a relaxácia'],
        'deti': ['hračky', 'prebaľovanie', 'spánok a polohovanie', 'kočíky a autosedačky', 'pestúnky a bezpečnosť', 'detská kozmetika'],
        'móda': ['hodinky', 'okuliare', 'peňaženky', 'šperky', 'tašky a kufre'],
        'šport': ['fitness a posilňovanie'],
        'domácnosť': ['dekorácie', 'kuchynské a domáce potreby', 'náradie a dielňa', 'papiernictvo', 'veľké spotrebiče', 'chladničky a mrazničky', 'práčky a sušičky', 'umývačky riadu', 'rúry a varné dosky', 'odsávače pár', 'klimatizácie', 'kávovary', 'mixéry a roboty', 'grily a toastery', 'mikrovlnné rúry', 'ostatné kuchynské spotrebiče', 'osobné váhy', 'žehlenie', 'ventilátory a ohrievače', 'čistenie vzduchu', 'ostatné domáce spotrebiče', 'vysávače', 'smart home a svietidlá', 'pracie prostriedky', 'čistiace prostriedky', 'umývanie riadu', 'upratovanie a odpad', 'vône a osviežovače', 'záhradná technika'],
        'technika': ['foto a gadgety', 'káble a adaptéry', 'kancelária a ergonómia', 'myši a klávesnice', 'obaly a ochranné sklá', 'slúchadlá a audio', 'tv a video príslušenstvo', 'televízie', 'mobily', 'notebooky', 'tablety', 'smart hodinky a fitness', 'monitory', 'projektory', 'počítače', 'počítačové komponenty', 'drony a kamery', 'elektromobilita', 'počítačové príslušenstvo', 'nabíjačky a powerbanky', 'batérie', 'tonery a atramenty'],
        'jedlo': ['detská výživa', 'káva a čaj', 'nápoje', 'orechy a sušené plody', 'sladkosti a snacky', 'kaše a raňajky', 'varenie a pečenie'],
        'zábava': ['stolné hry', 'videohry', 'figúrky', 'knihy a tvorenie'],
    };

    /* SKUPINY PODKATEGÓRIÍ – kategórie s veľa podkategóriami (Šport ich má 60+)
       sa v menu zobrazujú po skupinách: [názov skupiny, [podkategórie]].
       Podkategória, ktorá nie je v žiadnej skupine, padne do „Ostatné".
       Kategórie bez záznamu tu sa zobrazujú ako jednoduchý zoznam. */
    const SKUPINY = {
        'šport': [
            ['Obuv', ['tenisky', 'kopačky', 'zimná obuv', 'členková obuv', 'šľapky', 'žabky', 'sandále']],
            ['Oblečenie', ['tričká s krátkym rukávom', 'tričká s dlhým rukávom', 'polo tričká', 'tielka', 'crop top', 'košele',
                'mikiny', 'sveter', 'bundy', 'vetrovky', 'vesty', 'tepláky', 'nohavice', 'legíny', 'šortky', 'bermudy',
                'cyklistické šortky', 'šaty', 'sukne', 'súpravy', 'body', 'dresy']],
            ['Prádlo a ponožky', ['termoprádlo', 'podprsenky', 'spodné prádlo', 'spodné kompresné prádlo', 'horné kompresné prádlo', 'ponožky', 'štulpne', 'boxerky', 'kompresné prádlo-komplet']],
            ['Plavky', ['bikiny', 'jednodielne plavky', 'horný diel plaviek', 'spodný diel plaviek', 'plavecké šortky']],
            ['Plávanie', ['plavecké okuliare', 'plavecká čiapka', 'plavecké štuple do uší']],
            ['Tašky a doplnky', ['batoh', 'taška', 'malá taška', 'tréningová taška', 'šiltovka', 'čiapka', 'kukla', 'šatka',
                'rukavice', 'potítka', 'fľaše', 'peňaženky']],
            ['Rakety', ['rakety']],
            ['Vybavenie', ['lopty', 'chrániče', 'chrániče kolena', 'brankárske rukavice', 'fitness a posilňovanie',
                'podpery na kľuky', 'podložky', 'rukáv', 'ostatné vybavenie', 'dekorácia',
                'cyklistika', 'outdoor a kempovanie', 'zimné športy', 'vodné športy', 'stielka']],
        ],
    };
    // podkategórie zo skupín sú „známe" (admin ich nehlási ako nové)
    Object.entries(SKUPINY).forEach(([k, sk]) => {
        const zname = new Set(ZNAME_PODKATEGORIE[k] || []);
        sk.forEach(([, pod]) => pod.forEach(p => zname.add(p)));
        ZNAME_PODKATEGORIE[k] = [...zname];
    });
    /* názov skupiny pre podkategóriu; '' = kategória skupiny nemá */
    function skupina(kat, pod) {
        const sk = SKUPINY[kat];
        if (!sk || !pod) return '';
        const n = sk.find(([, zoz]) => zoz.includes(pod));
        return n ? n[0] : 'Ostatné';
    }

    const TYP_PORADIE = ['EDP', 'EDT', 'EDC', 'Telová vôňa'];

    const male = s => String(s || '').trim().toLowerCase();
    const KLUCE = new Set(HLAVNE.map(h => h[0]));

    function hlavna(kategoria) {
        const k = male(kategoria);
        if (KLUCE.has(k)) return k;
        return ZLUCENIE[k] || null;
    }
    function nazov(kluc) {
        const h = HLAVNE.find(x => x[0] === kluc);
        return h ? h[1] : (kluc ? kluc.charAt(0).toUpperCase() + kluc.slice(1) : '');
    }
    function podkat(podkategoria) {
        const p = male(podkategoria);
        if (!p || PODKAT_SKIP.has(p)) return '';
        return PODKAT_ZLUCENIE[p] || p;
    }
    const velke = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

    /* Pre admin: čo v dátach nepoznáme. zlavy = [{kategoria, podkategoria}], akcie = [{kategorie: []}] */
    function skontroluj(zlavy, akcie) {
        const kat = new Map(), pod = new Map();
        const pridaj = (mapa, kluc, data) => { const x = mapa.get(kluc) || { ...data, pocet: 0 }; x.pocet++; mapa.set(kluc, x); };
        (zlavy || []).forEach(z => {
            if (!male(z.kategoria) || male(z.kategoria) === 'ostatné') return;
            const h = hlavna(z.kategoria);
            if (!h) { pridaj(kat, male(z.kategoria), { nazov: String(z.kategoria).trim() }); return; }
            const p = podkat(z.podkategoria);
            if (p && !(ZNAME_PODKATEGORIE[h] || []).includes(p)) pridaj(pod, h + '|' + p, { kategoria: nazov(h), podkategoria: String(z.podkategoria).trim() });
        });
        (akcie || []).forEach(a => (Array.isArray(a.kategorie) ? a.kategorie : []).forEach(k => {
            if (male(k) && male(k) !== 'ostatné' && !hlavna(k)) pridaj(kat, male(k), { nazov: String(k).trim() });
        }));
        return { kategorie: [...kat.values()], podkategorie: [...pod.values()] };
    }

    /* ---------------------------------------------------------------
       Rozbaľovací panel s podkategóriami pod lištou kategórií.
       moznosti:
         lista      – element lišty s tlačidlami .btn-kategoria[data-kat]
         panel      – prázdny element panela
         polozky()  – produkty, z ktorých sa počítajú podkategórie
         stav()     – { kategoria, podkategoria, typ }
         vyber(kategoria, podkategoria, typ) – zavolá sa po výbere
         sTypmi     – true = pri parfémoch aj stĺpec s typmi (EDP, EDT…)
       --------------------------------------------------------------- */
    function pripojPanel(m) {
        const { lista, panel } = m;
        const maHover = window.matchMedia('(hover: hover) and (pointer: fine)');
        let otvorena = null, casOtvor = null, casZavri = null;

        function obsah(kat) {
            const veci = m.polozky().filter(z => hlavna(z.kategoria) === kat);
            const pocty = new Map(), typy = new Map();
            veci.forEach(z => {
                const p = podkat(z.podkategoria);
                if (p) pocty.set(p, (pocty.get(p) || 0) + 1);
                if (m.sTypmi && kat === 'parfémy' && z.typ_parfumu) typy.set(z.typ_parfumu, (typy.get(z.typ_parfumu) || 0) + 1);
            });
            return {
                spolu: veci.length,
                podkategorie: [...pocty].sort((a, b) => a[0].localeCompare(b[0], 'sk')),
                typy: [...typy].sort((a, b) => {
                    const ia = TYP_PORADIE.indexOf(a[0]), ib = TYP_PORADIE.indexOf(b[0]);
                    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
                }),
            };
        }
        const maObsah = kat => KLUCE.has(kat) && (o => o.podkategorie.length || o.typy.length)(obsah(kat));

        function polozka(text, pocet, akt, data) {
            const attr = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
            return `<button type="button" class="kat-panel-polozka${akt ? ' aktivna' : ''}" ${attr}>${esc(text)} <span class="kat-panel-pocet">(${pocet})</span></button>`;
        }

        function vykresli(kat) {
            const o = obsah(kat), s = m.stav();
            const vKat = s.kategoria === kat;
            let html = `<div class="kat-panel-obal"><div class="kat-panel-hlava"><span class="kat-panel-nazov">${esc(nazov(kat))}</span>`
                + `<button type="button" class="kat-panel-vsetko" data-kat="${esc(kat)}">Zobraziť všetko →</button></div>`;
            if (o.podkategorie.length) {
                html += `<div class="kat-panel-stlpce">${o.podkategorie.map(([p, n]) => polozka(velke(p), n, vKat && s.podkategoria === p, { kat, pod: p })).join('')}</div>`;
            }
            if (o.typy.length) {
                html += `<div class="kat-panel-sekcia">Typ parfumu</div><div class="kat-panel-stlpce">${o.typy.map(([t, n]) => polozka(t, n, vKat && s.typ === t, { kat, typ: t })).join('')}</div>`;
            }
            panel.innerHTML = html + '</div>';
        }

        function poloha() {
            const r = lista.getBoundingClientRect();
            panel.style.top = Math.max(0, r.bottom) + 'px';
        }
        function oznac() {
            lista.querySelectorAll('.btn-kategoria[data-kat]').forEach(b => {
                const je = b.dataset.kat === otvorena;
                b.classList.toggle('panel-otvoreny', je);
                if (b.hasAttribute('aria-expanded')) b.setAttribute('aria-expanded', je ? 'true' : 'false');
            });
        }
        function otvor(kat) {
            clearTimeout(casZavri);
            if (!maObsah(kat)) { zavri(); return; }
            otvorena = kat;
            vykresli(kat);
            poloha();
            panel.hidden = false;
            oznac();
        }
        function zavri() {
            clearTimeout(casOtvor); clearTimeout(casZavri);
            otvorena = null;
            panel.hidden = true;
            oznac();
        }

        lista.addEventListener('mouseover', e => {
            if (!maHover.matches) return;
            const b = e.target.closest('.btn-kategoria[data-kat]');
            if (!b) return;
            clearTimeout(casOtvor); clearTimeout(casZavri);
            casOtvor = setTimeout(() => otvor(b.dataset.kat), otvorena ? 0 : 140);
        });
        const odchod = () => { if (!maHover.matches) return; clearTimeout(casOtvor); casZavri = setTimeout(zavri, 180); };
        lista.addEventListener('mouseleave', odchod);
        panel.addEventListener('mouseleave', odchod);
        panel.addEventListener('mouseenter', () => clearTimeout(casZavri));

        lista.addEventListener('click', e => {
            const b = e.target.closest('.btn-kategoria[data-kat]');
            if (!b) return;
            const kat = b.dataset.kat;
            if (!maHover.matches && maObsah(kat) && otvorena !== kat) { e.preventDefault(); e.stopImmediatePropagation(); otvor(kat); return; }
            zavri();
        }, true);

        lista.addEventListener('keydown', e => {
            const b = e.target.closest('.btn-kategoria[data-kat]');
            if (!b || e.key !== 'ArrowDown' || !maObsah(b.dataset.kat)) return;
            e.preventDefault();
            otvor(b.dataset.kat);
            const prva = panel.querySelector('button');
            if (prva) prva.focus();
        });

        panel.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            const kat = b.dataset.kat;
            zavri();
            m.vyber(kat, b.dataset.pod || 'všetky', b.dataset.typ || 'všetky');
        });

        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape' || panel.hidden) return;
            const kat = otvorena;
            zavri();
            const b = lista.querySelector(`.btn-kategoria[data-kat="${CSS.escape(kat)}"]`);
            if (b) b.focus();
        });
        document.addEventListener('click', e => {
            if (panel.hidden || panel.contains(e.target) || lista.contains(e.target)) return;
            zavri();
        });
        window.addEventListener('scroll', () => { if (!panel.hidden) poloha(); }, { passive: true });
        window.addEventListener('resize', () => { if (!panel.hidden) poloha(); sipky(); });

        /* Šípky na posúvanie lišty, keď sa kategórie nezmestia do jedného riadku */
        function sipky() {
            const max = lista.scrollWidth - lista.clientWidth;
            const l = lista.querySelector('.kat-sipka-vlavo'), p = lista.querySelector('.kat-sipka-vpravo');
            if (l) l.hidden = lista.scrollLeft <= 2;
            if (p) p.hidden = lista.scrollLeft >= max - 2;
        }
        function obnov() {
            lista.insertAdjacentHTML('afterbegin', '<button type="button" class="kat-sipka kat-sipka-vlavo" aria-label="Posunúť kategórie doľava" hidden>‹</button>');
            lista.insertAdjacentHTML('beforeend', '<button type="button" class="kat-sipka kat-sipka-vpravo" aria-label="Ďalšie kategórie" hidden>›</button>');
            const akt = lista.querySelector('.btn-kategoria.aktivna');
            if (akt && (akt.offsetLeft < lista.scrollLeft || akt.offsetLeft + akt.offsetWidth > lista.scrollLeft + lista.clientWidth)) {
                lista.scrollLeft = akt.offsetLeft - 40;
            }
            sipky();
        }
        lista.addEventListener('scroll', sipky, { passive: true });
        lista.addEventListener('click', e => {
            const s = e.target.closest('.kat-sipka');
            if (!s) return;
            zavri();
            lista.scrollBy({ left: (s.classList.contains('kat-sipka-vlavo') ? -1 : 1) * lista.clientWidth * 0.7, behavior: 'smooth' });
        });

        return { maObsah, zavri, obnov };
    }

    function esc(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /* ---------------------------------------------------------------
       OBĽÚBENÉ ZNAČKY podľa kategórie – pri výbere značiek (úvod, Môj účet) idú prvé,
       v tomto poradí; za nimi ostatné podľa počtu zliav. Ručne zostavené (10. 12. 2026),
       pokojne dopĺňať. Porovnáva sa bez diakritiky, medzier a apostrofov.
       --------------------------------------------------------------- */
    const POPULARNE_ZNACKY = {
        'pleť': ['La Roche-Posay', 'CeraVe', 'Vichy', 'Bioderma', 'The Ordinary', 'Nivea', 'Garnier', "L'Oréal Paris", 'Eucerin', 'Avène', 'Clinique', 'Estée Lauder', 'Lancôme', 'Clarins', "Kiehl's", 'COSRX', 'Beauty of Joseon', 'Skin1004', 'Innisfree', 'Round Lab', 'Anua', "Paula's Choice", 'Lumene'],
        'líčenie': ['Maybelline', "L'Oréal Paris", 'MAC', 'Essence', 'Catrice', 'Max Factor', 'Rimmel', 'NYX', 'Bourjois', 'Dior', 'Benefit', 'Charlotte Tilbury', 'Huda Beauty', 'Clinique', 'Estée Lauder', 'Lancôme', 'Too Faced', 'Revolution', 'Gabriella Salvete'],
        'vlasy': ['Kérastase', 'Olaplex', "L'Oréal Professionnel", 'Schwarzkopf', 'Redken', 'Moroccanoil', 'Wella', 'K18', 'Garnier', "L'Oréal Paris", 'Pantene', 'Gliss', 'Dyson', 'GHD', 'BaByliss', 'Remington', 'Tangle Teezer', 'Davines', 'Batiste'],
        'parfémy': ['Dior', 'Chanel', 'Yves Saint Laurent', 'Giorgio Armani', 'Lancôme', 'Carolina Herrera', 'Rabanne', 'Hugo Boss', 'Versace', 'Gucci', 'Prada', 'Jean Paul Gaultier', 'Viktor & Rolf', 'Narciso Rodriguez', 'Calvin Klein', 'Dolce & Gabbana', 'Valentino', 'Givenchy', 'Burberry', 'Tom Ford', 'Jo Malone', 'Mugler', 'Guerlain', 'Lattafa', 'Montblanc', 'Davidoff', 'Ariana Grande'],
        'telo': ['Nivea', 'Dove', "Palmer's", 'The Body Shop', 'Rituals', 'Bioderma', 'Eucerin', 'CeraVe', 'Garnier', 'Philips', 'Braun', 'Gillette', 'Venus', 'Remington', 'Weleda', 'Sanex', 'Lumene'],
        'hygiena': ['Oral-B', 'Philips', 'Sensodyne', 'Colgate', 'Elmex', 'Parodontax', 'Listerine', 'Nivea', 'Dove', 'Gillette', 'Old Spice', 'Rexona', 'Sanex', 'Always', 'Braun'],
        'zdravie': ['GymBeam', 'Walmark', 'Swiss', "Nature's Bounty", 'Solgar', 'Now Foods', 'Omron', 'Beurer', 'Medisana', 'Nutrend', 'MyProtein'],
        'deti': ['LEGO', 'Pampers', 'Huggies', 'Philips Avent', 'NUK', 'Chicco', 'Fisher-Price', 'Hasbro', 'Mattel', 'Barbie', 'Hot Wheels', 'Playmobil', 'Tommee Tippee', 'Cybex', 'Britax Römer', 'Lovela'],
        'móda': ['Nike', 'Adidas', 'Puma', 'Tommy Hilfiger', 'Calvin Klein', 'Guess', 'Michael Kors', "Levi's", 'Lacoste', 'Ralph Lauren', 'Hugo Boss', 'Converse', 'Vans', 'New Balance', 'Crocs', 'UGG', 'Timberland', 'Champion', 'Ellesse', 'Pandora', 'Swarovski', 'Casio', 'Fossil', 'Daniel Wellington', 'Tissot'],
        'šport': ['Nike', 'Adidas', 'Puma', 'New Balance', 'Asics', 'Under Armour', 'The North Face', 'Columbia', 'Salomon', 'Hoka', 'Reebok', 'Jordan', 'Champion', 'Helly Hansen', 'Jack Wolfskin', 'Icepeak', 'Ellesse', 'Garmin', 'Speedo', 'Head', 'Wilson', 'GymBeam', 'Converse', 'Vans'],
        'domácnosť': ['Philips', 'Tefal', "De'Longhi", 'Bosch', 'Electrolux', 'Rowenta', 'Dyson', 'KitchenAid', 'Nespresso', 'Krups', 'Sencor', 'Tescoma', 'WMF', 'Fiskars', 'Smeg', 'Siemens', 'Samsung', 'LG', 'Gorenje', 'Concept', 'ETA', 'iRobot', 'Roborock', 'Ariel', 'Jar', 'Lenor', 'Finish'],
        'technika': ['Apple', 'Samsung', 'Xiaomi', 'Sony', 'LG', 'Lenovo', 'HP', 'Asus', 'Acer', 'Dell', 'JBL', 'Bose', 'Sennheiser', 'Marshall', 'Logitech', 'Garmin', 'DJI', 'GoPro', 'Canon', 'Nikon', 'Google', 'Nintendo', 'PlayStation', 'Xbox', 'Philips', 'Anker', 'Razer', 'Sencor'],
        'jedlo': ['Nespresso', 'Lavazza', 'Tchibo', 'Jacobs', 'Illy', 'Starbucks', 'Dolce Gusto', 'Lindt', 'Milka', 'GymBeam', 'Nutrend'],
        'zábava': ['LEGO', 'Nintendo', 'PlayStation', 'Xbox', 'Hasbro', 'Ravensburger', 'Albi', 'Mindok', 'Bandai', 'Funko'],
    };
    const kluczn = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9&]/g, '');
    const PORADIE_ZNACIEK = {};   // kategória -> Map(kľúč značky -> poradie)
    const SPRAVNY_NAZOV = new Map();   // kľúč -> pekný zápis (NEW BALANCE -> New Balance)
    Object.entries(POPULARNE_ZNACKY).forEach(([k, z]) => {
        PORADIE_ZNACIEK[k] = new Map(z.map((m, i) => [kluczn(m), i]));
        z.forEach(m => SPRAVNY_NAZOV.set(kluczn(m), m));
    });
    // Značky z názvov produktov, ktoré nie sú skutočné značky – pri výbere značiek sa nezobrazia.
    // Väčšinou useknutý začiatok viacslovnej značky („Mad“ z Mad Catz), filmové a herné série alebo názov produktu.
    // Prejdené ručne 10. 12. 2026 nad všetkými značkami v aktuálnych zľavách.
    const ZLE_ZNACKY = new Set([
        'big', 'black', 'fist', 'god', 'home', 'i', 'label', 'like', 'moje',
        'nakladacie', 'new', 'one', 'real', 'scent', 'super', 'survival', 'teenage',
        'test', 'trans', 'ultra', 'gastro', 'force', 'demon', 'monster', 'dune', 'diablo', 'fallout',
        'borderlands', 'dandadan', 'dayz', 'naruto', 'starcraft', 'harrypotter', 'captainamerica', 'aquaman', 'superman',
        'xmen', 'marvel', 'dc', 'disney', 'chainsawman', 'kpop', 'liloandstitch', 'teenagemutantninjaturtlesthelastronin',
        'arma', 'hhw06', 'granite', 'authentic', 'clinical', 'excellanc', 'aga', 'plush', 'push',
        'j2c', 'jh', 'brc', 'mageegeemechanicalkeyboard', 'arc',
    ].map(kluczn));
    // Useknuté alebo inak zapísané značky -> správny názov (zlúčia sa s rovnakou značkou)
    const PREMENUJ = new Map(Object.entries({
        'Mad': 'Mad Catz', 'Karl': 'Karl Lagerfeld', 'Juicy': 'Juicy Couture', 'Franklin': 'Franklin & Marshall',
        'Mont': 'Montblanc', 'Mark': 'Mark Maddox', 'Luca': 'Luca Barra', 'Connect': 'Connect IT', 'Buddy': 'Buddy Toys',
        'Moose': 'Moose Toys', 'Saro': 'Saro Baby', 'Selective': 'Selective Professional', 'Victoriacruz': 'Victoria Cruz',
        'NEW BALANCE NEW BALANCE': 'New Balance', 'Skechers Bobs Squad': 'Skechers', 'MAC Cosmetics': 'MAC',
        'Black+decker': 'Black+Decker', 'AlzaErgo M435B Ultra Slim kĺbový 32"': 'AlzaErgo', 'AlzaErgo M450B Ultra Slim kĺbový 37"': 'AlzaErgo',
        'Tor': 'Hoka', 'Speedgoat': 'Hoka', 'Anacapa': 'Hoka', 'Mizón': 'Mizon', 'Lifefit': 'LifeFit', 'Campgo': 'CampGo',
        'Nine': 'Nine Less', 'House': 'House of Hur', 'HOT': 'Hot Diamonds', 'AL': 'Al Haramain', 'Mobile': 'Mobile Origin',
        'Paris': 'Paris Corner', 'Port': 'Port Designs', 'Russell': 'Russell Hobbs', 'Victoria': 'Victoria Cruz',
        'Silver': 'Silver Cat', 'Lucy': 'Lucy & Leo', 'Evolution': 'Evolution Group', 'Sharp': 'Sharp Shape',
        'Poc': 'POC', 'Waye': 'WAYE', 'Vtech': 'VTech', 'Choetech': 'ChoeTech',
    }).map(([z, na]) => [kluczn(z), na]));
    // Správny zápis značky; '' = nie je to značka (nezobrazovať)
    const nazovZnacky = z => {
        const k = kluczn(z);
        if (!k || ZLE_ZNACKY.has(k)) return '';
        return PREMENUJ.get(k) || SPRAVNY_NAZOV.get(k) || z;
    };
    // Poradie obľúbenej značky v kategórii (bez kategórie najlepšie zo všetkých), inak Infinity
    function poradieZnacky(znacka, kat) {
        const kl = kluczn(znacka);
        if (kat) { const p = PORADIE_ZNACIEK[kat]; return p && p.has(kl) ? p.get(kl) : Infinity; }
        let min = Infinity; Object.values(PORADIE_ZNACIEK).forEach(p => { if (p.has(kl)) min = Math.min(min, p.get(kl)); });
        return min;
    }
    // [[znacka, pocetZliav], …] -> zoradené: obľúbené (v ich poradí), potom podľa počtu zliav, potom abecedne
    function zoradZnacky(polozky, kat) {
        return polozky.map(p => [p, poradieZnacky(p[0], kat)])
            .sort(([a, pa], [b, pb]) => (pa === pb ? 0 : pa - pb) || ((b[1] || 0) - (a[1] || 0)) || a[0].localeCompare(b[0], 'sk'))
            .map(([p]) => p);
    }

    window.TaliraKategorie = { HLAVNE, ZNAME_PODKATEGORIE, SKUPINY, skupina, hlavna, nazov, podkat, skontroluj, pripojPanel,
        POPULARNE_ZNACKY, poradieZnacky, zoradZnacky, nazovZnacky };

    /* ---------------------------------------------------------------
       ODTIENE VARIANTOV – farba krúžku pri variante produktu.
       Variant môže mať vlastnú farbu (v.farba = '#RRGGBB', nastavuje sa
       v admine). Inak sa farba odhadne z názvu (Biela, Pink, Čierna…).
       --------------------------------------------------------------- */
    /* celé slovo aj s diakritikou (JS \b slovenské písmená nepozná) */
    const slovo = vzor => new RegExp('(?:^|[^\\p{L}])(?:' + vzor + ')(?=$|[^\\p{L}])', 'u');
    const FARBY_Z_NAZVU = [
        [slovo('biel\\p{L}*|white|ivory'), '#FFFFFF'],
        [slovo('čiern\\p{L}*|black'), '#1A1A1A'],
        [slovo('ružov\\p{L}*|pink|rose'), '#F4A6C1'],
        [slovo('červen\\p{L}*|red'), '#C62828'],
        [slovo('svetlomodr\\p{L}*|light blue|sky'), '#9CC3E6'],
        [slovo('tmavomodr\\p{L}*|navy'), '#1F3A5F'],
        [slovo('modr\\p{L}*|blue'), '#3A6EA5'],
        [slovo('zelen\\p{L}*|green|mint'), '#5E9C6A'],
        [slovo('žlt\\p{L}*|yellow'), '#F2D45C'],
        [slovo('oranžov\\p{L}*|orange'), '#F08A24'],
        [slovo('fialov\\p{L}*|purpur\\p{L}*|purple|violet|lilac|lila'), '#8E6CC4'],
        [slovo('siv\\p{L}*|šed\\p{L}*|grey|gray|graphite'), '#9E9E9E'],
        [slovo('béžov\\p{L}*|beige|nude|sand'), '#E3C9A8'],
        [slovo('hned\\p{L}*|brown|chocolate|mocha'), '#7B4B2A'],
        [slovo('zlat\\p{L}*|gold'), '#C9A24A'],
        [slovo('strieborn\\p{L}*|silver'), '#C0C0C0'],
    ];
    function farbaVariantu(v) {
        if (v && /^#[0-9a-f]{6}$/i.test(v.farba || '')) return v.farba;
        const n = male(v && v.nazov);
        for (const [re, hex] of FARBY_Z_NAZVU) if (re.test(n)) return hex;
        return null;
    }
    /* Krúžky odtieňov dávajú zmysel len keď má každý variant inú farbu */
    function odtieneVariantov(varianty) {
        if (!Array.isArray(varianty) || varianty.length < 2) return null;
        const farby = varianty.map(farbaVariantu);
        if (farby.some(f => !f) || new Set(farby.map(f => f.toLowerCase())).size !== farby.length) return null;
        return farby;
    }
    window.TaliraOdtiene = { farbaVariantu, odtieneVariantov };

    /* ---------------------------------------------------------------
       GRAF VÝVOJA CENY v detaile produktu.
       Body: tabuľka ceny_snapshots (jedna cena za produkt a deň) +
       starší stĺpec zlavy.cena_historia.
       --------------------------------------------------------------- */
    const eur = n => (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') + ' €';
    const den = d => { const [, m, dd] = d.split('-'); return `${+dd}. ${+m}.`; };
    const OBDOBIA = [[30, '30 dní'], [90, '90 dní'], [180, '6 mesiacov'], [0, 'Všetko']];

    async function historiaCien(supabase, z) {
        const body = new Map();
        (Array.isArray(z.cena_historia) ? z.cena_historia : []).forEach(h => {
            if (h && h.datum && Number(h.nova_cena)) body.set(String(h.datum).slice(0, 10), { cena: +h.nova_cena, povodna: +h.povodna_cena || null });
        });
        if (z.produkt_id) {
            const { data } = await supabase.from('ceny_snapshots').select('datum, cena, povodna_cena').eq('produkt_id', z.produkt_id).order('datum');
            (data || []).forEach(r => { if (Number(r.cena)) body.set(String(r.datum).slice(0, 10), { cena: +r.cena, povodna: +r.povodna_cena || null }); });
        }
        return [...body].map(([datum, v]) => ({ datum, ...v })).sort((a, b) => a.datum.localeCompare(b.datum));
    }

    function svgGraf(body) {
        const W = 520, H = 200, L = 46, R = 14, T = 12, B = 28;
        const ceny = body.flatMap(b => [b.cena, b.povodna].filter(Boolean));
        let min = Math.min(...ceny), max = Math.max(...ceny);
        if (max - min < 1) { min -= 1; max += 1; }
        const okraj = (max - min) * 0.12; min = Math.max(0, min - okraj); max += okraj;
        const t0 = Date.parse(body[0].datum), t1 = Date.parse(body[body.length - 1].datum) || t0 + 1;
        const x = d => L + (W - L - R) * ((Date.parse(d) - t0) / Math.max(1, t1 - t0));
        const y = c => T + (H - T - B) * (1 - (c - min) / (max - min));
        const ciara = (k) => body.filter(b => b[k]).map(b => `${x(b.datum).toFixed(1)},${y(b[k]).toFixed(1)}`).join(' ');
        let s = `<svg class="graf-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Graf vývoja ceny">`;
        for (let i = 0; i <= 3; i++) {
            const c = min + (max - min) * i / 3, yy = y(c).toFixed(1);
            s += `<line class="graf-mriezka" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text class="graf-os" x="${L - 6}" y="${yy}" text-anchor="end" dominant-baseline="middle">${Math.round(c)} €</text>`;
        }
        const popisy = body.length > 2 ? [body[0], body[Math.floor(body.length / 2)], body[body.length - 1]] : [body[0], body[body.length - 1]];
        popisy.forEach((b, i) => {
            const kotva = i === 0 ? 'start' : i === popisy.length - 1 ? 'end' : 'middle';
            s += `<text class="graf-os" x="${x(b.datum).toFixed(1)}" y="${H - 8}" text-anchor="${kotva}">${den(b.datum)}</text>`;
        });
        if (body.some(b => b.povodna)) s += `<polyline class="graf-povodna" points="${ciara('povodna')}"/>`;
        s += `<polyline class="graf-cena" points="${ciara('cena')}"/>`;
        body.forEach((b, i) => {
            const posledny = i === body.length - 1;
            s += `<circle class="graf-bod${posledny ? ' posledny' : ''}" cx="${x(b.datum).toFixed(1)}" cy="${y(b.cena).toFixed(1)}" r="${posledny ? 5 : 3}"><title>${den(b.datum)} ${b.datum.slice(0, 4)}: ${eur(b.cena)}</title></circle>`;
        });
        return s + '</svg>';
    }

    function vykresliGraf(kontajner, vsetkyBody, dni) {
        if (vsetkyBody.length < 2) {
            const od = vsetkyBody[0] ? ` od ${den(vsetkyBody[0].datum)} ${vsetkyBody[0].datum.slice(0, 4)}` : '';
            kontajner.innerHTML = `<div class="graf"><h3 class="graf-nadpis">Vývoj ceny</h3><p class="graf-poznamka">Záznam o cene máme${od}. Graf sa ukáže, keď budú záznamy aspoň z dvoch dní.</p></div>`;
            return;
        }
        const posledny = Date.parse(vsetkyBody[vsetkyBody.length - 1].datum);
        let body = dni ? vsetkyBody.filter(b => posledny - Date.parse(b.datum) <= dni * 864e5) : vsetkyBody;
        if (body.length < 2) body = vsetkyBody.slice(-2);
        const ceny = body.map(b => b.cena);
        const najnizsia = Math.min(...ceny), priemer = ceny.reduce((a, c) => a + c, 0) / ceny.length;
        const zmena = ceny[ceny.length - 1] - ceny[0];
        const aktualna = ceny[ceny.length - 1];
        const datumMin = body.find(b => b.cena === najnizsia).datum;
        const verdikt = aktualna <= najnizsia
            ? 'Aktuálna cena je najnižšia za zvolené obdobie.'
            : `Najnižšia cena bola ${eur(najnizsia)} (${den(datumMin)} ${datumMin.slice(0, 4)}), teraz je o ${eur(aktualna - najnizsia)} vyššia.`;
        kontajner.innerHTML = `<div class="graf">
            <div class="graf-hlava"><h3 class="graf-nadpis">Vývoj ceny</h3>
              <div class="graf-obdobia" role="group" aria-label="Obdobie">${OBDOBIA.map(([d, n]) => `<button type="button" data-dni="${d}" aria-pressed="${d === dni}">${n}</button>`).join('')}</div></div>
            ${svgGraf(body)}
            <div class="graf-legenda"><span class="graf-legenda-cena">Cena v akcii</span>${body.some(b => b.povodna) ? `<span class="graf-legenda-povodna">${window.TaliraCeny && TaliraCeny.jeOdporucana(z) ? 'Odporúčaná cena' : 'Pôvodná cena'}</span>` : ''}</div>
            <div class="graf-statistiky">
              <div><span>Najnižšia cena</span><b>${eur(najnizsia)}</b></div>
              <div><span>Priemerná cena</span><b>${eur(priemer)}</b></div>
              <div><span>Zmena za obdobie</span><b>${zmena > 0 ? '+' : zmena < 0 ? '−' : ''}${eur(Math.abs(zmena))}</b></div>
            </div>
            <p class="graf-verdikt">${esc(verdikt)}</p>
          </div>`;
        kontajner.querySelectorAll('.graf-obdobia button').forEach(b => b.addEventListener('click', () => vykresliGraf(kontajner, vsetkyBody, +b.dataset.dni)));
    }

    async function zobrazGraf(supabase, z, kontajner) {
        if (!kontajner) return;
        kontajner.innerHTML = '<div class="graf"><h3 class="graf-nadpis">Vývoj ceny</h3><p class="graf-poznamka">Načítavam históriu cien…</p></div>';
        try {
            const body = await historiaCien(supabase, z);
            if (kontajner.isConnected) vykresliGraf(kontajner, body, 90);
        } catch (e) {
            kontajner.innerHTML = '';
        }
    }
    window.TaliraGraf = { zobrazGraf };

    /* Lišta kategórií sa lepí presne pod banner (jeho výška sa mení podľa textu) */
    function prilepPodBanner() {
        const banner = document.querySelector('.top-lista');
        if (!banner || !window.ResizeObserver) return;
        /* o 1 px menej: lišta sa zasunie pod banner, aby pri zaokrúhľovaní nevznikla škára */
        const nastav = () => {
            const v = banner.getBoundingClientRect().height;
            document.documentElement.style.setProperty('--vyska-bannera', Math.max(0, v - 1) + 'px');
        };
        new ResizeObserver(nastav).observe(banner);
        nastav();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', prilepPodBanner);
    else prilepPodBanner();
})();
