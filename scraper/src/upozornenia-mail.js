// Vzhľad e-mailu s upozornením. Rovnaký štýl ako docs/emaily (biela, čierny rámik, ružová päta).
const WEB = 'https://talira.sk';
const LOGO = 'https://qqwxldgfhtnzkmcbdyfs.supabase.co/storage/v1/object/public/dokazy/emaily/logo.png';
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

function riadok(z) {
  const url = esc(bezpecna(z.odkaz_url) || WEB), img = bezpecna(z.obrazok_url), pozn = poznamka(z);
  const stara = Number(z.povodna_cena) > Number(z.nova_cena) ? ` <span style="color:#6A6A6A;text-decoration:line-through;font-weight:400;">${eur(z.povodna_cena)}</span>` : '';
  return `<tr><td style="padding:14px 0;border-bottom:1px solid #EAEAEA;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="84" valign="top">${img ? `<a href="${url}"><img src="${esc(img)}" width="72" alt="" style="display:block;border:0;width:72px;height:auto;"></a>` : ''}</td>
<td valign="top" style="font-family:Arial,sans-serif;font-size:14px;line-height:1.45;color:#000000;">
<a href="${url}" style="color:#000000;text-decoration:none;">${esc(z.produkt)}</a><br>
<span style="font-size:12px;color:#5A5A5A;">${esc(z.eshop)}</span><br>
<strong>${eur(z.nova_cena)}</strong>${stara}${Number(z.zlavnene_percento) > 0 ? ` <strong style="color:#C0003E;">−${Math.round(z.zlavnene_percento)} %</strong>` : ''}
${pozn ? `<br><span style="font-size:12px;color:#5A5A5A;">${esc(pozn)}</span>` : ''}<br>
<a href="${url}" style="font-size:13px;font-weight:bold;color:#000000;">Pozrieť v e-shope</a>
</td></tr></table></td></tr>`;
}

export const odkazOdhlasit = token => `${WEB}/.netlify/functions/odhlasit?t=${encodeURIComponent(token)}`;

/** @returns {{ predmet, html, text, odhlasit }} */
export function zostavUpozornenie(vyber, token) {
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
  const dalsie = vyber.dalsieZnacky ? `A ešte ${vyber.dalsieZnacky} ďalších zliav tvojich značiek na talira.sk.` : '';
  const preco = 'Tento e-mail ti prišiel, lebo máš v účte zapnuté „Daj mi vedieť“. Ceny platili pri odoslaní, v e-shope sa mohli zmeniť.';

  const html = `<!doctype html><html lang="sk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(predmet)}</title></head><body style="margin:0;background:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="500" cellpadding="0" cellspacing="0" style="width:100%;max-width:500px;border:1px solid #000000;background:#ffffff;">
<tr><td align="center" style="padding:30px 20px 22px;border-bottom:1px solid #EAEAEA;"><a href="${WEB}"><img src="${LOGO}" width="420" alt="Talira" style="display:block;border:0;width:100%;max-width:420px;height:auto;"></a></td></tr>
${casti.map(([n, z]) => `<tr><td style="padding:26px 30px 0;"><div style="font-family:Georgia,serif;font-size:22px;color:#000000;">${esc(n)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${z.map(riadok).join('')}</table></td></tr>`).join('\n')}
${dalsie ? `<tr><td style="padding:16px 30px 0;font-family:Arial,sans-serif;font-size:13px;"><a href="${WEB}" style="color:#000000;">${esc(dalsie)}</a></td></tr>` : ''}
<tr><td style="padding:24px 30px;font-family:Arial,sans-serif;font-size:12px;line-height:1.6;color:#5A5A5A;">${esc(preco)}<br><a href="${WEB}/ucet.html" style="color:#000000;">Zmeniť, čo ma zaujíma</a> &nbsp;·&nbsp; <a href="${esc(odhlasit)}" style="color:#000000;">Odhlásiť sa</a></td></tr>
<tr><td align="center" style="background:#FF80BD;border-top:1px solid #000000;padding:18px 10px;font-family:Arial,sans-serif;font-size:12px;"><a href="${WEB}" style="color:#000000;">talira.sk</a> &nbsp; <a href="${WEB}/podmienky.html" style="color:#000000;">Podmienky</a> &nbsp; <a href="${WEB}/ochrana-udajov.html" style="color:#000000;">Ochrana údajov</a></td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    ...casti.flatMap(([n, z]) => [n.toUpperCase(), ...z.map(x => `- ${x.produkt} (${x.eshop}): ${eur(x.nova_cena)}${Number(x.zlavnene_percento) > 0 ? `, −${Math.round(x.zlavnene_percento)} %` : ''}${poznamka(x) ? `, ${poznamka(x)}` : ''}\n  ${bezpecna(x.odkaz_url) || WEB}`), '']),
    ...(dalsie ? [dalsie, ''] : []), preco, `Odhlásiť sa: ${odhlasit}`,
  ].join('\n');
  return { predmet, html, text, odhlasit };
}
