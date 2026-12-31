import { createClient } from '@supabase/supabase-js';
import { appendFileSync } from 'node:fs';
import { generujMatchKey } from './matching.js';
import { MIN_ZLAVA_PERC } from './review-auto.js';
import { spracujPoBehu } from './po-behu.js';
import { lenZlavneneVarianty } from './varianty.js';
import { maOtazku } from './neiste.js';
import { nacitajVymazane, jeVymazany } from './vymazane.js';
import { nacitajVsetkyVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { ohranicParfum } from './parfum-cena.js';
import { sBrandom, nacitajSlovnik } from './znacka.js';

// Efektívna zľava (%) = väčšia z priamej zľavy a zľavy po kupóne (cena_po_kupone vs povodna_cena).
export function efektivnaZlava(r) {
  const priama = Number(r.zlavnene_percento) || 0;
  const poKupone = r.cena_po_kupone && r.povodna_cena
    ? Math.round((1 - r.cena_po_kupone / r.povodna_cena) * 100) : 0;
  return Math.max(priama, poKupone);
}
// true = ulož; chýbajúce % bez kupónu sa ukladá (review-auto ho nechá na ručnú kontrolu).
function splnaMinimumZlavy(r) {
  if (r.zlavnene_percento == null && !r.cena_po_kupone) return true;
  return efektivnaZlava(r) >= MIN_ZLAVA_PERC;
}

// Notino: 'odporucana' = zľava je len oproti odporúčanej cene; null staré označenie zmaže.
const lenNotinoTyp = r => (r.eshop === 'Notino' && 'akcia_typ' in r ? { akcia_typ: r.akcia_typ } : {});

// Parfumy len pod 1 € za 1 ml (parfum-cena.js). Vynechaný sa nepočíta ani ako videný, takže zverejnený
// parfum, ktorý zdražel, prejde do archívu (deaktivuj-nevidene.js). objem_ml nie je stĺpec v databáze.
function ohranicParfumy(rows) {
  return (rows || []).flatMap(r => {
    const { riadok, dovod } = ohranicParfum(r);
    if (!riadok) { console.log(`  Parfum neuložený: ${r.produkt} (${dovod})`); return []; }
    const { objem_ml, ...zvysok } = riadok;
    return [zvysok];
  });
}

// --bez-review: scraper po sebe nespustí zlučovanie, kategorizáciu, review-auto ani ai-review
// (na testovanie; záznamy ostanú v čakárni so status = 'new').
const BEZ_REVIEW = process.argv.includes('--bez-review');

// Nočný spúšťač nastaví TALIRA_VIDENE_SUBOR: store doň zapisuje URL zliav, ktoré scraper v tomto
// behu našiel (po filtri zľavy). Po úspešnom behu podľa toho nocny-beh.js deaktivuje zvyšok.
function zaznamenajVidene(rows) {
  const cesta = process.env.TALIRA_VIDENE_SUBOR;
  if (!cesta) return;
  try {
    const riadky = (rows || [])
      .filter(r => r && r.eshop && (r.odkaz_url || r.alza_url) && splnaMinimumZlavy(r))
      .map(r => JSON.stringify({ eshop: r.eshop, odkaz_url: r.odkaz_url || r.alza_url }));
    if (riadky.length) appendFileSync(cesta, riadky.join('\n') + '\n');
  } catch (e) {
    console.warn(`  WARN: zápis videných URL zlyhal: ${e.message}`);
  }
}

export function createStore({ zlucitNaKonci = !BEZ_REVIEW, kontrolovatNaKonci = !BEZ_REVIEW } = {}) {
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  // true, ak scraper_produkty nemá stĺpec popis (migrácia 20261201) — doplnPopisy sa potom preskočí
  let popisStlpecChyba = false;

  // Čas scrapu (stĺpec naposledy_scrapnute, migrácia 20261210). Bez migrácie sa vynechá a beh pokračuje.
  let scrapnuteStlpecChyba = false;
  const jeChybaScrapnute = e => /naposledy_scrapnute/i.test(e?.message || '');
  const sCasomScrapu = o => (scrapnuteStlpecChyba ? o : { ...o, naposledy_scrapnute: new Date().toISOString() });
  const bezCasuScrapu = rows => rows.map(({ naposledy_scrapnute, ...r }) => r);
  // Spustí zápis; ak padne na chýbajúcom stĺpci, zapamätá si to a zopakuje bez neho.
  async function sCasomAleboBez(zapis, data) {
    let vysl = await zapis(data);
    if (vysl?.error && jeChybaScrapnute(vysl.error)) {
      scrapnuteStlpecChyba = true;
      console.warn('  WARN: scraper_produkty nemá stĺpec naposledy_scrapnute — spusti migráciu 20261210_naposledy_scrapnute.sql');
      vysl = await zapis(Array.isArray(data) ? bezCasuScrapu(data) : bezCasuScrapu([data])[0]);
    }
    return vysl;
  }
  // Obnova cien už skontrolovaného riadku (status sa nemení).
  const obnovCeny = (upd, stlpec, hodnota) =>
    sCasomAleboBez(u => supabase.from('scraper_produkty').update(u).eq(stlpec, hodnota), sCasomScrapu(upd));

  // Lazy-loaded canonical category names
  let _kanonKategorie = null;
  // Lazy-loaded brand blocklist (eshop_vylucene_znacky): eshop → normalizované značky.
  // Načíta sa raz za beh scrapera (Promise sa zdieľa, aj pri paralelných volaniach).
  let _blocklistPromise = null;

  function _nacitajBlocklist() {
    if (!_blocklistPromise) _blocklistPromise = nacitajVsetkyVyluceneZnacky({ supabase });
    return _blocklistPromise;
  }

  // Vyhodí riadky, ktorých značka je vylúčená pre ich e-shop.
  // Produkty zmazané v admine (vymazane.js) sa znova neukladajú.
  let _vymazanePromise = null;
  async function _filtrujBlocklist(vstup) {
    if (!_vymazanePromise) _vymazanePromise = nacitajVymazane(supabase);
    const vymazane = await _vymazanePromise;
    const rows = vymazane.size ? vstup.filter(r => !jeVymazany(r, vymazane)) : vstup;
    if (rows.length < vstup.length) console.log(`  Zmazané v admine: vynechaných ${vstup.length - rows.length} produktov`);
    const blocklist = await _nacitajBlocklist();
    if (blocklist.size === 0) return rows;
    const ponechane = rows.filter(r =>
      !jeVylucenaZnacka({ znacka: r.znacka, produkt: r.produkt }, blocklist.get(r.eshop) || []));
    const vyhodene = rows.length - ponechane.length;
    if (vyhodene > 0) console.log(`  Brand blocklist: vynechaných ${vyhodene} produktov`);
    return ponechane;
  }

  // Značka oddelená od názvu („Značka - zvyšok“) – rovnako pre všetky e-shopy (znacka.js).
  // Notino a Vivantis ju majú v názve od e-shopu.
  let _slovnikPromise = null;
  async function _doplnZnacky(rows) {
    if (!_slovnikPromise) _slovnikPromise = nacitajSlovnik(supabase);
    const slovnik = await _slovnikPromise;
    return rows.map(r => (!r.produkt || ['Notino', 'Vivantis'].includes(r.eshop)) ? r
      : { ...r, produkt: sBrandom(r.produkt, { znacka: r.znacka || '', slovnik, hadaj: true }) });
  }

  async function _nacitajKanonicke() {
    if (_kanonKategorie) return _kanonKategorie;
    const { data } = await supabase
      .from('podkategorie_pravidla').select('kategoria').not('kategoria', 'is', null);
    const seen = new Set();
    _kanonKategorie = [];
    if (data) data.forEach(r => {
      if (r.kategoria && !seen.has(r.kategoria.toLowerCase())) {
        seen.add(r.kategoria.toLowerCase());
        _kanonKategorie.push(r.kategoria);
      }
    });
    return _kanonKategorie;
  }

  function _normalizujKategoriu(val, kanonList) {
    if (!val) return val;
    const low = val.trim().toLowerCase();
    const hit = kanonList.find(k => k.toLowerCase() === low);
    return hit !== undefined ? hit : val;
  }

  const store = {
    async autoRegistrujZnacky(znacky, kategoria) {
      if (!znacky || znacky.length === 0) return [];
      const { data } = await supabase
        .from('parfum_znacky_filter').select('znacka').eq('kategoria', kategoria);
      const existing = new Set((data || []).map(r => r.znacka));
      const nove = znacky.filter(z => z && !existing.has(z));
      if (nove.length === 0) return [];
      const rows = nove.map(z => ({ znacka: z, je_povolena: false, je_nova: true, kategoria }));
      const { error } = await supabase
        .from('parfum_znacky_filter')
        .upsert(rows, { onConflict: 'znacka,kategoria', ignoreDuplicates: true });
      if (error) throw error;
      return nove;
    },

    async upsertProdukty(vsetkyRows) {
      const vstupneRows = ohranicParfumy(vsetkyRows);
      zaznamenajVidene(vstupneRows);
      // Zľavy pod MIN_ZLAVA_PERC sa do databázy vôbec neukladajú (chýbajúce % sa ukladá,
      // review-auto ho nechá na ručnú kontrolu).
      const rows = await _doplnZnacky((vstupneRows || []).filter(splnaMinimumZlavy));
      if (vstupneRows && rows.length < vstupneRows.length) {
        console.log(`  (neuložené: ${vstupneRows.length - rows.length} produktov so zľavou pod ${MIN_ZLAVA_PERC} %)`);
      }
      if (rows.length === 0) return [];

      const kanonKategorie = await _nacitajKanonicke();

      // platna_do len keď ho e-shop uvádza (Alza dni…). Vymyslený dátum „+30 dní“ sa nepoužíva:
      // zľavy, ktoré scraper prestane vidieť, archivuje archivuj-stare.js / deaktivuj-nevidene.js (docs/scrapery.md).
      const defaultPlatna = null;

      const rowsPreFilter = rows.map(r => ({
        ...r,
        ...(Array.isArray(r.varianty) ? { varianty: lenZlavneneVarianty(r.varianty, r) } : {}),
        platna_do: r.platna_do || defaultPlatna,
        kategoria: _normalizujKategoriu(r.kategoria, kanonKategorie),
        // podkategória vždy s veľkým začiatočným písmenom (inak sa vo filtri zdvojuje)
        ...(r.podkategoria ? { podkategoria: r.podkategoria.charAt(0).toUpperCase() + r.podkategoria.slice(1) } : {}),
      }));

      // Brand blocklist: vynechaj produkty s vylúčenou značkou pre daný e-shop
      const rowsSDatumom = await _filtrujBlocklist(rowsPreFilter);

      // Schválené/publikované: len obnov dátum + ceny
      let naUpsert   = rowsSDatumom;
      let naObnovenie = [];
      try {
        const urls = [...new Set(rowsSDatumom.map(r => r.alza_url).filter(Boolean))];
        if (urls.length > 0) {
          const { data: existing, error: errSel } = await supabase
            .from('scraper_produkty').select('alza_url, status, stitky').in('alza_url', urls);
          if (!errSel && existing) {
            const kontrolovane = new Set(
              existing.filter(e => (e.status && e.status !== 'new') || maOtazku(e)).map(e => e.alza_url)
            );
            naUpsert    = rowsSDatumom.filter(r => !kontrolovane.has(r.alza_url));
            naObnovenie = rowsSDatumom.filter(r =>  kontrolovane.has(r.alza_url));
          }
        }
      } catch (e) {
        console.warn(`  WARN: overenie zlyhalo (${e.message}). Ukladam vsetky.`);
      }

      for (const row of naObnovenie) {
        const upd = row.platna_do ? { platna_do: row.platna_do } : {};
        if (row.nova_cena        != null) upd.nova_cena        = row.nova_cena;
        if (row.povodna_cena     != null) upd.povodna_cena     = row.povodna_cena;
        if (row.zlavnene_percento != null) upd.zlavnene_percento = row.zlavnene_percento;
        if (row.klubova_cena     != null) upd.klubova_cena     = row.klubova_cena;
        if (row.akcia_typ)                upd.akcia_typ        = row.akcia_typ;
        if (row.akcia_poznamka)           upd.akcia_poznamka   = row.akcia_poznamka;
        const { error: errUpd } = await obnovCeny(upd, 'alza_url', row.alza_url);
        if (errUpd) console.warn(`  WARN: obnova zlyhala pre ${row.alza_url}: ${errUpd.message}`);
      }

      if (naUpsert.length === 0) return [];
      const { data, error } = await sCasomAleboBez(
        rs => supabase.from('scraper_produkty').upsert(rs, { onConflict: 'alza_url' }).select('id, produkt, alza_url'),
        // značka slúži len na doplnenie názvu a blocklist; scraper_produkty taký stĺpec nemá
        naUpsert.map(({ znacka, ...r }) => sCasomScrapu(r)),
      );
      if (error) throw error;
      return data || [];
    },

    /**
     * Doplní popis (typ produktu z e-shopu) už uloženým riadkom, ktoré ho ešte nemajú.
     * Beží pri každom scrapovaní, takže sa postupne doplnia aj staré záznamy. Bez stĺpca `popis` nerobí nič.
     * @returns {number} počet doplnených riadkov
     */
    async doplnPopisy(rows) {
      if (popisStlpecChyba) return 0;
      let doplnene = 0;
      for (const r of rows || []) {
        const url = r && (r.odkaz_url || r.alza_url);
        if (!r || !r.popis || !url) continue;
        const { data, error } = await supabase.from('scraper_produkty')
          .update({ popis: r.popis }).eq('odkaz_url', url).is('popis', null).select('id');
        if (error) {
          if (/popis/i.test(error.message || '')) { popisStlpecChyba = true; return doplnene; }
          console.warn(`  WARN doplnenie popisu: ${error.message}`);
          continue;
        }
        doplnene += (data || []).length;
      }
      return doplnene;
    },

    /**
     * Nový katalógový flow — voláš namiesto upsertProdukty pre scrapery bežiace opakovane.
     *
     * Pre každý produkt:
     *   - Ak NIE JE v produkty_katalog → pošle do scraper_produkty na review (staging)
     *   - Ak JE v produkty_katalog:
     *       1. Aktualizuje metadáta (nazov, obrazok, kategoria)
     *       2. Vloží snapshot ceny do ceny_snapshots (jeden za deň)
     *       3. Ak je_schvaleny=true AND zľava ≥ 40 % → upsert do zlavy (je_aktivna=true)
     *       4. Ak je_schvaleny=true AND zľava < 40 % → deaktivuje v zlavy
     *
     * @param {Array} rows  Rovnaký formát ako upsertProdukty (odkaz_url alebo alza_url).
     * @returns {{ staging, snapshots, aktivovane, deaktivovane }}
     */
    async upsertDoKatalogu(vsetkyRows) {
      const rows = ohranicParfumy(vsetkyRows);
      if (!rows || rows.length === 0) {
        return { staging: 0, snapshots: 0, aktivovane: 0, deaktivovane: 0 };
      }
      zaznamenajVidene(rows);

      const ZLAVA_PRAH = 40;
      const kanonKategorie = await _nacitajKanonicke();
      const today = new Date().toISOString().split('T')[0];
      const defaultPlatna = null;   // žiadny vymyslený dátum (pozri vyššie)

      const normalized = (await _doplnZnacky(await _filtrujBlocklist(rows))).map(r => ({
        ...r,
        // len varianty vo veľkej zľave (varianty.js); null zmaže staré varianty v databáze
        ...(Array.isArray(r.varianty) ? { varianty: lenZlavneneVarianty(r.varianty, { ...r, odkaz_url: r.odkaz_url || r.alza_url }) } : {}),
        odkaz_url: r.odkaz_url || r.alza_url,
        kategoria: _normalizujKategoriu(r.kategoria, kanonKategorie),
        platna_do: r.platna_do || defaultPlatna,
      })).filter(r => r.odkaz_url);

      if (normalized.length === 0) return { staging: 0, snapshots: 0, aktivovane: 0, deaktivovane: 0 };

      // 1. Zisti ktoré odkaz_url už sú v katalógu
      const urls = [...new Set(normalized.map(r => r.odkaz_url))];
      const { data: existingKatalog, error: errLookup } = await supabase
        .from('produkty_katalog')
        .select('id, odkaz_url, je_schvaleny, je_aktivny')
        .in('odkaz_url', urls);
      if (errLookup) throw errLookup;

      const katalogMap = new Map((existingKatalog || []).map(k => [k.odkaz_url, k]));
      const known    = normalized.filter(r =>  katalogMap.has(r.odkaz_url));
      // Nové produkty so zľavou pod minimum (po zohľadnení kupónu) sa neukladajú.
      // Známe produkty ostávajú (snapshot ceny + prípadná deaktivácia v zlavy).
      const unknownVsetky = normalized.filter(r => !katalogMap.has(r.odkaz_url));
      const unknown  = unknownVsetky.filter(splnaMinimumZlavy);
      if (unknown.length < unknownVsetky.length) {
        console.log(`  (neuložené: ${unknownVsetky.length - unknown.length} nových produktov so zľavou pod ${MIN_ZLAVA_PERC} %)`);
      }

      // 2. Neznáme → scraper_produkty (staging na review)
      let staging = 0;
      if (unknown.length > 0) {
        // Notino staging riadky sú historicky kľúčované cez notino_url (alza_url = NULL).
        const stagingRows = unknown.map(r => ({
          ...(r.notino_url ? { notino_url: r.notino_url } : { alza_url: r.odkaz_url }),
          odkaz_url:         r.odkaz_url,
          eshop:             r.eshop,
          produkt:           r.produkt,
          nova_cena:         r.nova_cena,
          povodna_cena:      r.povodna_cena,
          zlavnene_percento: efektivnaZlava(r),
          ...lenNotinoTyp(r),
          kategoria:         r.kategoria,
          podkategoria:      r.podkategoria    || null,
          typ_parfumu:       r.typ_parfumu     || null,
          obrazok_url:       r.obrazok_url,
          platna_do:         r.platna_do,
          kupon_kod:         r.kupon_kod       || null,
          kupon_zlava_perc:  r.kupon_zlava_perc ?? null,
          cena_po_kupone:    r.cena_po_kupone  || null,
          eshop_akcia_id:    r.eshop_akcia_id  || null,
          status:            'new',
          ...(scrapnuteStlpecChyba ? {} : { naposledy_scrapnute: new Date().toISOString() }),
          // odtiene kozmetiky (rúže, make-upy…) — admin ich pri publikovaní prenesie do zlavy
          ...(Object.prototype.hasOwnProperty.call(r, 'varianty') ? { varianty: Array.isArray(r.varianty) && r.varianty.length ? r.varianty : null } : {}),
          // popis z e-shopu (typ produktu) — pre AI zaradenie a kontrolu; stĺpec pridáva migrácia 20261201
          ...(r.popis ? { popis: r.popis } : {}),
        }));
        const ulozStaging = async rows => {
          for (const k of ['alza_url', 'notino_url']) {
            const skupina = rows.filter(r => Object.prototype.hasOwnProperty.call(r, k));
            if (skupina.length === 0) continue;
            const { error } = await _upsertPoSkupinach(supabase, 'scraper_produkty', skupina, k);
            if (error) return { error };
          }
          return { error: null };
        };
        // Notino: ručne skontrolované riadky (status ≠ 'new': schválené, zamietnuté, publikované)
        // neprepisuj späť na 'new' – len im obnov ceny, platnosť a čas scrapu.
        // (2026-12-10: predtým sa úplne preskočili, takže „Čaká na publikovanie" ukazovalo staré ceny.)
        const notinoUrls = stagingRows.map(r => r.notino_url).filter(Boolean);
        if (notinoUrls.length > 0) {
          const { data: ex } = await supabase
            .from('scraper_produkty').select('notino_url, status, stitky').in('notino_url', notinoUrls);
          const kontrolovane = new Set((ex || []).filter(e => (e.status && e.status !== 'new') || maOtazku(e)).map(e => e.notino_url));
          for (let i = stagingRows.length - 1; i >= 0; i--) {
            const r = stagingRows[i];
            if (!kontrolovane.has(r.notino_url)) continue;
            stagingRows.splice(i, 1);
            const upd = r.platna_do ? { platna_do: r.platna_do } : {};
            for (const k of ['nova_cena', 'povodna_cena', 'zlavnene_percento']) {
              if (r[k] != null) upd[k] = r[k];
            }
            Object.assign(upd, lenNotinoTyp(r));
            const { error: errU } = await obnovCeny(upd, 'notino_url', r.notino_url);
            if (errU) console.warn(`  WARN obnova cien ${r.notino_url}: ${errU.message}`);
          }
        }
        // Alza a ostatné (kľúč alza_url): už skontrolované riadky (schválené, zamietnuté, publikované)
        // nevracaj na 'new' – len im obnov ceny a platnosť. (2026-12-07: beh Alza Dni vrátil 42 publikovaných na 'new'.)
        const alzaUrls = stagingRows.map(r => r.alza_url).filter(Boolean);
        for (let i = 0; i < alzaUrls.length; i += 200) {
          const { data: ex, error: errEx } = await supabase
            .from('scraper_produkty').select('alza_url, status, stitky').in('alza_url', alzaUrls.slice(i, i + 200));
          if (errEx) throw errEx;   // radšej nič neuložiť, než prepísať skontrolované
          const kontrolovane = new Set((ex || []).filter(e => (e.status && e.status !== 'new') || maOtazku(e)).map(e => e.alza_url));
          for (let j = stagingRows.length - 1; j >= 0; j--) {
            const r = stagingRows[j];
            if (!r.alza_url || !kontrolovane.has(r.alza_url)) continue;
            stagingRows.splice(j, 1);
            const upd = r.platna_do ? { platna_do: r.platna_do } : {};
            for (const k of ['nova_cena', 'povodna_cena', 'zlavnene_percento', 'kupon_kod', 'kupon_zlava_perc', 'cena_po_kupone']) {
              if (r[k] != null) upd[k] = r[k];
            }
            const { error: errU } = await obnovCeny(upd, 'alza_url', r.alza_url);
            if (errU) console.warn(`  WARN obnova cien ${r.alza_url}: ${errU.message}`);
          }
        }
        let { error: errS } = await sCasomAleboBez(ulozStaging, stagingRows);
        if (errS && /varianty/i.test(errS.message || '')) {
          // stĺpec scraper_produkty.varianty ešte neexistuje (migrácia 20261119) → ulož bez neho
          console.warn('  WARN: scraper_produkty nemá stĺpec varianty — spusti migráciu 20261119_scraper_produkty_varianty.sql');
          ({ error: errS } = await ulozStaging(stagingRows.map(({ varianty, ...rest }) => rest)));
        }
        if (errS && /popis/i.test(errS.message || '')) {
          console.warn('  WARN: scraper_produkty nemá stĺpec popis — spusti migráciu 20261201_scraper_produkty_popis.sql');
          ({ error: errS } = await ulozStaging(stagingRows.map(({ popis, ...rest }) => rest)));
        }
        if (errS) console.warn(`  WARN staging upsert: ${errS.message}`);
        else staging = stagingRows.length;
      }

      if (known.length === 0) return { staging, snapshots: 0, aktivovane: 0, deaktivovane: 0 };

      // 3. Aktualizuj metadáta v katalógu (paralelne, bez dotyku je_schvaleny/je_aktivny)
      await Promise.all(known.map(r => {
        const k = katalogMap.get(r.odkaz_url);
        const patch = {
          nazov:        r.produkt,
          kategoria:    r.kategoria,
          podkategoria: r.podkategoria || null,
          typ_parfumu:  r.typ_parfumu  || null,
        };
        if (r.obrazok_url) patch.obrazok_url = r.obrazok_url;
        return supabase.from('produkty_katalog').update(patch).eq('id', k.id);
      }));

      // 4. Batch insert snapshots (jeden za deň — UNIQUE(produkt_id, datum))
      const efektivnaZlavaMap = new Map();
      const snapshotRows = known.map(r => {
        const k = katalogMap.get(r.odkaz_url);
        const efektivnaZlava = r.cena_po_kupone && r.povodna_cena
          ? Math.round((1 - r.cena_po_kupone / r.povodna_cena) * 100)
          : (r.zlavnene_percento || 0);
        efektivnaZlavaMap.set(k.id, efektivnaZlava);
        return {
          produkt_id:        k.id,
          eshop:             r.eshop,
          datum:             today,
          cena:              r.nova_cena,
          povodna_cena:      r.povodna_cena,
          zlavnene_percento: r.zlavnene_percento || 0,
          kupon_kod:         r.kupon_kod       || null,
          cena_po_kupone:    r.cena_po_kupone  || null,
          eshop_akcia_id:    r.eshop_akcia_id  || null,
        };
      });

      const { error: errSnap } = await supabase
        .from('ceny_snapshots')
        .upsert(snapshotRows, { onConflict: 'produkt_id,datum' });
      if (errSnap) console.warn(`  WARN snapshots: ${errSnap.message}`);
      const snapshots = errSnap ? 0 : snapshotRows.length;

      // 5. Spravuj zlavy pre schválené produkty
      const approved = known.filter(r => katalogMap.get(r.odkaz_url).je_schvaleny);
      const toActivate   = [];
      const toDeactivate = [];

      for (const r of approved) {
        const k = katalogMap.get(r.odkaz_url);
        const efektivnaZlava = efektivnaZlavaMap.get(k.id) ?? (r.zlavnene_percento || 0);

        if (efektivnaZlava >= ZLAVA_PRAH) {
          toActivate.push({
            eshop:             r.eshop,
            odkaz_url:         r.odkaz_url,
            produkt_id:        k.id,
            produkt:           r.produkt,
            nova_cena:         r.cena_po_kupone || r.nova_cena,
            povodna_cena:      r.povodna_cena,
            zlavnene_percento: efektivnaZlava,
            ...lenNotinoTyp(r),
            kategoria:         r.kategoria,
            podkategoria:      r.podkategoria    || null,
            typ_parfumu:       r.typ_parfumu     || null,
            obrazok_url:       r.obrazok_url,
            platna_do:         r.platna_do,
            je_aktivna:        true,
            kupon_kod:         r.kupon_kod       || null,   // inak by ostal kód zo starej akcie
            eshop_akcia_id:    r.eshop_akcia_id  || null,
            ...(Object.prototype.hasOwnProperty.call(r, 'varianty') ? { varianty: Array.isArray(r.varianty) && r.varianty.length ? r.varianty : null } : {}),
          });
        } else if (k.je_aktivny) {
          toDeactivate.push({ url: r.odkaz_url, id: k.id });
        }
      }

      let aktivovane  = 0;
      let deaktivovane = 0;

      if (toActivate.length > 0) {
        const { error: errAkt } = await _upsertPoSkupinach(supabase, 'zlavy', toActivate, 'odkaz_url');
        if (errAkt) {
          console.warn(`  WARN aktivovane: ${errAkt.message}`);
        } else {
          aktivovane = toActivate.length;
          await supabase
            .from('produkty_katalog')
            .update({ je_aktivny: true })
            .in('id', toActivate.map(r => r.produkt_id));
        }
      }

      if (toDeactivate.length > 0) {
        const { error: errDeakt } = await supabase
          .from('zlavy')
          .update({ je_aktivna: false })
          .in('odkaz_url', toDeactivate.map(r => r.url));
        if (errDeakt) {
          console.warn(`  WARN deaktivovane: ${errDeakt.message}`);
        } else {
          deaktivovane = toDeactivate.length;
          await supabase
            .from('produkty_katalog')
            .update({ je_aktivny: false })
            .in('id', toDeactivate.map(r => r.id));
        }
      }

      // 6. Synchronizuj kanonické produkty (cross-shop matching)
      await _syncKanonicky(supabase, known, katalogMap);

      return { staging, snapshots, aktivovane, deaktivovane };
    },
  };

  // ── Automatické post-processing po skončení scrapera ────────────────────
  // Každý scraper, ktorý ukladá cez createStore(), dostane spoločný postup po behu (po-behu.js,
  // pravidlá v docs/scrapery.md): varianty, kategórie, schválenie so štítkami, kontrola kvality, obnova webu.
  // Nový scraper nemusí nič robiť — stačí použiť createStore().
  // Vypnutie jednotlivých krokov: createStore({ zlucitNaKonci: false, kontrolovatNaKonci: false }).
  if (zlucitNaKonci || kontrolovatNaKonci) {
    const dotknute = new Set();
    const zaciatokBehu = new Date().toISOString();
    // popis produktu z e-shopu (napr. Alza) -> napoveda pre AI zaradenie do kategorie; v DB sa neuklada
    const napovedy = new Map();
    for (const metoda of ['upsertProdukty', 'upsertDoKatalogu']) {
      const povodna = store[metoda];
      store[metoda] = async (rows, ...ostatne) => {
        for (const r of rows || []) {
          if (r && r.eshop) dotknute.add(r.eshop);
          if (r && r.popis) napovedy.set(r.odkaz_url || r.alza_url, r.popis);
        }
        return povodna(rows, ...ostatne);
      };
    }
    let spustene = false;
    process.on('beforeExit', async () => {
      if (spustene || dotknute.size === 0) return;
      spustene = true;
      // spoločný postup pre všetky e-shopy (po-behu.js): varianty, kategórie, schválenie, kontrola, obnova webu
      for (const eshop of dotknute) {
        await spracujPoBehu({ supabase, eshop, od: zaciatokBehu, napovedy, zlucit: zlucitNaKonci, kategorizovat: zlucitNaKonci, kontrolovat: kontrolovatNaKonci });
      }
    });
  }
  return store;
}

/**
 * Upsert, ktorý riadky s poľom `varianty` a bez neho pošle zvlášť. supabase-js pri
 * dávke zjednotí stĺpce a chýbajúce hodnoty by prepísal na NULL — takto produkt
 * bez odtieňov nezmaže varianty, ktoré mu admin zadal ručne.
 */
async function _upsertPoSkupinach(supabase, tabulka, rows, onConflict) {
  const sV   = rows.filter(r =>  Object.prototype.hasOwnProperty.call(r, 'varianty'));
  const bezV = rows.filter(r => !Object.prototype.hasOwnProperty.call(r, 'varianty'));
  for (const skupina of [bezV, sV]) {
    if (skupina.length === 0) continue;
    const { error } = await supabase.from(tabulka).upsert(skupina, { onConflict });
    if (error) return { error };
  }
  return { error: null };
}

/**
 * Pre každý known produkt nájde alebo vytvorí kanonický záznam
 * a aktualizuje produkty_katalog.kanonicky_produkt_id + match_key.
 */
async function _syncKanonicky(supabase, rows, katalogMap) {
  const kandidati = rows.map(r => {
    const k = katalogMap.get(r.odkaz_url);
    const result = generujMatchKey(r.produkt, r.brand || null);
    return result ? { row: r, katalogId: k.id, ...result } : null;
  }).filter(Boolean);

  if (kandidati.length === 0) return;

  const keys = [...new Set(kandidati.map(c => c.matchKey))];

  // Načítaj existujúce kanonické záznamy
  const { data: existing } = await supabase
    .from('kanonicky_produkty')
    .select('id, match_key')
    .in('match_key', keys);
  const kanonickyMap = new Map((existing || []).map(k => [k.match_key, k.id]));

  // Vytvor chýbajúce kanonické záznamy
  const noveKeys = keys.filter(k => !kanonickyMap.has(k));
  if (noveKeys.length > 0) {
    const noveRows = noveKeys.map(key => {
      const c = kandidati.find(c => c.matchKey === key);
      return {
        match_key:    key,
        family_key:   c.familyKey,
        variant_klic: c.variantKlic || null,
        brand:        c.row.brand || null,
        nazov:        c.row.produkt,
        typ_parfumu:  c.row.typ_parfumu || null,
        kategoria:    c.row.kategoria  || null,
      };
    });
    const { data: inserted, error } = await supabase
      .from('kanonicky_produkty')
      .upsert(noveRows, { onConflict: 'match_key' })
      .select('id, match_key');
    if (error) {
      console.warn(`  WARN kanonicky insert: ${error.message}`);
    } else {
      (inserted || []).forEach(k => kanonickyMap.set(k.match_key, k.id));
    }
  }

  // Aktualizuj produkty_katalog.kanonicky_produkt_id + match_key
  await Promise.all(kandidati.map(c => {
    const kanonId = kanonickyMap.get(c.matchKey);
    if (!kanonId) return Promise.resolve();
    return supabase
      .from('produkty_katalog')
      .update({ kanonicky_produkt_id: kanonId, match_key: c.matchKey })
      .eq('id', c.katalogId);
  }));
}