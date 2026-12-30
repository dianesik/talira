/* =====================================================================
   SPOLOČNÉ POMÔCKY – index.html a archiv.html
   ---------------------------------------------------------------------
   Len kód, ktorý bol na oboch stránkach úplne rovnaký. Načíta sa v <head>
   pred skriptom stránky. logo() číta premennú `loga` danej stránky.
   ===================================================================== */
const tichyPohyb = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cena = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? '' :
    Number(v).toLocaleString('sk-SK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const dnes = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const velke = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
const maVarianty = z => Array.isArray(z.varianty) && z.varianty.length > 0;

// Text zľavy akcie → hodnota (%, €) a kód
function rozdelZlavu(text) {
    const t = String(text || '').trim();
    let hodnota = '', kod = '';
    const mPerc = t.match(/(až\s*)?-?\s*\d{1,3}\s*%/i);
    if (mPerc) hodnota = mPerc[0].replace(/až/i, 'Až').replace(/\s+/g, ' ').trim();
    else {
        const m = t.match(/(až\s*)?(-?\s*\d{1,4}(?:[.,]\d{1,2})?)\s*(€|eur|euro)/i);
        if (m) hodnota = (m[1] ? 'Až ' : '') + m[2].replace(/\s+/g, '') + ' €';
    }
    const vynechat = ['KÓD', 'KOD', 'PLATÍ', 'CENY', 'VŠETKO', 'KUPÓN', 'KUPON', 'AKCIA', 'NA', 'AŽ', 'AZ'];
    for (const w of t.replace(/[()]/g, ' ').split(/[\s,;/|—–:]+/)) {
        if (w.length >= 4 && /^(?=[0-9]*[A-Z])[A-Z0-9]+$/.test(w) && !vynechat.includes(w.toUpperCase())) { kod = w.toUpperCase(); break; }
    }
    return { hodnota, kod };
}

function logo(eshop) {
    const url = loga[String(eshop || '').toLowerCase()];
    return url ? `<img class="eshop-logo" src="${esc(url)}" alt="" loading="lazy" onerror="this.remove()">` : '';
}

function pocitadlo(id, cielove, format = n => String(n)) {
    const el = document.getElementById(id);
    if (tichyPohyb || !cielove) { el.textContent = format(cielove); return; }
    const start = performance.now();
    const krok = t => {
        const p = Math.min((t - start) / 1100, 1);
        el.textContent = format(Math.round(cielove * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(krok);
    };
    requestAnimationFrame(krok);
}
