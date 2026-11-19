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

    /* rôzne názvy tej istej podkategórie -> jeden názov */
    const PODKAT_ZLUCENIE = {
        'dámske parfémy': 'dámske', 'dámske vône': 'dámske',
        'pánske parfémy': 'pánske', 'pánske vône': 'pánske',
        'unisex parfémy': 'unisex', 'unisex vône': 'unisex',
        'stylingové produkty': 'styling',
        'maska na tvár': 'pleťové masky',
    };

    /* podkategórie, ktoré nič nespresňujú (rovnaké ako kategória) – nezobrazujú sa */
    const PODKAT_SKIP = new Set(['parfémy', 'eau de cologne', 'vlasová kozmetika', 'kozmetika']);

    /* podkategórie, o ktorých vieme – čokoľvek iné admin nahlási ako nové */
    const ZNAME_PODKATEGORIE = {
        'pleť': ['čistenie a odlíčenie', 'čistiaca kozmetika', 'hydratácia', 'opaľovanie', 'pleťové krémy', 'pleťové masky', 'séra a oleje', 'sérum'],
        'líčenie': ['bronzer a tvárenka', 'foundation a bázy', 'lak na nechty', 'nadácie a pudre', 'nechty', 'očné tiene', 'púder a korektor', 'riasenky a mihalnice', 'rúže a lesky'],
        'vlasy': ['kondicionéry', 'masky a kúry', 'olejčeky na vlasy', 'sérum', 'styling', 'šampóny', 'vlasové masky a séra', 'vlasové séra'],
        'parfémy': ['dámske', 'pánske', 'unisex'],
        'telo': ['peelingy', 'telové mlieko a krémy'],
        'hygiena': [],
        'zdravie': ['doplnky stravy'],
        'deti': ['bábiky', 'prebaľovanie', 'technológia'],
        'móda': [],
        'šport': ['fitness a posilňovanie'],
        'domácnosť': [],
        'technika': ['foto a gadgety', 'kancelária a ergonómia', 'klávesnice', 'myši', 'slúchadlá a audio'],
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
            return `<button type="button" class="kat-panel-polozka${akt ? ' aktivna' : ''}" ${attr}>${esc(text)}<span class="kat-panel-pocet">${pocet}</span></button>`;
        }

        function vykresli(kat) {
            const o = obsah(kat), s = m.stav();
            const vKat = s.kategoria === kat;
            let html = `<div class="kat-panel-obal"><div class="kat-panel-hlava"><span class="kat-panel-nazov">${esc(nazov(kat))}</span>`
                + `<button type="button" class="kat-panel-vsetko" data-kat="${esc(kat)}">Zobraziť všetko <span class="kat-panel-pocet">${o.spolu}</span> →</button></div>`;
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
        window.addEventListener('resize', () => { if (!panel.hidden) poloha(); });

        return { maObsah, zavri };
    }

    function esc(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    window.TaliraKategorie = { HLAVNE, ZNAME_PODKATEGORIE, hlavna, nazov, podkat, skontroluj, pripojPanel };
})();
