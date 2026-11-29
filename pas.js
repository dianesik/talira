/* =====================================================================
   BEŽIACI PÁS TALIRA – zdieľaný pre index.html, prihlasenie.html (vchod),
   archiv.html a náhľad v admin.html
   ---------------------------------------------------------------------
   Nastavenie pásu sa ukladá v tabuľke nastavenia (admin → Bežiaci pás):
       kluc 'banner_index'  – pás na indexe a v archíve (prihlásení)
       kluc 'banner_vchod'  – pás na vstupnej stránke (prihlasenie.html)
   hodnota = JSON { zapnuty: true, polozky: [ {typ, zap, text, url, pocet} ] }
       typ 'text'   – vlastný text, voliteľne s odkazom
       typ 'kupony' – kódy z aktívnych akcií e-shopov (len index)
       typ 'zlavy'  – zľavy: na indexe aktívne, na vchode skončené
                      (prednosť majú zľavy označené hviezdičkou v admine)
   Verejne ich číta funkcia get_public_settings (migrácia 20261129_banner_stranky).
   Keď nastavenie ešte neexistuje, použije sa PREDVOLENE (+ staré banner_polozky,
   banner_text a banner_url na indexe), takže nič nezmizne.
   ===================================================================== */
(function () {
    const PREDVOLENE = {
        index: { zapnuty: true, polozky: [
            { typ: 'kupony', zap: true, pocet: 3 },
            { typ: 'zlavy', zap: true, pocet: 6 },
        ] },
        vchod: { zapnuty: true, polozky: [
            { typ: 'zlavy', zap: true, pocet: 10 },
            { typ: 'text', zap: true, text: 'Overené každé ráno', url: '' },
            { typ: 'text', zap: true, text: 'Zľavy od 40 % vyššie', url: '' },
        ] },
    };

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    function bezpecnaUrl(u) {
        u = String(u || '').trim();
        if (!u) return '';
        try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; }
    }
    const kopia = o => JSON.parse(JSON.stringify(o));

    /* Nastavenie pásu pre stránku z objektu nastavení {kluc: hodnota} */
    function konfig(nastavenia, stranka) {
        nastavenia = nastavenia || {};
        let k = null;
        try { k = JSON.parse(nastavenia['banner_' + stranka] || 'null'); } catch (e) {}
        if (k && Array.isArray(k.polozky)) return { zapnuty: k.zapnuty !== false, polozky: k.polozky };
        // Ešte neuložené – predvolené + staré nastavenia (index)
        const vysledok = kopia(PREDVOLENE[stranka] || PREDVOLENE.index);
        if (stranka === 'index') {
            const stare = [];
            try { (JSON.parse(nastavenia.banner_polozky || '[]') || []).forEach(p => p && String(p.text || '').trim() && stare.push({ typ: 'text', zap: true, text: p.text, url: p.url || '' })); } catch (e) {}
            if (String(nastavenia.banner_text || '').trim()) stare.push({ typ: 'text', zap: true, text: nastavenia.banner_text, url: nastavenia.banner_url || '' });
            vysledok.polozky = stare.concat(vysledok.polozky);
        }
        return vysledok;
    }

    /* Hviezdička medzi položkami – SVG, aby vyzerala všade rovnako (nie ako emoji) */
    const HVIEZDA = '<svg class="pas-hviezda" viewBox="0 0 24 24" aria-hidden="true"><g stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M12 2.5v19"/><path d="M2.5 12h19"/><path d="M5.3 5.3l13.4 13.4"/><path d="M18.7 5.3L5.3 18.7"/></g></svg>';

    /* zdroje: { kupony: [{id, text}], zlavy: [{id, text}] } – stránka ich dodá už zoradené */
    function polozky(k, zdroje) {
        zdroje = zdroje || {};
        if (!k || k.zapnuty === false) return [];
        const out = [];
        (k.polozky || []).forEach(p => {
            if (!p || p.zap === false) return;
            if (p.typ === 'text') {
                const t = String(p.text || '').trim();
                if (!t) return;
                const u = bezpecnaUrl(p.url);
                out.push(u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : `<span>${esc(t)}</span>`);
            } else if (p.typ === 'kupony' || p.typ === 'zlavy') {
                const n = Math.max(1, Math.min(30, Number(p.pocet) || 3));
                (zdroje[p.typ] || []).slice(0, n).forEach(x =>
                    out.push(`<button type="button" data-pas-typ="${p.typ}" data-id="${esc(x.id)}">${esc(x.text)}</button>`));
            }
        });
        return out;
    }

    /* Vykreslí položky do .pas. Obsah sa zopakuje, aby pás plynulo bežal aj pri pár položkách. */
    function vykresli(pas, zoznam) {
        if (!pas) return;
        const stopa = pas.querySelector('.pas-stopa');
        if (!zoznam || !zoznam.length) { pas.hidden = true; return; }
        pas.hidden = false;
        const zaklad = zoznam.map(p => `<span class="pas-polozka">${p}${HVIEZDA}</span>`).join('');
        stopa.innerHTML = zaklad;
        const sirka = stopa.scrollWidth || 1;
        const kopie = Math.max(1, Math.ceil((window.innerWidth * 1.1) / sirka));
        const polovica = zaklad.repeat(kopie);
        stopa.innerHTML = polovica + polovica.replace(/<(a|button) /g, '<$1 tabindex="-1" aria-hidden="true" ');
        // Rovnaká rýchlosť bez ohľadu na dĺžku textu (~70 px za sekundu)
        stopa.style.animationDuration = Math.max(20, Math.round((sirka * kopie) / 70)) + 's';
    }

    function vlozStyl() {
        if (document.getElementById('pas-styl')) return;
        const st = document.createElement('style');
        st.id = 'pas-styl';
        st.textContent = `
        .pas { background: var(--farba-ruzova, #FF80BD); color: #000; font-family: var(--font-ui, 'Unbounded', sans-serif); font-weight: 700;
            font-size: 0.74rem; letter-spacing: 0.06em; text-transform: uppercase; overflow: hidden; white-space: nowrap; position: relative; }
        .pas[hidden] { display: none; }
        .pas-stopa { display: inline-flex; align-items: center; animation: pas-beh 60s linear infinite; will-change: transform; }
        .pas:hover .pas-stopa, .pas:focus-within .pas-stopa, .pas.drzane .pas-stopa { animation-play-state: paused; }
        .pas-polozka { display: inline-flex; align-items: center; gap: 26px; padding: 9px 0 9px 26px; }
        .pas-polozka a, .pas-polozka button, .pas-polozka span { background: none; border: none; padding: 0; margin: 0; cursor: pointer; font: inherit; color: inherit;
            text-transform: inherit; letter-spacing: inherit; text-decoration: none; border-bottom: 1.5px solid transparent; line-height: 1.2; }
        .pas-polozka span { cursor: default; }
        .pas-polozka a:hover, .pas-polozka button:hover { border-bottom-color: currentColor; }
        .pas-polozka a:focus-visible, .pas-polozka button:focus-visible { outline: 2px solid #000; outline-offset: 3px; border-radius: 2px; }
        .pas-hviezda { width: 16px; height: 16px; flex-shrink: 0; animation: pas-tocenie 9s linear infinite; }
        @keyframes pas-beh { to { transform: translateX(-50%); } }
        @keyframes pas-tocenie { to { transform: rotate(360deg); } }
        @media (max-width: 600px) { .pas { font-size: 0.68rem; } .pas-polozka { gap: 20px; padding-left: 20px; } .pas-hviezda { width: 14px; height: 14px; } }
        @media (prefers-reduced-motion: reduce) { .pas-stopa { animation-duration: 240s !important; } .pas-hviezda { animation: none; } }`;
        document.head.appendChild(st);
    }
    vlozStyl();

    /* Pás sa zastaví aj pri podržaní prstom (na dotyku nie je hover) */
    function pripojDotyk(pas) {
        if (!pas || pas.dataset.dotyk) return;
        pas.dataset.dotyk = '1';
        const drz = () => pas.classList.add('drzane'), pusti = () => pas.classList.remove('drzane');
        pas.addEventListener('touchstart', drz, { passive: true });
        pas.addEventListener('touchend', pusti);
        pas.addEventListener('touchcancel', pusti);
    }

    window.TaliraPas = { PREDVOLENE, konfig, polozky, vykresli, pripojDotyk, HVIEZDA };
})();
