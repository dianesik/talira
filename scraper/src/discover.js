// Automaticke objavovanie Alza Dni sub-kategorii z event stranky.
// Navstivi CONFIG.alzaDniUrl, najde vsetky kategoriove linky a vrati ich
// vo formate { nazov, url } pre CONFIG.categories.

export async function odkryAlzaDniKategorie(fetcher, alzaDniUrl) {
  console.log(`[odkryvanie] Hladam Alza Dni kategorie na ${alzaDniUrl} ...`);
  let html;
  try {
    // Event stranka je JS-rendered - musime pockat dlhsie ako pri normalnych strankach.
    // Pouzijeme priamu navigaciu na fetcher.page s dlhsim cakaniem.
    const pg = fetcher.page;
    await pg.goto(alzaDniUrl, { waitUntil: 'networkidle', timeout: 90000 });
    await pg.waitForTimeout(3000);
    html = await pg.content();
  } catch (e) {
    console.warn(`[odkryvanie] Nepodarilo sa nacitat event stranku: ${e.message}`);
    return [];
  }

  // Najdi vsetky kategoriove linky na event stranke.
  // Alza Dni:    /{cesta}/alza-dni/{id}-e{N}.htm
  // Black Friday: /{kategoria}/black-friday/{id}-y0.htm
  const kategorie = [];
  const videne = new Set();

  function pridajZVzoru(regex, filter = null) {
    for (const m of html.matchAll(regex)) {
      const url = `https://www.alza.sk${m[1]}`;
      if (videne.has(url)) continue;
      if (filter && !filter(url)) continue;
      videne.add(url);
      kategorie.push({ nazov: odvodNazov(m[1]), url });
    }
  }

  // Vzor 1: Alza Dni sub-kategorie
  pridajZVzoru(/href="(\/[^"]*(?:alza-dni|alzadni)[^"]*-e\d+\.htm)"/gi);

  // Vzor 2: Black Friday sub-kategorie  /{slug}/black-friday/{id}-y0.htm
  if (kategorie.length === 0) {
    pridajZVzoru(/href="(\/[^"]*\/black-friday\/\d+-y0\.htm)"/gi);
  }

  // Vzor 3: genericke kategoriove stranky (fallback)
  if (kategorie.length === 0) {
    pridajZVzoru(
      /href="(\/[^"]*-e(\d+)\.htm)"/gi,
      url => !url.includes('-d') && !url.includes('recenzia')
    );
  }

  console.log(`[odkryvanie] Naslo sa ${kategorie.length} kategorii.`);
  if (kategorie.length > 0) {
    kategorie.forEach(k => console.log(`  - ${k.nazov}: ${k.url}`));
  }
  return kategorie;
}

function odvodNazov(href) {
  // /gaming/merchandise/alza-dni/18862622-e39.htm -> "gaming / merchandise"
  // /mobily.../black-friday/18890259-y0.htm       -> "mobily..."
  const cast = href
    .replace(/\/\d+-e\d+\.htm$/, '')      // alza-dni: /ID-eN.htm
    .replace(/\/\d+-y0\.htm$/, '')        // black-friday: /ID-y0.htm
    .replace(/\/[^/]+-e\d+\.htm$/, '')    // alza-dni: /slug-eN.htm
    .replace(/^\//, '')
    .replace(/\/alza-dni$/, '')
    .replace(/\/alzadni$/, '')
    .replace(/\/black-friday$/, '');
  return cast.split('/').map(capitalize).join(' / ') || href;
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ');
}
