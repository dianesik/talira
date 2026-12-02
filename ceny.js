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
})();
