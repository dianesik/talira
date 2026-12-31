// Vzhľad e-mailu s upozornením: ružová hlavička s úvodom, biele okno, magentové štítky, čierne tlačidlá.
// Aj <body> má bielu plochu a nulovú výšku riadka: Gmail z neho spraví blok a pod tabuľkou by ostal tmavý pás.
// Koniec je zámerne biely: Gmail pod e-mail pridáva vlastnú medzeru a pod farebnou pätou by svietila.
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
export const jeOdporucanaCena = z => z.akcia_typ === 'odporucana' || String(z.eshop || '').trim().toLowerCase() === 'vivantis';

const cislo2 = n => Math.round(n * 100) / 100;
/** „1+1 zadarmo · cena za kus pri kúpe 2 rôznych v rovnakej cene“ → štítok a veta, koľko človek naozaj zaplatí. */
export function akcia(z) {
  const p = String(z.akcia_poznamka || '').trim();
  const m = p.match(/^(\d)\+(\d) zadarmo · cena za kus pri kúpe (\d) (rôznych v rovnakej cene|ks)$/i);
  if (!m) return { stitok: null, veta: p.replace(/^\*\s*za kus/i, 'Cena za kus').replace(/\bKS\b/, 'ks') || null };
  const ks = Number(m[3]), zaKusy = cislo2(ks * Number(z.nova_cena)), plati = cislo2(Number(m[1]) * Number(z.povodna_cena));
  const spolu = Math.abs(zaKusy - plati) <= 0.05 ? plati : zaKusy;   // 5,10 € je zaokrúhlená polovica z 10,19 €
  const rozne = /rôznych/.test(m[4]);
  return { stitok: `${m[1]}+${m[2]} zadarmo`, veta: `${rozne ? `Vyber ${ks} rôzne kusy v rovnakej cene` : `Vezmi ${ks} kusy`}, spolu zaplatíš ${eur(spolu)}` };
}

/** Varianty s vlastnými cenami: nova_cena je najnižšia z nich, preto „od“. */
const odCeny = z => (Array.isArray(z.varianty) && new Set(z.varianty.map(v => Number(v?.nova)).filter(n => n > 0)).size > 1 ? 'od ' : '');
const zlacnelo = z => (odCeny(z) ? `Najnižšia cena klesla z ${eur(z.predtym)}` : `Zlacnelo z ${eur(z.predtym)}`);
const cenaS = z => odCeny(z) + eur(z.nova_cena) + (akcia(z).stitok ? ' za kus' : '');
const zaCenu = z => (odCeny(z) ? '' : 'za ') + cenaS(z);

const poznamka = z => [
  z.dovod === 'zlacnelo' ? zlacnelo(z) : z.dovod === 'vratilo' ? 'Znova v zľave' : null,
  z.kupon_kod ? `Zadaj kód ${z.kupon_kod}` : null,
  akcia(z).veta,
  jeOdporucanaCena(z) ? 'Oproti odporúčanej cene' : null,
].filter(Boolean).join(' · ');

const znackaZ = z => { const p = String(z.produkt); return p.includes(' - ') ? p.split(' - ')[0].trim() : ''; };
const skrat = (s, n) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…');

/** Predmet: konkrétna značka, cena alebo zľava. Len to, čo v e-maile naozaj je. */
export function zostavPredmet({ produkty, znacky, kategorie }) {
  const naj = z => Math.max(0, ...z.map(x => Math.round(Number(x.zlavnene_percento) || 0)));
  if (produkty.length) {
    const z = produkty[0], co = znackaZ(z) || skrat(String(z.produkt), 32);
    return z.dovod === 'zlacnelo' ? `Oplatilo sa počkať: ${co} už ${zaCenu(z)}` : `Je to späť: ${co} znova v zľave ${zaCenu(z)}`;
  }
  if (znacky.length) {
    const mena = [...new Set(znacky.map(znackaZ).filter(Boolean))], p = naj(znacky);
    const kto = mena.length > 1 ? `${mena[0]} a ${mena.length === 2 ? mena[1] : 'ďalšie tvoje značky'}` : mena[0] || 'Tvoja značka';
    return `${kto}: ${znacky.length === 1 ? 'nová zľava' : 'nové zľavy až'} −${p} %`;
  }
  return kategorie.length === 1 ? `Našli sme ti zľavu −${naj(kategorie)} %` : `Až −${naj(kategorie)} %: ${kategorie.length} najlepších zliav pre teba`.replace(/: ([2-4]) najlepších zliav/, ': $1 najlepšie zľavy');
}
const tlacidlo = (url, text) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px;"><tr><td style="${plocha('#000000')}border-radius:40px;padding:10px 20px;">${naFarbe(`<a href="${url}" style="${PISMO}font-size:13px;font-weight:bold;color:#ffffff;text-decoration:none;white-space:nowrap;">${text}</a>`)}</td></tr></table>`;

/** Dôležité veci pri produkte výrazne: kód v políčku, suma pri akcii tučne, pokles ceny. */
function doplnky(z) {
  const a = akcia(z), male = `${PISMO}font-size:13px;line-height:1.45;`;
  const tucne = v => esc(v).replace(/(\d+,\d{2} €)/, '<strong class="t" style="color:#000000;">$1</strong>');
  const riadky = [
    z.dovod === 'zlacnelo' ? tucne(zlacnelo(z)) : z.dovod === 'vratilo' ? '<strong class="t" style="color:#000000;">Znova v zľave</strong>' : '',
    a.veta ? tucne(a.veta) : '', jeOdporucanaCena(z) ? 'Oproti odporúčanej cene' : '',
  ].filter(Boolean).map(r => naBielej(`<div class="j" style="${male}padding-top:4px;color:#5A5A5A;">${r}</div>`)).join('');
  const kod = z.kupon_kod ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:9px;"><tr><td style="${plocha('#FFE6F2')}border:1.5px dashed #E4016F;border-radius:8px;padding:7px 10px;white-space:nowrap;">${naBielej(`<span class="j" style="${male}color:#5A5A5A;">Kód </span><strong class="t" style="${PISMO}font-size:14px;color:#000000;">${esc(z.kupon_kod)}</strong>`)}</td></tr></table>` : '';
  return riadky + kod;
}

function produkt(z, velky, posledny) {
  const url = esc(bezpecna(z.odkaz_url) || WEB), img = bezpecna(z.obrazok_url);
  const perc = Math.round(Number(z.zlavnene_percento) || 0), strana = velky ? 220 : 112;
  const stara = Number(z.povodna_cena) > Number(z.nova_cena) ? ` &nbsp;<span class="j" style="${PISMO}font-size:14px;color:#5A5A5A;text-decoration:line-through;">${eur(z.povodna_cena)}</span>` : '';
  const foto = img ? `<a href="${url}"><img src="${esc(img)}" width="${strana}" alt="" style="display:block;border:0;margin:0 auto;width:${strana}px;height:${strana}px;object-fit:contain;"></a>` : '';
  const napis = akcia(z).stitok || (perc > 0 ? `−${perc} %` : '');
  const ciara = posledny ? '' : 'border-bottom:1px solid #E3E3E3;';
  const stitok = napis ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:8px;"><tr><td style="${plocha('#E4016F')}border-radius:6px;padding:4px 9px;">${naFarbe(`<span style="${PISMO}font-size:14px;font-weight:bold;color:#ffffff;">${napis}</span>`)}</td></tr></table>` : '';
  const popis = `${stitok}${naBielej(`<div class="j" style="${PISMO}font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5A5A5A;">${esc(z.eshop)}</div>
<a class="t" href="${url}" style="${PISMO}display:block;padding:3px 0 7px;font-size:${velky ? 18 : 15}px;line-height:1.4;color:#000000;text-decoration:none;">${esc(z.produkt)}</a>
<span class="t" style="${PISMO}font-size:${velky ? 26 : 20}px;font-weight:bold;color:#000000;white-space:nowrap;">${odCeny(z)}${eur(z.nova_cena)}${akcia(z).stitok ? '<span style="font-size:13px;font-weight:normal;"> / kus</span>' : ''}</span>${stara}`)}${doplnky(z)}${tlacidlo(url, 'Pozrieť v e-shope')}`;
  return velky
    ? `<tr><td style="padding:18px 0 28px;${ciara}"><div style="padding-bottom:18px;">${foto}</div>${popis}</td></tr>`
    : `<tr><td style="padding:22px 0;${ciara}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="${strana + 18}" valign="top" style="padding-right:18px;">${foto}</td><td valign="top">${popis}</td></tr></table></td></tr>`;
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
  const predmet = zostavPredmet(vyber);
  const odhlasit = odkazOdhlasit(token);
  const uvod = pocet === 1 ? 'Máme pre teba jednu zľavu' : `Máme pre teba ${pocet} ${pocet < 5 ? 'zľavy' : 'zliav'}`;
  const zoznam = [[vyber.produkty, 'z wishlistu'], [vyber.znacky, 'od tvojich značiek'], [vyber.kategorie, 'z tvojich kategórií']]
    .filter(([z]) => z.length).map(([z, n]) => `${z.length} ${n}`).join(' · ');
  const ukazka = casti.flatMap(([, z]) => z).slice(0, 3).map(z => `${skrat(String(z.produkt), 40)} ${zaCenu(z)}`).join(' · ');
  const pata = [['Zmeniť, čo ma zaujíma', WEB + '/ucet.html'], ['Odhlásiť sa', odhlasit], ['talira.sk', WEB], ['Podmienky', WEB + '/podmienky.html'], ['Ochrana údajov', WEB + '/ochrana-udajov.html']]
    .map(([n, u]) => `<a class="t" href="${esc(u)}" style="${PISMO}font-size:13px;color:#000000;white-space:nowrap;">${n}</a>`).join(' &nbsp;&nbsp; ');
  const dalsie = [
    [vyber.dalsieProdukty, `Ďalšie novinky z tvojho wishlistu: ${vyber.dalsieProdukty}. Nájdeš ich vo wishliste.`, WEB + '/wishlist.html'],
    [vyber.dalsieZnacky, `A ešte ${vyber.dalsieZnacky} ďalších zliav tvojich značiek na talira.sk.`, WEB],
  ].filter(([n]) => n > 0);
  const preco = 'Tento e-mail ti prišiel, lebo máš v účte zapnuté „Daj mi vedieť“. Ceny platili pri odoslaní, v e-shope sa mohli zmeniť.';

  const html = `<!doctype html><html lang="sk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${esc(predmet)}</title><style>${STYL}</style></head><body class="body" style="margin:0;padding:0;${plocha('#ffffff')}font-size:0;line-height:0;"><div style="display:none;max-height:0;overflow:hidden;font-size:1px;color:#ffffff;">${esc(ukazka)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${plocha('#ffffff')}font-size:14px;line-height:normal;"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;">
<tr><td><a href="${WEB}"><img src="${hlavicka}" width="560" alt="Talira – Nájdi zľavu, ktorú si zaslúžiš." style="display:block;border:0;width:100%;height:auto;"></a></td></tr>
<tr><td class="okraj" align="center" style="${plocha('#FFE6F2')}padding:20px 32px 22px;">${naBielej(`<div class="t" style="${SERIF}font-size:26px;line-height:1.25;color:#000000;">${uvod}</div><div class="j" style="${PISMO}padding-top:4px;font-size:13px;color:#5A5A5A;">${esc(zoznam)}</div>`)}</td></tr>
${casti.map(([n, z], i) => `<tr><td class="okraj" style="padding:26px 32px 0;${i ? 'border-top:2px solid #FF80BD;' : ''}">${naBielej(`<div class="t" style="${SERIF}font-style:italic;font-size:22px;color:#000000;">${esc(n)}</div>`)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${z.map((x, j) => produkt(x, i === 0 && j === 0, j === z.length - 1)).join('\n')}</table></td></tr>`).join('\n')}
${dalsie.map(([, veta, url]) => `<tr><td class="okraj" style="padding:22px 32px 0;">${naBielej(`<a class="t" href="${url}" style="${PISMO}font-size:14px;color:#000000;">${esc(veta)}</a>`)}</td></tr>`).join('')}
<tr><td class="okraj" style="padding:20px 32px 8px;border-top:2px solid #FF80BD;">${naBielej(`<div class="j" style="${PISMO}font-size:12px;line-height:1.6;color:#5A5A5A;">${esc(preco)}</div><div style="padding-top:8px;line-height:2;">${pata}</div>`)}</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    ...casti.flatMap(([n, z]) => [n.toUpperCase(), ...z.map(x => `- ${x.produkt} (${x.eshop}): ${cenaS(x)}${Number(x.zlavnene_percento) > 0 ? `, −${Math.round(x.zlavnene_percento)} %` : ''}${poznamka(x) ? `, ${poznamka(x)}` : ''}\n  ${bezpecna(x.odkaz_url) || WEB}`), '']),
    ...dalsie.flatMap(([, veta, url]) => [veta, url, '']), preco, `Odhlásiť sa: ${odhlasit}`,
  ].join('\n');
  return { predmet, html, text, odhlasit };
}
