/* =====================================================================
   PÁROVANIE ROVNAKÉHO PRODUKTU V SPORT VISION A A3 SPORT
   ---------------------------------------------------------------------
   Oba obchody používajú rovnaký kód výrobcu (napr. FQ8183-100), aj keď
   sa názov líši. Kód je v stĺpci kod_vyrobcu, inak v adrese obrázka.
   Hlavná cena je vždy cena pri kúpe JEDNÉHO kusu. „Druhý kus −50 %“
   dáva pri dvoch rovnako drahých kusoch v priemere −25 % na kus.
   ===================================================================== */
(function () {
    const ESHOPY = ['Sport Vision', 'A3 Sport'];

    function kod(z) {
        if (!z || !ESHOPY.includes(z.eshop)) return '';
        const k = z.kod_vyrobcu || (String(z.obrazok_url || '').match(/\/slike_proizvoda\/media\/[^/]+\/([^/]+)\/images\//i) || [])[1];
        return k ? String(k).trim().toUpperCase() : '';
    }

    /* cena jedného kusu pri kúpe dvoch rovnako drahých; bez akcie na druhý kus = bežná cena */
    function zaDva(z) {
        const cena = Number(z.nova_cena);
        const m = z.akcia_typ === 'bonus' && String(z.akcia_poznamka || '').match(/Druhý kus −(\d+) %/);
        return m ? Math.round(cena * (200 - Number(m[1])) / 2) / 100 : cena;
    }

    const lepsia = (a, b) => (Number(a.nova_cena) - Number(b.nova_cena)) || (zaDva(a) - zaDva(b));

    /* kód -> ponuky (z každého e-shopu najlacnejšia), zoradené od najlacnejšej pri 1 kuse;
       len produkty, ktoré sú aspoň v dvoch e-shopoch */
    function mapa(vsetky) {
        const podlaKodu = new Map();
        for (const z of vsetky || []) {
            const k = kod(z);
            if (!k) continue;
            if (!podlaKodu.has(k)) podlaKodu.set(k, new Map());
            const eshopy = podlaKodu.get(k);
            const doteraz = eshopy.get(z.eshop);
            if (!doteraz || lepsia(z, doteraz) < 0) eshopy.set(z.eshop, z);
        }
        const vysledok = new Map();
        for (const [k, eshopy] of podlaKodu) {
            if (eshopy.size > 1) vysledok.set(k, [...eshopy.values()].sort(lepsia));
        }
        return vysledok;
    }

    /* zo zoznamu nechá pre každý kód jednu položku (najlacnejšiu pri 1 kuse), poradie ostáva */
    function zluc(zoznam) {
        const vybrane = new Map();
        for (const z of zoznam) {
            const k = kod(z);
            if (k && (!vybrane.has(k) || lepsia(z, vybrane.get(k)) < 0)) vybrane.set(k, z);
        }
        return zoznam.filter(z => !kod(z) || vybrane.get(kod(z)) === z);
    }

    /* najlacnejšia ponuka pri kúpe dvoch, ak je lacnejšia než hlavná cena; inak null */
    function vyhodnaZaDva(ponuky) {
        const n = [...ponuky].sort((a, b) => zaDva(a) - zaDva(b))[0];
        return n && zaDva(n) < Number(ponuky[0].nova_cena) ? { eshop: n.eshop, cena: zaDva(n) } : null;
    }

    window.TaliraParovanie = { ESHOPY, kod, zaDva, mapa, zluc, vyhodnaZaDva };
})();
