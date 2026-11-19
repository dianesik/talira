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
        // deti
        'bábiky': 'hračky',
        'technológia': 'hračky',
    };

    /* podkategórie, ktoré nič nespresňujú (rovnaké ako kategória) – nezobrazujú sa */
    const PODKAT_SKIP = new Set(['parfémy', 'eau de cologne', 'vlasová kozmetika', 'kozmetika']);

    /* podkategórie, o ktorých vieme – čokoľvek iné admin nahlási ako nové */
    const ZNAME_PODKATEGORIE = {
        'pleť': ['čistenie a odlíčenie', 'opaľovanie', 'pleťové krémy', 'pleťové masky', 'séra a oleje'],
        'líčenie': ['make-up a púdre', 'nechty', 'očné tiene', 'riasenky', 'rúže a lesky', 'tvárenky a bronzery'],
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

    window.TaliraKategorie = { HLAVNE, ZNAME_PODKATEGORIE, hlavna, nazov, podkat, skontroluj, pripojPanel };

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
})();
