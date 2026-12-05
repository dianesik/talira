// Sport Vision SK a A3 Sport SK bežia na rovnakom e-shopovom systéme.
// Produktové karty sú server-rendered HTML; akcie sa spoznajú z textu štítku
// na karte (title="-20% KÓD: MIKULAS", "DRUHÝ KUS -50%"), takže novú kampaň
// netreba nikde prepisovať. Trieda štítku (bf50…) skutočnému percentu nezodpovedá.

export const OBCHODY = {
  sportvision: { eshop: 'Sport Vision', zaklad: 'https://www.sportvision.sk' },
  a3sport:     { eshop: 'A3 Sport',     zaklad: 'https://www.a3sport.sk' },
};

/** Listing len pre dospelých (filter priamo od e-shopu). */
export function urlStrany(obchod, strana) {
  const url = `${obchod.zaklad}/produkty/muzi+zeny+unisex/dospeli`;
  return strana === 1 ? url : `${url}/page-${strana}`;
}

// Poistka popri filtri e-shopu: detské veci sa neberú.
const DETSKE = /(^|[^a-zá-ž])(jr\.?|junior|kids|child|kinder|baby|infant|gs|ps|td|bg|bp|detsk\S*|dievč\S*|chlapč\S*|chlapec\S*)($|[^a-zá-ž])/i;

export function jeDetsky({ produkt = '', catBread = '' }) {
  return DETSKE.test(produkt) || /deti|detsk|dojčat|dievč|chlapc|junior/i.test(catBread);
}

export function extrahujProdukty(html, zaklad) {
  const produkty = [];
  for (const blok of String(html).split(/(?=<div class="wrapper-grid[a-z-]*view\b)/)) {
    const id = _attr(blok, 'data-productid');
    const produkt = _attr(blok, 'data-productname')?.replace(/\s+/g, ' ').trim();
    const cena = _cislo(_attr(blok, 'data-productprice'));
    if (!id || !produkt || !(cena > 0)) continue;

    const cestaM = blok.match(/href="(?:https:\/\/[^/"]+)?(\/[a-z0-9_-]+\/\d+-[^"#?]+)"/i);
    if (!cestaM) continue;

    // Štítky sú medzi 'caption-product-list' a ďalšou časťou karty.
    const od = blok.indexOf('caption-product-list');
    const casti = od < 0 ? '' : blok.slice(od).split(/logo-bounce-animation|caption-brand/)[0];
    const stitky = [...casti.matchAll(/class="item text-view[^"]*"\s+title="([^"]*)"/g)]
      .map(m => _entity(m[1]).replace(/\s+/g, ' ').trim()).filter(Boolean);

    const imgM = blok.match(/data-original-img=['"]([^'"]+)['"]/);
    produkty.push({
      id,
      produkt,
      znacka: _attr(blok, 'data-productbrand')?.trim() || '',
      url: zaklad + cestaM[1],
      obrazok_url: imgM ? (imgM[1].startsWith('http') ? imgM[1] : zaklad + imgM[1]) : null,
      kategoria_web: _attr(blok, 'data-productcat')?.trim() || null,
      catBread: _attr(blok, 'data-productcatbread') || '',
      cena,
      povodna: _cislo(_attr(blok, 'data-productprevprice')) || cena,
      stitky,
    });
  }
  return produkty;
}

/**
 * Rozdelí štítky na kupón, ktorý zníži cenu aj pri kúpe jedného kusu,
 * a na bonusy s podmienkou (druhý kus, len pre členov) — tie sa do ceny NErátajú.
 */
export function rozoberStitky(stitky = []) {
  let kupon = null;
  const bonusy = [];
  const nezname = [];
  for (const s of stitky) {
    const perc = Number(s.match(/(\d{1,2})\s*%/)?.[1] || 0);
    if (/DRUH(Ý|Y|OM|É)\S*\s+(KUS|PRODUKT)/i.test(s)) {
      bonusy.push(`Druhý kus −${perc || 50} % (zľavnený je lacnejší z dvoch)`);
    } else if (/ČLEN/i.test(s)) {
      bonusy.push(`Pre členov${perc ? ` −${perc} %` : ''} navyše`);
    } else if (perc && /K[ÓO]D/i.test(s)) {
      const kod = s.match(/K[ÓO]D\S*\s*:?\s*([A-Z0-9_-]{3,})/i)?.[1];
      if (kod && (!kupon || perc > kupon.perc)) kupon = { kod: kod.toUpperCase(), perc };
    } else if (/%/.test(s)) {
      nezname.push(s);
    }
  }
  return { kupon, bonus: bonusy.join(' · ') || null, nezname };
}

/** Cena pre kúpu jedného kusu a jej zľava oproti pôvodnej cene. */
export function vyhodnotPonuku(p) {
  const { kupon, bonus } = rozoberStitky(p.stitky);
  const povodna = p.povodna > p.cena ? p.povodna : p.cena;
  const konecna = kupon ? Math.round(p.cena * (100 - kupon.perc)) / 100 : p.cena;
  return {
    povodna_cena: povodna,
    nova_cena: p.cena,
    konecna,
    zlava: Math.round((1 - konecna / povodna) * 100),
    kupon_kod: kupon?.kod ?? null,
    kupon_zlava_perc: kupon?.perc ?? null,
    bonus,
  };
}

export function extrahujPocetStran(html) {
  const m = String(html).match(/data-total-pages="(\d+)"/);
  return m ? parseInt(m[1], 10) : 1;
}

function _entity(s) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&Yacute;/g, 'Ý').replace(/&yacute;/g, 'ý').replace(/&Oacute;/g, 'Ó').replace(/&oacute;/g, 'ó');
}

function _attr(html, name) {
  const m = html.match(new RegExp(`${name}="([^"]*)"`, 'i'));
  return m ? _entity(m[1]) : null;
}

function _cislo(str) {
  if (!str) return null;
  const n = parseFloat(str.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
