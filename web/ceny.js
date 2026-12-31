/* =====================================================================
   CENY TALIRA – zdieľané pre index, archív, vstupnú stránku a wishlist
   ---------------------------------------------------------------------
   Niektoré e-shopy uvádzajú ako „pôvodnú“ ODPORÚČANÚ cenu výrobcu, nie
   cenu, za ktorú produkt naozaj predávali. Pri nich to musí byť napísané
   a netvrdíme, koľko sa „dalo ušetriť“.
   Dočasné riešenie, kým nebude porovnanie cien z viacerých e-shopov.
   ===================================================================== */
(function () {
    // Pri iných e-shopoch (Notino) to má označené priamo zľava: akcia_typ = 'odporucana'.
    const ESHOPY_S_ODPORUCANOU = ['vivantis'];

    const jeOdporucana = z => !!z && Number(z.povodna_cena) > 0
        && (z.akcia_typ === 'odporucana' || ESHOPY_S_ODPORUCANOU.includes(String(z.eshop || '').trim().toLowerCase()));

    const popis = z => jeOdporucana(z) ? '<div class="ceny-popis">oproti odporúčanej cene</div>' : '';

    const st = document.createElement('style');
    st.textContent = '.ceny-popis { font-size: 11px; line-height: 1.3; font-weight: 400; color: #5A5A5A; margin-top: 3px; letter-spacing: 0; text-transform: none; }';
    document.head.appendChild(st);

    // Koľko eur sa naozaj ušetrí; 0 = nevieme (varianty s rôznou cenou, odporúčaná cena)
    const uspora = z => {
        if (!z || (Array.isArray(z.varianty) && z.varianty.length) || jeOdporucana(z)) return 0;
        const u = (Number(z.povodna_cena) || 0) - (Number(z.nova_cena) || 0);
        return Number(z.nova_cena) > 0 && u >= 1 ? u : 0;
    };
    const eura = v => Math.round(v).toLocaleString('sk-SK') + ' €';

    // Pri veciach od 100 € je zrozumiteľnejšia suma než percentá (docs/psychologia-nakupovania.md, bod 4):
    // nálepka ukáže eurá a malý štítok pri cene percentá; pri lacnejších je to naopak.
    const EURA_OD = 100;
    const stitky = z => {
        const p = Number(z && z.zlavnene_percento) || 0, u = uspora(z);
        const perc = p ? `−${p} %` : '', eur = u ? `−${eura(u)}` : '';
        return Number(z && z.povodna_cena) >= EURA_OD && eur && perc
            ? { nalepka: eur, maly: perc } : { nalepka: perc, maly: eur };
    };

    // Wishlist: o koľko zlacnelo od uloženia (0 = nezlacnelo alebo nevieme)
    const zlacneloOd = (priUlozeni, teraz) => {
        const r = (Number(priUlozeni) || 0) - (Number(teraz) || 0);
        return Number(teraz) > 0 && r >= 0.5 ? r : 0;
    };

    // Skutočný koniec zľavy: len keď sa zhoduje s termínom akcie e-shopu. Samotné platna_do nestačí,
    // recheck ho pri väčšine zliav predlžuje ako poistku a e-shop taký dátum nikdy neuviedol.
    const koniec = (z, akcie) => {
        const den = String((z && z.platna_do) || '').slice(0, 10);
        if (!den) return '';
        const ids = [z.eshop_akcia_id, ...(Array.isArray(z.eshop_akcie_ids) ? z.eshop_akcie_ids : [])].filter(Boolean).map(Number);
        return (akcie || []).some(a => ids.includes(Number(a.id)) && String(a.platna_do || '').slice(0, 10) === den) ? den : '';
    };

    window.TaliraCeny = { jeOdporucana, popis, uspora, stitky, zlacneloOd, koniec };

    // ---------------- Hľadanie a názvy (zdieľané rovnako ako ceny) ----------------
    const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

    // Bez ohľadu na diakritiku; každé slovo z hľadania musí byť niekde v niektorom z textov.
    const zhoda = (hladane, ...texty) => {
        const kde = norm(texty.join(' '));
        return norm(hladane).split(/\s+/).filter(Boolean).every(s => kde.includes(s));
    };

    // Zvyšky po spájaní variantov: "(Ag 925/1000, )", "veľ. S –". Rovnaké pravidlá ako scraper/src/odtiene.js.
    const cistyNazov = n => String(n ?? '')
        .replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')').replace(/\s*\(\s*\)/g, '')
        .replace(/(?:\s+[–\-\/+]|\s*[,;–])\s*$/, '')
        .replace(/\s{2,}/g, ' ').trim();

    window.TaliraText = { norm, zhoda, cistyNazov };
})();
