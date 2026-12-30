/* =====================================================================
   PORADIE „ODPORÚČANÉ“ – ktoré zľavy idú hore
   ---------------------------------------------------------------------
   Prečo takto: docs/psychologia-nakupovania.md, bod 1.
   Karta dostane body za výšku zľavy, ušetrené eurá, čerstvosť a známu
   značku; malá denná obmena mieša podobne dobré zľavy. Potom sa karty
   striedajú, aby za sebou nebolo priveľa z jedného e-shopu, kategórie
   či značky. Za poradie nikto neplatí.
   Pri zmene kritérií uprav aj vysvetlenie otvorPoradie() v index.js
   (zákon 108/2024 žiada, aby hlavné kritériá boli zverejnené).
   ===================================================================== */
(function () {
    const VAHY = { zlava: 2.5, usetris: 2, nove: 1.5, znacka: 1.5, obmena: 1.2 };
    const BEZ_OBRAZKA = 1000;        // vždy až za kartami s obrázkom
    const MAX_ZA_SEBOU = 2;          // najviac 2 karty po sebe z jedného e-shopu alebo kategórie
    const PRESTRIEDAJ = 480;         // prvých 20 stránok; ďalej už stačia body
    const OKNO = 8;                  // koľko posledných kariet ovplyvňuje striedanie

    const medzi01 = n => Math.min(1, Math.max(0, n));

    // Stále rovnaké číslo 0–1 pre produkt a deň (poradie sa počas dňa nemení)
    function nahoda(id, den) {
        let h = 2166136261;
        for (const c of `${den}|${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
        h = Math.imul(h ^ (h >>> 15), 2246822507);
        h = Math.imul(h ^ (h >>> 13), 3266489909);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }

    // z.nova_cena, z.povodna_cena, z.zlavnene_percento, z.created_at, z.obrazok_url
    // istaUspora = false: ušetrené eurá nevieme (varianty) → stredná hodnota
    // odporucana = true: zľava je z odporúčanej ceny výrobcu, nie zo skutočnej → za percentá ani eurá nič
    function body(z, { den, znamaZnacka = () => false, istaUspora = () => true, odporucana = () => false }) {
        const rrp = odporucana(z);
        const zlava = rrp ? 0 : medzi01(((Number(z.zlavnene_percento) || 0) - 40) / 30);   // 40 % = 0, 70 % a viac = 1
        const usetris = Math.max(0, (Number(z.povodna_cena) || 0) - (Number(z.nova_cena) || 0));
        const eura = rrp ? 0 : istaUspora(z) ? medzi01(Math.log1p(usetris) / Math.log1p(200)) : 0.5;   // 200 € a viac = 1
        const dni = (Date.parse(den) - Date.parse(z.created_at)) / 864e5;
        const nove = Number.isFinite(dni) ? medzi01(1 - dni / 14) : 0;
        return VAHY.zlava * zlava + VAHY.usetris * eura + VAHY.nove * nove
            + (znamaZnacka(z) ? VAHY.znacka : 0) + VAHY.obmena * nahoda(z.id, den)
            - (String(z.obrazok_url || '').trim() ? 0 : BEZ_OBRAZKA);
    }

    function prestriedaj(zoradene) {
        // Zásobníky e-shop + kategória + značka; vždy porovnávame len ich najlepšiu kartu
        const zas = new Map();
        zoradene.forEach(x => {
            const k = [x.z.eshop, x.z._kat, x.z.znacka].join('|');
            if (!zas.has(k)) zas.set(k, []);
            zas.get(k).push(x);
        });
        const rady = [...zas.values()].map(r => ({ r, i: 0 }));
        const von = [], pouzite = new Set();
        const vOkne = { _kat: new Map(), eshop: new Map(), znacka: new Map() };   // počty v posledných OKNO kartách
        const pocet = (pole, h) => vOkne[pole].get(h) || 0;
        const zmen = (x, o) => { for (const pole in vOkne) vOkne[pole].set(x.z[pole], pocet(pole, x.z[pole]) + o); };
        while (von.length < PRESTRIEDAJ && von.length < zoradene.length) {
            // kategória a e-shop, ktoré už majú MAX_ZA_SEBOU kariet po sebe (inak null)
            const koniec = von.slice(-MAX_ZA_SEBOU);
            const plno = pole => koniec.length === MAX_ZA_SEBOU && koniec.every(o => o.z[pole] === koniec[0].z[pole]) ? koniec[0].z[pole] : null;
            const plnaKat = plno('_kat'), plnyEshop = plno('eshop');
            let naj = null, najBody = -Infinity;
            for (const rad of rady) {
                const x = rad.r[rad.i];
                if (!x || x.b <= najBody) continue;   // zrážky body len znižujú, takže už nevyhrá
                const b = x.b - 0.25 * pocet('_kat', x.z._kat) - 0.25 * pocet('eshop', x.z.eshop)
                    - (x.z.znacka ? 0.8 * pocet('znacka', x.z.znacka) : 0)
                    - (plnaKat !== null && x.z._kat === plnaKat ? 100 : 0) - (plnyEshop !== null && x.z.eshop === plnyEshop ? 100 : 0);
                if (b > najBody) { najBody = b; naj = rad; }
            }
            const x = naj.r[naj.i++];
            von.push(x); pouzite.add(x); zmen(x, 1);
            if (von.length > OKNO) zmen(von[von.length - 1 - OKNO], -1);
        }
        return von.concat(zoradene.filter(x => !pouzite.has(x)));
    }

    // Vráti nové pole; vstup nemení. nastavenie: { den: 'RRRR-MM-DD', znamaZnacka, istaUspora, odporucana }
    function zorad(zlavy, nastavenie) {
        const s = zlavy.map(z => ({ z, b: body(z, nastavenie) })).sort((a, b) => b.b - a.b);
        return prestriedaj(s).map(x => x.z);
    }

    window.TaliraPoradie = { zorad, body };
})();
