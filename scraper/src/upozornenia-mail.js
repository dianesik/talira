// Vzhľad e-mailu s upozornením: ružová hlavička, biele okno, magentové štítky, čierne tlačidlá a päta.
//
// TMAVÝ REŽIM: Gmail v telefóne farby sám prerába. Obrázky a background-image nechá, preto je hlavička
// obrázok a každá plocha má farbu aj ako jednofarebný background-image (nie je to prechod).
// Farbu textu Gmail zmení, preto ju pre Gmail (selektor u + .body) skladáme cez mix-blend-mode:
// výsledok je rovnaký, či text a jeho podklad nechá, alebo oba obráti.
//   .d1 > .d2 = čierny text na bielej (farby sa píšu opačne), .s1 > .s2 = biely text na farbe
const WEB = 'https://talira.sk';
export const HLAVICKA = WEB + '/mail-hlavicka.png';
const PISMO = "font-family:Figtree,'Helvetica Neue',Arial,sans-serif;";
const SERIF = "font-family:'Playfair Display',Georgia,serif;";
const plocha = f => `background-color:${f};background-image:linear-gradient(${f},${f});`;
const naBielej = x => `<div class="d1"><div class="d2">${x}</div></div>`;
const naFarbe = x => `<div class="s1"><div class="s2">${x}</div></div>`;
const STYL = `
u + .body .d1 { background:#000000; mix-blend-mode:difference; }
u + .body .d2 { background:#000000; mix-blend-mode:difference; }
u + .body .d2 .t { color:#ffffff !important; }
u + .body .d2 .j { color:#a5a5a5 !important; }
u + .body .s1 { background:#000000; mix-blend-mode:screen; }
u + .body .s2 { background:#000000; mix-blend-mode:difference; }
@media (max-width:480px) { .okraj { padding-left:18px !important; padding-right:18px !important; } }
`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = c => `${Number(c).toFixed(2).replace('.', ',')} €`;
const bezpecna = u => (/^https:\/\//i.test(String(u || '')) ? String(u) : null);
/** Rovnaké pravidlo ako web/ceny.js: pôvodná cena je len odporúčaná. */
export const jeOdporucanaCena = z => String(z.eshop || '').trim().toLowerCase() === 'vivantis';

const poznamka = z => [
  z.dovod === 'zlacnelo' ? `Predtým ${eur(z.predtym)}` : z.dovod === 'vratilo' ? 'Znova v zľave' : null,
  z.kupon_kod ? `S kódom ${z.kupon_kod}` : null,
  z.akcia_poznamka || null,
  jeOdporucanaCena(z) ? 'Oproti odporúčanej cene' : null,
].filter(Boolean).join(' · ');

const tlacidlo = (url, text) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px;"><tr><td style="${plocha('#000000')}border-radius:40px;padding:10px 20px;">${naFarbe(`<a href="${url}" style="${PISMO}font-size:13px;font-weight:bold;color:#ffffff;text-decoration:none;white-space:nowrap;">${text}</a>`)}</td></tr></table>`;

function produkt(z, velky) {
  const url = esc(bezpecna(z.odkaz_url) || WEB), img = bezpecna(z.obrazok_url), pozn = poznamka(z);
  const perc = Math.round(Number(z.zlavnene_percento) || 0), strana = velky ? 220 : 112;
  const stara = Number(z.povodna_cena) > Number(z.nova_cena) ? ` &nbsp;<span class="j" style="${PISMO}font-size:14px;color:#5A5A5A;text-decoration:line-through;">${eur(z.povodna_cena)}</span>` : '';
  const foto = img ? `<a href="${url}"><img src="${esc(img)}" width="${strana}" alt="" style="display:block;border:0;margin:0 auto;width:${strana}px;height:${strana}px;object-fit:contain;"></a>` : '';
  const stitok = perc > 0 ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:8px;"><tr><td style="${plocha('#E4016F')}border-radius:6px;padding:4px 9px;">${naFarbe(`<span style="${PISMO}font-size:14px;font-weight:bold;color:#ffffff;">−${perc} %</span>`)}</td></tr></table>` : '';
  const popis = `${stitok}${naBielej(`<div class="j" style="${PISMO}font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5A5A5A;">${esc(z.eshop)}</div>
<a class="t" href="${url}" style="${PISMO}display:block;padding:3px 0 7px;font-size:${velky ? 18 : 15}px;line-height:1.4;color:#000000;text-decoration:none;">${esc(z.produkt)}</a>
<span class="t" style="${PISMO}font-size:${velky ? 26 : 20}px;font-weight:bold;color:#000000;white-space:nowrap;">${eur(z.nova_cena)}</span>${stara}
${pozn ? `<div class="j" style="${PISMO}padding-top:4px;font-size:13px;line-height:1.45;color:#5A5A5A;">${esc(pozn)}</div>` : ''}`)}${tlacidlo(url, 'Pozrieť v e-shope')}`;
  return velky
    ? `<tr><td style="padding:18px 0 28px;border-bottom:1px solid #E3E3E3;"><div style="padding-bottom:18px;">${foto}</div>${popis}</td></tr>`
    : `<tr><td style="padding:22px 0;border-bottom:1px solid #E3E3E3;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="${strana + 18}" valign="top" style="padding-right:18px;">${foto}</td><td valign="top">${popis}</td></tr></table></td></tr>`;
}

export const odkazOdhlasit = token => `${WEB}/.netlify/functions/odhlasit?t=${encodeURIComponent(token)}`;

/** @returns {{ predmet, html, text, odhlasit }} */
export function zostavUpozornenie(vyber, token, hlavicka = HLAVICKA) {
  const casti = [
    ['Z tvojho wishlistu', vyber.produkty],
    ['Značky, ktoré sleduješ', vyber.znacky],
    ['Najlepšie v tvojich kategóriách', vyber.kategorie],
  ].filter(([, z]) => z.length);
  const pocet = casti.reduce((n, [, z]) => n + z.length, 0);
  const prvy = casti[0][1][0];
  const cely = String(prvy.produkt), nazov = cely.length <= 60 ? cely : cely.slice(0, 60).replace(/\s+\S*$/, '') + '…';
  const predmet = vyber.produkty.length ? `${prvy.dovod === 'zlacnelo' ? 'Zlacnelo' : 'Znova v zľave'}: ${nazov}`
    : pocet === 1 ? `Nová zľava: ${nazov}` : `${pocet} ${pocet < 5 ? 'nové zľavy' : 'nových zliav'} pre teba`;
  const odhlasit = odkazOdhlasit(token);
  const uvod = pocet === 1 ? 'Máme pre teba jednu zľavu' : `Máme pre teba ${pocet} ${pocet < 5 ? 'zľavy' : 'zliav'}`;
  const pata = [['talira.sk', WEB], ['Podmienky', WEB + '/podmienky.html'], ['Ochrana údajov', WEB + '/ochrana-udajov.html']]
    .map(([n, u]) => `<a href="${u}" style="${PISMO}font-size:13px;color:#ffffff;">${n}</a>`).join(' &nbsp;&nbsp; ');
  const dalsie = vyber.dalsieZnacky ? `A ešte ${vyber.dalsieZnacky} ďalších zliav tvojich značiek na talira.sk.` : '';
  const preco = 'Tento e-mail ti prišiel, lebo máš v účte zapnuté „Daj mi vedieť“. Ceny platili pri odoslaní, v e-shope sa mohli zmeniť.';

  const html = `<!doctype html><html lang="sk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${esc(predmet)}</title><style>${STYL}</style></head><body class="body" style="margin:0;padding:0;background:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${plocha('#ffffff')}"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;">
<tr><td><a href="${WEB}"><img src="${hlavicka}" width="560" alt="Talira – Nájdi zľavu, ktorú si zaslúžiš." style="display:block;border:0;width:100%;height:auto;"></a></td></tr>
<tr><td class="okraj" align="center" style="padding:30px 32px 0;">${naBielej(`<div class="t" style="${SERIF}font-size:28px;line-height:1.25;color:#000000;">${uvod}</div>`)}</td></tr>
${casti.map(([n, z], i) => `<tr><td class="okraj" style="padding:34px 32px 0;">${naBielej(`<div class="t" style="${SERIF}font-style:italic;font-size:22px;color:#000000;">${esc(n)}</div>`)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${z.map((x, j) => produkt(x, i === 0 && j === 0)).join('\n')}</table></td></tr>`).join('\n')}
${dalsie ? `<tr><td class="okraj" style="padding:22px 32px 0;">${naBielej(`<a class="t" href="${WEB}" style="${PISMO}font-size:14px;color:#000000;">${esc(dalsie)}</a>`)}</td></tr>` : ''}
<tr><td class="okraj" style="padding:28px 32px 34px;">${naBielej(`<div class="j" style="${PISMO}font-size:13px;line-height:1.6;color:#5A5A5A;">${esc(preco)}</div><div style="padding-top:8px;"><a class="t" href="${WEB}/ucet.html" style="${PISMO}font-size:13px;color:#000000;">Zmeniť, čo ma zaujíma</a> &nbsp;&nbsp; <a class="t" href="${esc(odhlasit)}" style="${PISMO}font-size:13px;color:#000000;">Odhlásiť sa</a></div>`)}</td></tr>
<tr><td align="center" style="${plocha('#000000')}padding:22px 10px;">${naFarbe(pata)}</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    ...casti.flatMap(([n, z]) => [n.toUpperCase(), ...z.map(x => `- ${x.produkt} (${x.eshop}): ${eur(x.nova_cena)}${Number(x.zlavnene_percento) > 0 ? `, −${Math.round(x.zlavnene_percento)} %` : ''}${poznamka(x) ? `, ${poznamka(x)}` : ''}\n  ${bezpecna(x.odkaz_url) || WEB}`), '']),
    ...(dalsie ? [dalsie, ''] : []), preco, `Odhlásiť sa: ${odhlasit}`,
  ].join('\n');
  return { predmet, html, text, odhlasit };
}
