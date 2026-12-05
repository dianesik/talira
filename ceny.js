/* =====================================================================
   CENY TALIRA – zdieľané pre index, archív, vstupnú stránku a wishlist
   ---------------------------------------------------------------------
   Niektoré e-shopy uvádzajú ako „pôvodnú“ ODPORÚČANÚ cenu výrobcu, nie
   cenu, za ktorú produkt naozaj predávali. Pri nich to musí byť napísané
   a netvrdíme, koľko sa „dalo ušetriť“.
   Dočasné riešenie, kým nebude porovnanie cien z viacerých e-shopov.
   ===================================================================== */
(function () {
    const ESHOPY_S_ODPORUCANOU = ['vivantis'];

    const jeOdporucana = z => !!z && Number(z.povodna_cena) > 0
        && ESHOPY_S_ODPORUCANOU.includes(String(z.eshop || '').trim().toLowerCase());

    const popis = z => jeOdporucana(z) ? '<div class="ceny-popis">oproti odporúčanej cene</div>' : '';

    const st = document.createElement('style');
    st.textContent = '.ceny-popis { font-size: 11px; line-height: 1.3; font-weight: 400; color: #5A5A5A; margin-top: 3px; letter-spacing: 0; text-transform: none; }';
    document.head.appendChild(st);

    window.TaliraCeny = { jeOdporucana, popis };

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
