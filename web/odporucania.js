/* =====================================================================
   ODPORÚČANIA TALIRY – web sa sám naučí, čo človeka zaujíma
   ---------------------------------------------------------------------
   Vysvetlenie bežnou rečou a návod na zapojenie: docs/algoritmus.md
   Učí sa z toho, čo človek robí (preklik, wishlist, detail, hľadanie,
   filter). Všetko ostáva v jeho prehliadači, na server nejde nič.
   Potrebuje poradie.js (TaliraPoradie): to boduje samotné zľavy a strieda
   e-shopy a kategórie. Tu sa iba vyberá, KTORÉ zľavy idú do každej desiatky.

   Ukladá sa až po súhlase: existujúci uložený profil = človek súhlasil.
   const odp = TaliraOdporucania.preUcet(idUctu);   // číta uložený profil, bez súhlasu len pamäť stránky
   odp.zapamataj();                                // po súhlase
   odp.nastavVybrane({ kategorie, znacky });       // výslovný výber z účtu
   odp.zaznamenaj('preklik' | 'wishlist' | 'detail', zlava);
   odp.zaznamenaj('hladanie', { text, vysledky });
   odp.zaznamenaj('filter', { kat, pod, znacka, eshop, vysledky });
   odp.zorad(zlavy, nastavenie);                   // nastavenie ako pri TaliraPoradie.zorad
   Pri zmene kritérií uprav aj okno „Ako zoraďujeme zľavy“ v index.html.
   ===================================================================== */
(function () {
    // ---------------- VŠETKY VÁHY A HRANICE SÚ TU ----------------
    const VAHY = {
        // čo človek urobil → koľko bodov záujmu to znamená
        signal: { preklik: 5, wishlist: 4, detail: 2, hladanie: 1.5, filter: 1, nezaujima: -3 },
        maxProdukt: 6,        // jeden produkt nikdy neprinesie viac bodov, ani keď ho človek otvára dookola
        polcas: 21,           // po toľkých dňoch má signál polovičnú silu
        zabudni: 90,          // po toľkých dňoch sa signál zmaže
        // kedy záujem začne platiť (jeden náhodný klik nestačí)
        minBody: 3, minZdroje: 2,
        odmietnute: -5,       // značka alebo podkategória s takýmto súčtom ide na koniec
        // zloženie každej desiatky kariet
        // Koľko z nich je pri istom profile z tém človeka: začiatok je celý jeho, potom ich pomaly ubúda.
        // Od 11. desiatky ďalej platí najmenejMojich.
        davka: 10, mojich: [10, 10, 9, 8, 8, 7, 6, 5, 4, 3], najmenejMojich: 2,
        plnaIstota: 25,       // pri toľkých bodoch si je profil istý; dovtedy je mojich kariet menej
        strop: { znacka: 3, _pod: 4 },   // najviac kariet jednej značky / podkategórie v desiatke
        // koľko bodov pridá zhoda pri výbere kariet (samotná zľava má v poradie.js najviac okolo 8,7)
        zhoda: { znacka: 3, pod: 3, cena: 1, pohlavie: 1, eshop: 0.5 },
        vybrane: 10,          // výslovne vybraný záujem má aspoň toľko, a vždy aspoň ako najsilnejší naučený
    };
    const MAX_SIGNALOV = 200, MAX_SKRYTYCH = 500, OSOBNYCH = 480;   // osobných je prvých 480 kariet (20 stránok)

    // ---------------- CITLIVÉ VECI: z týchto produktov sa neučíme nič ----------------
    const CITLIVE_KAT = new Set(['zdravie', 'deti']);
    const CITLIVE_POD = new Set(['dámska hygiena', 'detská výživa', 'detská kozmetika', 'prebaľovanie']);
    const CITLIVE_ESHOPY = /pilulka|dr\.? ?max|lekáreň/i;       // lekáreň si ako obľúbený e-shop nezapamätáme
    const CITLIVE_SLOVA = new RegExp(['tehot', 'materst', 'dojc', 'kojen', 'babat', 'plodnost', 'ovulac', 'antikoncep', 'kondom', 'prezervat', 'lubrik',
        'erotic', 'vibrator', 'menstru', 'tampon', 'slipov', 'inkontin', 'hemoroid', 'potenci', 'prostat', 'menopauz', 'chudnut', 'obezit', 'diabet',
        'glukomer', 'tlakomer', 'cholesterol', 'akne', 'ekzem', 'atopi', 'psoria', 'vypadavan', 'depresi', 'alergi', 'fajcen', 'nikotin',
        'bibli', 'ruzenec', 'modlit', 'koran'].map(s => '\\b' + s).join('|'));

    const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const slova = s => ` ${norm(s).replace(/[^a-z0-9]+/g, ' ').trim()} `;
    const kluc = s => slova(s).trim();
    const velke = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';

    const jeCitlive = z => CITLIVE_KAT.has(z._kat) || CITLIVE_POD.has(z._pod) || z.pohlavie === 'deti'
        || CITLIVE_SLOVA.test(norm(z.produkt));

    // Hodnota, ktorú má väčšina produktov (aspoň 60 %), inak ''
    function vacsina(zlavy, pole) {
        const m = new Map();
        for (const z of zlavy) if (z[pole]) m.set(z[pole], (m.get(z[pole]) || 0) + 1);
        for (const [h, n] of m) if (n >= zlavy.length * 0.6) return h;
        return '';
    }

    function vytvor({ kto = '', ulozisko, teraz = () => new Date() } = {}) {
        const KLUC = 'talira_zaujmy' + (kto ? '_' + kto : '');   // dvaja ľudia pri jednom počítači majú každý svoj profil
        if (ulozisko === undefined) { try { ulozisko = window.localStorage; } catch (e) { ulozisko = null; } }
        const dnesok = () => { const d = teraz(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 6e4) / 864e5); };

        // ---------------- PAMÄŤ ----------------
        // s = signály [{ t typ, d deň, id?, k kategória, p podkategória, z značka, e e-shop, c cena, h pre koho }]
        // x = skryté produkty { id: deň }, vyp = učenie je vypnuté. Hľadaný text sa neukladá nikdy.
        const prazdne = () => ({ v: 1, s: [], x: {}, vyp: false });
        let pamat = prazdne();   // záloha, keď prehliadač ukladanie nedovolí
        let bolUlozeny = false;
        function nacitaj() {
            let d = pamat;
            try {
                const t = ulozisko && ulozisko.getItem(KLUC);
                if (t) { bolUlozeny = true; d = JSON.parse(t); }
                else if (ulozisko && bolUlozeny) {   // zmazané v inej karte = koniec súhlasu, nič sa nesmie znova uložiť
                    ulozisko = null; bolUlozeny = false; pamat = d = prazdne();
                }
            } catch (e) { /* poškodené alebo zakázané úložisko */ }
            if (!d || d.v !== 1 || !Array.isArray(d.s) || !d.x || typeof d.x !== 'object') d = prazdne();
            const den = dnesok(), plati = n => Number.isFinite(n) && den - n <= VAHY.zabudni;
            return { v: 1, vyp: !!d.vyp, s: d.s.filter(o => o && VAHY.signal[o.t] && plati(o.d)),
                x: Object.fromEntries(Object.entries(d.x).filter(([, n]) => plati(n))) };
        }
        function uloz(d) {
            d.s = d.s.slice(-MAX_SIGNALOV);
            const x = Object.entries(d.x);
            if (x.length > MAX_SKRYTYCH) d.x = Object.fromEntries(x.sort((a, b) => a[1] - b[1]).slice(-MAX_SKRYTYCH));
            pamat = d;
            try {
                if (!ulozisko) return;
                ulozisko.setItem(KLUC, JSON.stringify(d));
                bolUlozeny = true;
            } catch (e) { /* ostane aspoň do zatvorenia stránky */ }
        }

        // S ulozisko: null sa web učí len do zatvorenia stránky a v zariadení nič nenechá.
        // Po súhlase človeka zapamataj() prenesie doterajšie signály do prehliadača.
        function zapamataj(kam = window.localStorage) {
            const teraz = nacitaj();
            ulozisko = kam; bolUlozeny = false;
            skus(() => window.localStorage.removeItem(KLUC_NEPYTAT));   // súhlas ruší skoršie odmietnutie
            let stare = null;
            try { stare = kam.getItem(KLUC); } catch (e) { /* nič */ }
            if (!stare) return uloz(teraz);
            const d = nacitaj(), rovnaky = (a, b) => a.t === b.t && (a.id != null ? a.id === b.id : JSON.stringify(a) === JSON.stringify(b));
            if (!d.vyp) d.s = d.s.filter(o => !teraz.s.some(n => rovnaky(n, o))).concat(teraz.s);
            Object.assign(d.x, teraz.x);
            uloz(d);
        }

        // ---------------- UČENIE ----------------
        function zaznamenaj(typ, co) {
            if (!VAHY.signal[typ] || !co) return false;
            const d = nacitaj();
            if (d.vyp) return false;
            const den = dnesok(), o = { t: typ, d: den };
            const pridaj = (k, h) => { if (h !== undefined && h !== null && h !== '') o[k] = h; };
            if (typ === 'hladanie' || typ === 'filter') {
                // Neukladáme text, iba tému, ku ktorej patrí väčšina nájdených zliav
                const v = co.vysledky || [];
                if (CITLIVE_SLOVA.test(norm(co.text)) || CITLIVE_KAT.has(co.kat) || CITLIVE_POD.has(co.pod) || co.pohlavie === 'deti') return false;
                if (v.filter(jeCitlive).length * 2 > v.length) return false;
                if (!v.length && !co.kat) return false;   // bez výsledkov nevieme overiť, či nejde o citlivú vec
                pridaj('k', co.kat || vacsina(v, '_kat'));
                pridaj('p', co.pod || (typ === 'hladanie' ? vacsina(v, '_pod') : ''));
                pridaj('z', co.znacka || (typ === 'hladanie' ? vacsina(v, 'znacka') : ''));
                if (typ === 'filter') pridaj('e', CITLIVE_ESHOPY.test(co.eshop || '') ? '' : co.eshop);
                if (o.k === 'ostatné') delete o.k;
                if (!o.k && !o.z && !o.e) return false;
                // to isté hľadanie či filter sa za deň počíta raz
                const tema = x => [x.t, x.k, x.p, x.z, x.e].join('|');
                d.s = d.s.filter(x => !(x.d === den && tema(x) === tema(o)));
            } else {
                if (co.id === undefined || co.id === null || jeCitlive(co)) return false;
                o.id = co.id;
                pridaj('k', co._kat === 'ostatné' ? '' : co._kat);
                pridaj('p', co._pod);
                pridaj('z', co.znacka);
                pridaj('e', CITLIVE_ESHOPY.test(co.eshop || '') ? '' : co.eshop);
                pridaj('h', co.pohlavie);
                pridaj('c', Number(co.nova_cena) > 0 ? Math.round(Number(co.nova_cena)) : '');
                d.s = d.s.filter(x => !(x.t === typ && x.id === co.id));   // ten istý produkt len raz, s novším dátumom
            }
            d.s.push(o);
            uloz(d);
            return true;
        }
        // Zľava odobratá z wishlistu už nie je dôkaz záujmu
        function odober(typ, zlava) {
            const d = nacitaj();
            d.s = d.s.filter(x => !(x.t === typ && x.id === zlava.id));
            uloz(d);
        }
        // „Toto ma nezaujíma“: produkt zmizne hneď; značka a podkategória klesnú, kategória nie
        function nezaujimaMa(z) {
            zaznamenaj('nezaujima', z);
            const d = nacitaj();
            [z, ...(z._farby || []), ...(z._ine || [])].forEach(o => { if (o && o.id != null) d.x[o.id] = dnesok(); });
            uloz(d);
        }
        function vratSpat(z) {
            const d = nacitaj();
            [z, ...(z._farby || []), ...(z._ine || [])].forEach(o => { delete d.x[o.id]; });
            d.s = d.s.filter(x => !(x.t === 'nezaujima' && x.id === z.id));
            uloz(d);
        }

        // ---------------- PROFIL ----------------
        let vybrane = { kategorie: new Set(), znacky: [] };
        function nastavVybrane({ kategorie = [], znacky = [] } = {}) {
            vybrane = { kategorie: new Set(kategorie), znacky: [...znacky].map(slova).filter(z => z.trim()) };
            obnov();
        }

        function vypocitaj() {
            const d = nacitaj(), den = dnesok();
            const sila = o => VAHY.signal[o.t] * Math.pow(0.5, Math.max(0, den - o.d) / VAHY.polcas);
            const spolu = new Map();   // produkt → súčet kladných bodov (kvôli stropu maxProdukt)
            d.s.forEach(o => { if (o.id != null && sila(o) > 0) spolu.set(o.id, (spolu.get(o.id) || 0) + sila(o)); });
            const temy = { k: new Map(), p: new Map(), z: new Map(), e: new Map(), h: new Map() }, ceny = new Map();
            let body = 0;
            d.s.forEach((o, i) => {
                let b = sila(o);
                if (b > 0 && o.id != null) b *= Math.min(1, VAHY.maxProdukt / spolu.get(o.id));
                if (b > 0) body += b;
                const zdroj = o.id != null ? 'p' + o.id : 'i' + i;
                const pridaj = (druh, h, nazov) => {
                    if (!h) return;
                    const t = temy[druh].get(h) || { nazov, body: 0, zdroje: new Set() };
                    t.body += b;
                    if (b > 0) { t.zdroje.add(zdroj); t.nazov = nazov; }
                    temy[druh].set(h, t);
                };
                pridaj('z', kluc(o.z), o.z);
                pridaj('p', o.p && o.k ? o.k + '|' + o.p : '', o.p);
                if (o.t === 'nezaujima') return;   // kvôli jednému produktu netrestáme celú kategóriu ani e-shop
                pridaj('k', o.k, o.k);
                pridaj('e', o.e, o.e);
                pridaj('h', o.h, o.h);
                if (o.c && o.k) { if (!ceny.has(o.k)) ceny.set(o.k, new Map()); ceny.get(o.k).set(o.id, { c: o.c, b }); }
            });
            const plati = m => new Map([...m].filter(([, t]) => t.body >= VAHY.minBody && t.zdroje.size >= VAHY.minZdroje).sort((a, b) => b[1].body - a[1].body));
            const nechce = m => new Set([...m].filter(([, t]) => t.body <= VAHY.odmietnute).map(([h]) => h));
            // Cenová hladina kategórie: cena „v strede“ aspoň troch produktov
            const stred = new Map();
            ceny.forEach((m, k) => {
                const p = [...m.values()].sort((a, b) => a.c - b.c);
                if (p.length < 3) return;
                let zvysok = p.reduce((a, x) => a + x.b, 0) / 2;
                stred.set(k, (p.find(x => (zvysok -= x.b) <= 0) || p[p.length - 1]).c);
            });
            // Pre koho sú produkty: až od 4 produktov a pri jasnej prevahe (ľudia nakupujú aj pre iných)
            const h = [...temy.h].sort((a, b) => b[1].body - a[1].body)[0];
            const hSpolu = [...temy.h.values()].reduce((a, t) => a + t.body, 0);
            const pohlavie = h && h[0] !== 'unisex' && h[1].zdroje.size >= 4 && h[1].body / hSpolu >= 0.75 ? h[0] : '';
            const znacky = plati(temy.z), pod = plati(temy.p), kat = plati(temy.k);
            const maTemu = vybrane.kategorie.size || vybrane.znacky.length ? 'vybrane' : kat.size || znacky.size ? 'naucene' : '';
            return { kat, pod, znacky, eshopy: plati(temy.e), ceny: stred, pohlavie, vybrane,
                nechceZnacky: nechce(temy.z), nechcePod: nechce(temy.p), skryte: d.x, signalov: d.s.length, vypnute: d.vyp,
                istota: maTemu === 'vybrane' ? 1 : maTemu ? Math.min(1, body / VAHY.plnaIstota) : 0 };
        }

        // Poradie používa odfotený profil, aby sa karty pod rukami nepreskupovali.
        // obnov() treba zavolať, keď človek zmení filter alebo zoradenie. Vráti novú fotku;
        // so starou fotkou (návrat tlačidlom „späť“) dá presne to poradie, ktoré človek videl.
        let foto = null;
        const profil = () => foto || (foto = vypocitaj());
        function obnov(stara) { foto = stara || null; return profil(); }
        const jeSkryta = z => z.id in nacitaj().x;

        // ---------------- BODOVANIE JEDNEJ ZĽAVY ----------------
        const nazvy = new WeakMap();   // produkt → názov a značka upravené na porovnávanie, citlivosť
        function text(z) {
            let t = nazvy.get(z);
            if (!t) nazvy.set(z, t = { produkt: slova(z.produkt), znacka: kluc(z.znacka), citlive: jeCitlive(z) });
            return t;
        }
        function posud(z, p) {
            const t = text(z), citlive = t.citlive;
            const mojaZnacka = p.vybrane.znacky.find(b => t.produkt.includes(b) || ` ${t.znacka} `.includes(b));
            const mojaKat = p.vybrane.kategorie.has(z._kat);
            const znacka = !citlive && p.znacky.get(t.znacka), kat = !citlive && p.kat.get(z._kat);
            const pod = !citlive && p.pod.get(z._kat + '|' + z._pod);
            const nechce = !mojaZnacka && (p.nechceZnacky.has(t.znacka) || p.nechcePod.has(z._kat + '|' + z._pod));
            return { mojaZnacka, mojaKat, znacka, kat, pod, nechce,
                // téma, do ktorej zľava patrí; '' = mimo profilu
                tema: nechce ? '' : mojaZnacka ? 'v' + mojaZnacka : mojaKat || kat ? 'k' + z._kat : znacka ? 'z' + t.znacka : '' };
        }
        function zhoda(z, n, p) {
            const V = VAHY.zhoda, naj = m => m.values().next().value.body;   // mapy sú zoradené, prvá téma je najsilnejšia
            let b = 0;
            if (n.mojaZnacka) b += V.znacka; else if (n.znacka) b += V.znacka * n.znacka.body / naj(p.znacky);
            if (n.pod) {
                let max = 0;
                p.pod.forEach((t, k) => { if (k.startsWith(z._kat + '|')) max = Math.max(max, t.body); });
                b += V.pod * n.pod.body / max;
            }
            const stred = p.ceny.get(z._kat), cena = Number(z.nova_cena);
            if (stred && cena > 0) b += V.cena * Math.max(0, 1 - Math.abs(Math.log2(cena / stred)) / 2);   // 4× drahšie či lacnejšie = 0
            if (p.pohlavie && z.pohlavie) b += z.pohlavie === p.pohlavie || z.pohlavie === 'unisex' ? V.pohlavie : -V.pohlavie;
            const eshop = p.eshopy.get(z.eshop);
            if (eshop) b += V.eshop * eshop.body / naj(p.eshopy);
            return b;
        }

        // ---------------- PORADIE ----------------
        // Každú desiatku kariet poskladáme takto: časť z tém človeka (podľa toho, ako silné sú; na začiatku
        // najviac, postupne menej – VAHY.mojich), zvyšok z dnešného poradia mimo jeho tém. Zoradenie a striedanie v oboch častiach robí TaliraPoradie.
        function zorad(zlavy, nastavenie) {
            const p = profil(), skryte = nacitaj().x;
            // skryté pred odfotením sa do desiatok nerátajú; práve skrytá iba vypadne a ostatné sa nepohnú
            const vidno = Object.keys(p.skryte).length ? zlavy.filter(z => !(z.id in p.skryte)) : zlavy;
            const r = poskladaj(vidno, nastavenie, p);
            return Object.keys(skryte).some(id => !(id in p.skryte)) ? r.filter(z => !(z.id in skryte)) : r;
        }
        function poskladaj(vidno, nastavenie, p) {
            const P = window.TaliraPoradie;
            if (!p.istota && !p.nechceZnacky.size && !p.nechcePod.size) return P.zorad(vidno, nastavenie);   // nový človek = dnešné poradie

            const temy = new Map(), ine = [], nakoniec = [], bezObrazka = [];
            for (const z of vidno) {
                const n = posud(z, p);
                if (n.nechce) { nakoniec.push(z); continue; }
                if (!n.tema) { ine.push(z); continue; }
                if (!String(z.obrazok_url || '').trim()) { bezObrazka.push(z); continue; }
                if (!temy.has(n.tema)) temy.set(n.tema, { zlavy: [], ostava: 0, ma: 0, vaha: 0, vlastnaZnacka: !!n.mojaZnacka, n });
                temy.get(n.tema).zlavy.push({ z, b: P.body(z, nastavenie) + zhoda(z, n, p) });
            }
            const koniec = [...bezObrazka, ...P.zorad(nakoniec, nastavenie)];
            const mimo = P.zorad(ine, nastavenie);
            if (!temy.size) return mimo.concat(koniec);

            const najsilnejsi = Math.max(VAHY.vybrane, ...[...p.kat.values(), ...p.znacky.values()].map(t => t.body));
            temy.forEach(t => {
                // kôpky značka + podkategória, v každej je navrchu najlepšia zľava
                const kopky = new Map();
                t.zlavy.sort((a, b) => b.b - a.b).forEach(o => {
                    const zn = o.z.znacka ? 'z' + text(o.z).znacka : '', pod = o.z._pod ? 'p' + o.z._kat + '|' + o.z._pod : '', k = zn + '|' + pod;
                    if (!kopky.has(k)) kopky.set(k, { zn, pod, o: [], i: 0 });
                    kopky.get(k).o.push(o);
                });
                t.kopky = [...kopky.values()]; t.ostava = t.zlavy.length;
                const { mojaZnacka, mojaKat, kat, znacka } = t.n;
                t.vybrana = mojaZnacka || mojaKat ? 1 : 0;   // pri rovnosti má výslovný výber prednosť
                t.vaha = mojaZnacka ? najsilnejsi : (mojaKat ? najsilnejsi : 0) + (kat ? kat.body : mojaKat ? 0 : znacka.body);
            });
            const mojich = i => Math.max(VAHY.najmenejMojich, Math.round((VAHY.mojich[i] || 0) * p.istota));
            const von = [], rady = [...temy.values()];
            let im = 0;
            while (von.length < OSOBNYCH) {
                const desiatka = [], pocty = new Map();
                const plna = (h, strop) => h && (pocty.get(h) || 0) >= strop;
                // Najlepšia zľava témy, ktorá nepresiahne stropy. Keď taká nie je, stačí strop značky;
                // s hocico = true vezme najlepšiu bez ohľadu na stropy.
                const najdi = (t, hocico) => {
                    let naj = null, znackaOk = null;
                    const lepsia = (k, x) => !x || k.o[k.i].b > x.o[x.i].b;
                    for (const k of t.kopky) {
                        if (k.i >= k.o.length || !hocico && !t.vlastnaZnacka && plna(k.zn, VAHY.strop.znacka)) continue;
                        if (lepsia(k, znackaOk)) znackaOk = k;
                        if (!plna(k.pod, VAHY.strop._pod) && lepsia(k, naj)) naj = k;
                    }
                    return hocico ? znackaOk : naj || znackaOk;
                };
                const vezmi = (t, k) => {
                    for (const h of [k.zn, k.pod]) if (h) pocty.set(h, (pocty.get(h) || 0) + 1);
                    t.ma++; t.ostava--; desiatka.push(k.o[k.i++].z);
                };
                // na rade je téma, ktorá má oproti svojej sile najmenej kariet
                const vPoradi = () => rady.filter(t => t.ostava).sort((a, b) => b.vaha / (b.ma + 1) - a.vaha / (a.ma + 1) || b.vybrana - a.vybrana);
                const pridajMoju = () => {
                    const poradie = vPoradi();
                    for (const t of poradie) { const k = najdi(t); if (k) { vezmi(t, k); return true; } }
                    if (poradie.length) vezmi(poradie[0], najdi(poradie[0], true));   // nič pestrejšie nezostalo
                    return poradie.length > 0;
                };
                const kolko = mojich(von.length / VAHY.davka);
                while (desiatka.length < kolko && pridajMoju());
                const cudzie = mimo.slice(im, im + VAHY.davka - desiatka.length);
                im += cudzie.length;
                while (desiatka.length + cudzie.length < VAHY.davka && pridajMoju());   // mimo už nič nie je: doplníme z tém človeka
                if (!desiatka.length && !cudzie.length) break;
                // Karty mimo profilu (už prestriedané) vložíme rovnomerne: pri dvoch sú na 5. a 10. mieste, zoznam nikdy neotvárajú
                const moje = P.zorad(desiatka, nastavenie), spolu = moje.length + cudzie.length;
                for (let i = 1, c = 0; i <= spolu; i++) {
                    if (c < cudzie.length && Math.ceil((c + 1) * spolu / cudzie.length) <= i) von.push(cudzie[c++]);
                    else von.push(moje.shift());
                }
            }
            // ďalej už bežné poradie, aby sa zvyšné zľavy z tém človeka nenahrnuli naraz
            const zvysok = rady.flatMap(t => t.kopky.flatMap(k => k.o.slice(k.i).map(o => o.z)));
            return von.concat(P.zorad(zvysok.concat(mimo.slice(im)), nastavenie), koniec);
        }

        // Krátky dôvod; '' = zľava je mimo profilu alebo profil ešte nie je.
        // lenPresny = true (na kartu): iba naučená značka alebo podkategória, aby sa neopakovalo to isté na každej karte
        function dovod(z, lenPresny = false) {
            const n = posud(z, profil());
            const kat = () => { const K = window.TaliraKategorie; return K ? K.nazov(z._kat) : velke(z._kat); };
            if (!n.tema || lenPresny && (n.mojaZnacka || !n.znacka && !n.pod)) return '';
            if (n.mojaZnacka) return `${z.znacka || 'Túto značku'} máš medzi obľúbenými`;
            if (n.znacka) return `Lebo pozeráš ${n.znacka.nazov}`;
            if (n.pod) return `Často pozeráš: ${z._kat === 'parfémy' ? z._pod + ' parfémy' : z._pod}`;
            if (n.mojaKat) return `${kat()} máš medzi obľúbenými`;
            return `Často pozeráš: ${kat()}`;
        }

        // ---------------- ČO O MNE TALIRA VIE ----------------
        // Všetko, čo sa z profilu používa, v podobe na zobrazenie
        function zobraz() {
            const p = vypocitaj(), zoz = m => [...m.values()].map(t => ({ nazov: t.nazov, body: Math.round(t.body * 10) / 10 }));
            return { ucenie: !p.vypnute, istota: Math.round(p.istota * 100), signalov: p.signalov, skrytych: Object.keys(p.skryte).length,
                vybraneKategorie: [...p.vybrane.kategorie], vybraneZnacky: p.vybrane.znacky.map(z => z.trim()),
                kategorie: zoz(p.kat), znacky: zoz(p.znacky),
                podkategorie: [...p.pod].map(([k, t]) => ({ kategoria: k.split('|')[0], nazov: t.nazov, body: Math.round(t.body * 10) / 10 })),
                eshopy: zoz(p.eshopy), ceny: [...p.ceny].map(([kategoria, cena]) => ({ kategoria, cena })), preKoho: p.pohlavie,
                nechce: [...p.nechceZnacky, ...[...p.nechcePod].map(k => k.split('|')[1])] };
        }
        // zabudni('kategoria' | 'podkategoria' | 'znacka' | 'eshop' | 'preKoho' | 'cena', hodnota)
        function zabudni(co, hodnota) {
            const pole = { kategoria: 'k', podkategoria: 'p', znacka: 'z', eshop: 'e', preKoho: 'h', cena: 'c' }[co];
            if (!pole) return;
            const d = nacitaj();
            d.s.forEach(o => {
                if (pole === 'c' ? o.k !== hodnota : kluc(o[pole]) !== kluc(hodnota)) return;
                delete o[pole];
                if (pole === 'k') { delete o.p; delete o.c; }
            });
            d.s = d.s.filter(o => o.k || o.z || o.e);
            uloz(d); obnov();
        }
        // Vymaže všetko a prestane ukladať, kým človek znova nesúhlasí (zapamataj)
        function vymaz() {
            pamat = prazdne(); bolUlozeny = false;
            try { if (ulozisko) ulozisko.removeItem(KLUC); } catch (e) { /* nič */ }
            ulozisko = null;
            obnov();
        }
        // Vypnutie zároveň zmaže, čo sa web naučil; skryté produkty a výslovný výber ostanú
        function nastavUcenie(zapnute) {
            const d = nacitaj();
            d.vyp = !zapnute;
            if (d.vyp) d.s = [];
            uloz(d); obnov();
        }

        // Záznamy staršie ako 90 dní nielen nepoužijeme, ale aj zmažeme z prehliadača
        if (ulozisko) { const d = nacitaj(); if (bolUlozeny) uloz(d); }

        return { zapamataj, zaznamenaj, odober, nezaujimaMa, vratSpat, jeSkryta, nastavVybrane, obnov, zorad, dovod, zobraz, zabudni, vymaz, nastavUcenie };
    }

    // ---------------- SÚHLAS S PAMÄTANÍM ----------------
    // Súhlas = uložený profil účtu existuje. Pri odmietnutí si prehliadač uloží iba dátum, dokedy sa nepýtať
    // (bez účtu a bez záujmov), inak by sa otázka vracala pri každom otvorení. Po termíne sa zmaže.
    const KLUC_NEPYTAT = 'talira_zaujmy_nepytat', NEPYTAT_DNI = 90;
    const skus = f => { try { return f(); } catch (e) { return null; } };
    const suhlasil = kto => !!skus(() => window.localStorage.getItem('talira_zaujmy_' + kto));
    const preUcet = kto => vytvor(suhlasil(kto) ? { kto } : { kto, ulozisko: null });
    const nepytat = () => skus(() => window.localStorage.setItem(KLUC_NEPYTAT, new Date(Date.now() + NEPYTAT_DNI * 864e5).toISOString().slice(0, 10)));
    const smiemSaPytat = kto => {
        const doKedy = skus(() => window.localStorage.getItem(KLUC_NEPYTAT));
        if (doKedy && doKedy > new Date().toISOString().slice(0, 10)) return false;
        if (doKedy) skus(() => window.localStorage.removeItem(KLUC_NEPYTAT));
        return !suhlasil(kto);
    };

    window.TaliraOdporucania = { vytvor, preUcet, suhlasil, smiemSaPytat, nepytat, VAHY, jeCitlive };
})();
