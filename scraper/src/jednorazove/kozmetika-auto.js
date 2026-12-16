// kozmetika-auto.js — dvojkrokový review kozmetiky zo scraper_produkty
//
// Krok 1 — výpis (default):
//   node src/jednorazove/kozmetika-auto.js                # načítaj nové, navrhni kategórie, ulož queue
//   node src/jednorazove/kozmetika-auto.js --eshop Notino # len jeden eshop
//   node src/jednorazove/kozmetika-auto.js --limit 100    # max počet
//
// Krok 2 — publikovanie:
//   node src/jednorazove/kozmetika-auto.js --apply        # prečítaj queue, publikuj/zamietni
//
// Medzi krokmi: oprav kozmetika-queue.json podľa potreby (zmena kategorie,
// podkategorie, akcia → "publikovat" | "zamietnut" | "skip").

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const QUEUE_FILE = join(__dirname, '..', '..', 'kozmetika-queue.json');

const APPLY    = process.argv.includes('--apply');
const ESHOP_ARG = (() => { const i = process.argv.indexOf('--eshop'); return i !== -1 ? process.argv[i + 1] : 'all'; })();
const LIMIT     = (() => { const i = process.argv.indexOf('--limit'); return i !== -1 ? parseInt(process.argv[i + 1], 10) : null; })();

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Chyba: skopíruj scraper/.env.example → scraper/.env a vyplň kľúče.');
  process.exit(1);
}
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// ─── Whitelist kozmetických kategórií (hodnoty z scraperových adaptérov + normalizované) ──
// Notino: Kozmetika, Vlasy, Telo a kúpel, Makijáz, Sun, Znečiteľnenie
// Vivantis: Pleťová kozmetika, Telová kozmetika, Vlasová kozmetika, Dekoratívna kozmetika
// Normalizované (podkategorie_pravidla): Kozmetika (pleťová), Dezodoranty...
const KOZMETIKA_KATEGORIE = new Set([
  // ── Notino raw ────────────────────────────────────────────────────────────
  'kozmetika', 'vlasy', 'telo a kúpel', 'makijáz', 'makijaz', 'sun', 'znečiteľnenie',
  // ── Vivantis raw ─────────────────────────────────────────────────────────
  'pleťová kozmetika', 'pletova kozmetika',
  'telová kozmetika', 'telova kozmetika',
  'vlasová kozmetika', 'vlasova kozmetika',
  'dekoratívna kozmetika', 'dekorativna kozmetika',
  // ── Normalizované (z podkategorie_pravidla / store.js) ────────────────────
  'kozmetika (pleťová)', 'kozmetika (pletova)',
  'dezodoranty',
  'ostatné', 'ostatne',
  // ── Store-normalizované skrátené kategórie ────────────────────────────────
  'pleť', 'telo', 'vlasy', 'make-up', 'makeup', 'opaľovanie', 'opalovanie',
]);

function jeKozmetika(kategoria) {
  const k = (kategoria || '').trim().toLowerCase();
  return KOZMETIKA_KATEGORIE.has(k);
}

// ─── Kategorizačné pravidlá ───────────────────────────────────────────────────
// Každé pravidlo: { keywords, kategoria, podkategoria }
// Prvý match vyhráva — poradie je dôležité.
const KATEGORIE_PRAVIDLA = [
  // ── Dezodoranty (pred telovými, lebo body spray môže byť deo aj telová) ──
  { keywords: ['dezodorant', 'deodorant', 'antiperspirant', 'deo spray', 'deo roll'], kategoria: 'Dezodoranty', podkategoria: null },

  // ── Opaľovanie (pred pleťovými, lebo SPF sérum by spadlo do sér) ──────────
  { keywords: ['spf ', 'opaľovac', 'opalovac', 'sunscreen', 'sun cream', 'sun milk', 'after sun', 'bronzer spf', 'solar'], kategoria: 'Kozmetika (pleťová)', podkategoria: 'Opaľovanie' },

  // ── Pleťová kozmetika ─────────────────────────────────────────────────────
  { keywords: ['micelárna', 'micelarna', 'odličovač', 'odlikova', 'make-up remover', 'makeup remover', 'čistiaca voda', 'čistiaca pena', 'čistiaci gél', 'cleanser', 'face wash', 'čistiaci mlieko'], kategoria: 'Kozmetika (pleťová)', podkategoria: 'Čistiaca kozmetika' },
  { keywords: ['pleťové sérum', 'pletove serum', 'sérum na tvár', 'serum na tvar', 'face serum', 'očné sérum', 'retinol', 'niacinamid', 'hyaluronové sérum', 'vitamin c sérum', 'peptid sérum', 'kyselina glykolová', 'kyselina salicylová'], kategoria: 'Kozmetika (pleťová)', podkategoria: 'Pleťové séra' },
  { keywords: ['pleťová maska', 'pletova maska', 'face mask', 'sheet mask', 'maska na tvár', 'maska na tvar'], kategoria: 'Kozmetika (pleťová)', podkategoria: 'Maska na tvár' },
  { keywords: ['pleťový krém', 'pletovy krem', 'denný krém', 'nočný krém', 'očný krém', 'moisturizer', 'hydratačný krém na tvár', 'face cream', 'anti-aging', 'anti aging', 'antiwrinkle', 'anti-wrinkle', 'spevňujúci krém'], kategoria: 'Kozmetika (pleťová)', podkategoria: 'Hydratácia' },
  { keywords: ['tónovac', 'tonovac', 'toner', 'micelárny toner'], kategoria: 'Kozmetika (pleťová)', podkategoria: 'Čistiaca kozmetika' },

  // ── Telová kozmetika ──────────────────────────────────────────────────────
  { keywords: ['peeling', 'body scrub', 'telový peeling', 'exfoliant'], kategoria: 'Telová kozmetika', podkategoria: 'Peelingy' },
  { keywords: ['sprchový gél', 'sprchovaci gel', 'shower gel', 'sprchový krém', 'kúpeľová pena', 'kupelova pena', 'kúpeľová soľ', 'kupelova sol', 'sprchový olej', 'shower oil'], kategoria: 'Telová kozmetika', podkategoria: 'Sprchové gély' },
  { keywords: ['telové mlieko', 'telove mlieko', 'body lotion', 'body milk', 'telový krém', 'telovy krem', 'body cream', 'body butter', 'body oil', 'telový olej', 'telova vona', 'telová hmla'], kategoria: 'Telová kozmetika', podkategoria: 'Telové mlieko a krémy' },

  // ── Vlasová kozmetika ──────────────────────────────────────────────────────
  { keywords: ['vlasová maska', 'vlasova maska', 'hair mask', 'maska na vlasy', 'vlasový balzam', 'kondicionér', 'conditioner', 'hair conditioner', 'balzam na vlasy'], kategoria: 'Vlasová kozmetika', podkategoria: 'Kondicionéry' },
  { keywords: ['suchý šampón', 'suchy sampon', 'dry shampoo', 'sec shampoo'], kategoria: 'Vlasová kozmetika', podkategoria: 'Suché šampóny' },
  { keywords: ['šampón', 'sampon', 'shampoo', 'hair shampoo'], kategoria: 'Vlasová kozmetika', podkategoria: 'Šampóny' },
  { keywords: ['vlasové sérum', 'vlasovy olej', 'hair serum', 'hair oil', 'olej na vlasy', 'sérum na vlasy', 'mlieko na vlasy', 'hair milk', 'proti vypadávaniu', 'proti vypadavaniu', 'hair loss'], kategoria: 'Vlasová kozmetika', podkategoria: 'Vlasové séra' },
  { keywords: ['farba na vlasy', 'hair color', 'hair colour', 'hair dye', 'farbenie vlasov', 'tónovacia farba', 'tonovacia farba'], kategoria: 'Vlasová kozmetika', podkategoria: 'Farby na vlasy' },
  { keywords: ['lak na vlasy', 'hairspray', 'gél na vlasy', 'vosk na vlasy', 'stylingový', 'styling', 'heat protectant', 'tvarujúci', 'objemový sprej'], kategoria: 'Vlasová kozmetika', podkategoria: 'Stylingové produkty' },

  // ── Dekoratívna kozmetika ──────────────────────────────────────────────────
  { keywords: ['rúž', 'rtěnka', 'lip gloss', 'lesk na pery', 'lip liner', 'lip balm', 'lip oil', 'lip tint'], kategoria: 'Dekoratívna kozmetika', podkategoria: 'Rúže a lesky' },
  { keywords: ['eyeliner', 'očná linka', 'očna linka', 'kajal', 'eye liner', 'očné linky'], kategoria: 'Dekoratívna kozmetika', podkategoria: 'Očná linka' },
  { keywords: ['mascara', 'maskara', 'riasenka', 'mihalnice', 'false lash', 'umelé mihalnice'], kategoria: 'Dekoratívna kozmetika', podkategoria: 'Riasenky a mihalnice' },
  { keywords: ['akrylový', 'akrylova', 'acrylic nails', 'nail extension', 'nail kit', 'quick dip', 'dip powder', 'manikúra sada'], kategoria: 'Dekoratívna kozmetika', podkategoria: 'Nechty' },
  { keywords: ['lak na nechty', 'nail polish', 'nail lacquer', 'nail gel', 'nail colour'], kategoria: 'Dekoratívna kozmetika', podkategoria: 'Laky na nechty' },
  { keywords: ['foundation', 'nadácia', 'nadacia', 'puder', 'powder', 'bb cream', 'cc cream', 'tinted moisturizer', 'bronzer', 'rozjasňovač', 'blush', 'concealer', 'primer', 'setting spray'], kategoria: 'Dekoratívna kozmetika', podkategoria: 'Nadácie a pudre' },
  { keywords: ['očné tiene', 'ocne tiene', 'eyeshadow', 'eye shadow', 'paletka tieňov', 'highlight'], kategoria: 'Dekoratívna kozmetika', podkategoria: 'Očné tiene' },
];

function detekujKategoriu(produkt, kategoria) {
  const n = (produkt || '').toLowerCase();
  const k = (kategoria || '').toLowerCase();

  for (const pravidlo of KATEGORIE_PRAVIDLA) {
    if (pravidlo.keywords.some(kw => n.includes(kw.toLowerCase()))) {
      return { kategoria: pravidlo.kategoria, podkategoria: pravidlo.podkategoria, zdroj: 'keyword' };
    }
  }

  // Fallback: skús odvodiť z raw kategórie scrapera
  if (k.includes('šampón') || k.includes('sampon')) return { kategoria: 'Vlasová kozmetika', podkategoria: 'Šampóny', zdroj: 'kat' };
  if (k.includes('kondicionér') || k.includes('conditioner')) return { kategoria: 'Vlasová kozmetika', podkategoria: 'Kondicionéry', zdroj: 'kat' };
  if (k.includes('sprchov')) return { kategoria: 'Telová kozmetika', podkategoria: 'Sprchové gély', zdroj: 'kat' };
  if (k.includes('telový') || k.includes('body')) return { kategoria: 'Telová kozmetika', podkategoria: 'Telové mlieko a krémy', zdroj: 'kat' };
  if (k.includes('pleťov') || k.includes('tvar')) return { kategoria: 'Kozmetika (pleťová)', podkategoria: null, zdroj: 'kat' };
  if (k.includes('vlasov') || k.includes('hair')) return { kategoria: 'Vlasová kozmetika', podkategoria: null, zdroj: 'kat' };
  if (k.includes('make') || k.includes('dekorat') || k.includes('rúž') || k.includes('mascara')) return { kategoria: 'Dekoratívna kozmetika', podkategoria: null, zdroj: 'kat' };
  if (k.includes('deo') || k.includes('antiperspirant')) return { kategoria: 'Dezodoranty', podkategoria: null, zdroj: 'kat' };

  return { kategoria: null, podkategoria: null, zdroj: null };
}

// ─── Krok 1: načítaj a vypíš ──────────────────────────────────────────────────
async function krok1Vypis() {
  let q = supabase
    .from('scraper_produkty')
    .select('*') // vrátane varianty (odtiene), ak stĺpec existuje
    .eq('status', 'new')
    .order('id');
  if (ESHOP_ARG !== 'all') q = q.eq('eshop', ESHOP_ARG);
  if (LIMIT) q = q.limit(LIMIT);

  const { data: vsetky, error } = await q;
  if (error) throw new Error('Chyba načítania: ' + error.message);

  const kozmetika = vsetky.filter(p => jeKozmetika(p.kategoria));
  const ostatne   = vsetky.filter(p => !jeKozmetika(p.kategoria));
  console.log(`Nových produktov celkom: ${vsetky.length}`);
  console.log(`Z toho kozmetika (podľa kategórie): ${kozmetika.length}`);
  if (ostatne.length > 0) {
    const skupiny = [...new Set(ostatne.map(p => p.kategoria || '(bez kat)'))].join(', ');
    console.log(`Preskočené (iná kategória): ${ostatne.length} — ${skupiny}`);
  }
  if (kozmetika.length === 0) { console.log('Nič na spracovanie.'); return; }

  const queue = kozmetika.map(p => {
    const det = detekujKategoriu(p.produkt, p.kategoria);
    return {
      id:                p.id,
      produkt:           p.produkt,
      eshop:             p.eshop,
      nova_cena:         p.nova_cena,
      povodna_cena:      p.povodna_cena,
      zlavnene_percento: p.zlavnene_percento,
      kategoria_scraper: p.kategoria || null,
      kategoria:         det.kategoria || p.kategoria || null,
      podkategoria:      p.podkategoria || det.podkategoria || null,
      akcia:             det.kategoria && det.podkategoria ? 'publikovat' : 'skip',
      poznamka:          det.kategoria && det.podkategoria ? '' : 'doplň kategoria/podkategoria',
      odkaz_url:         p.odkaz_url || p.alza_url || null,
      obrazok_url:       p.obrazok_url || null,
      ...(Array.isArray(p.varianty) && p.varianty.length ? { varianty: p.varianty } : {}),
    };
  });

  writeFileSync(QUEUE_FILE, JSON.stringify(queue, null, 2), 'utf8');

  const pub  = queue.filter(r => r.akcia === 'publikovat').length;
  const skip = queue.filter(r => r.akcia === 'skip').length;
  console.log(`Queue: ${queue.length} produktov (${pub} publikovať, ${skip} doplniť) → ${QUEUE_FILE}`);
}

// ─── Krok 2: aplikuj queue ────────────────────────────────────────────────────
async function krok2Apply() {
  console.log('\n' + '='.repeat(70));
  console.log('KOZMETIKA REVIEW — apply');
  console.log('='.repeat(70));

  let queue;
  try {
    queue = JSON.parse(readFileSync(QUEUE_FILE, 'utf8'));
  } catch {
    console.error(`Chyba: kozmetika-queue.json nenájdená alebo neplatná.`);
    console.error('Spusti najprv: node src/jednorazove/kozmetika-auto.js');
    process.exit(1);
  }

  const naPub    = queue.filter(r => r.akcia === 'publikovat');
  const naZam    = queue.filter(r => r.akcia === 'zamietnut');
  const naSkip   = queue.filter(r => !['publikovat', 'zamietnut'].includes(r.akcia));
  console.log(`Queue: ${queue.length} produktov | ${naPub.length} pub | ${naZam.length} zam | ${naSkip.length} skip`);

  const stats = { publikovane: 0, zamietnute: 0, duplikaty: 0, chyby: 0 };

  // Zamietnutia
  for (const r of naZam) {
    const { error } = await supabase.from('scraper_produkty').update({ status: 'rejected' }).eq('id', r.id);
    if (error) { console.error(`  ! ID ${r.id} zamietnutie zlyhalo: ${error.message}`); stats.chyby++; }
    else { console.log(`  ✗ [${r.id}] ZAMIETNUTÉ`); stats.zamietnute++; }
  }

  // Publikovania
  for (const r of naPub) {
    if (!r.kategoria) {
      console.log(`  ? [${r.id}] preskočené — chýba kategoria: ${r.produkt.substring(0, 50)}`);
      stats.chyby++;
      continue;
    }

    // Kontrola duplikátu
    const url = r.odkaz_url;
    if (url) {
      const { data: ex } = await supabase.from('zlavy').select('id').eq('odkaz_url', url).eq('je_aktivna', true).limit(1);
      if (ex && ex.length > 0) {
        console.log(`  — [${r.id}] duplikát, preskočené`);
        await supabase.from('scraper_produkty').update({ status: 'published' }).eq('id', r.id);
        stats.duplikaty++;
        continue;
      }
    }

    const zlavaRow = {
      produkt:           r.produkt,
      eshop:             r.eshop,
      kategoria:         r.kategoria,
      podkategoria:      r.podkategoria || null,
      typ_parfumu:       null,
      nova_cena:         r.nova_cena,
      povodna_cena:      r.povodna_cena,
      zlavnene_percento: r.zlavnene_percento,
      obrazok_url:       r.obrazok_url || null,
      odkaz_url:         url || null,
      platna_do:         null,
      je_aktivna:        true,
      ...(Array.isArray(r.varianty) && r.varianty.length ? { varianty: r.varianty } : {}),
    };

    const { error: errI } = await supabase.from('zlavy').insert(zlavaRow);
    if (errI) {
      console.error(`  ! [${r.id}] chyba publikovania: ${errI.message}`);
      stats.chyby++;
      continue;
    }

    await supabase.from('scraper_produkty').update({
      status:       'published',
      published_at: new Date().toISOString(),
      kategoria:    r.kategoria,
      podkategoria: r.podkategoria || null,
    }).eq('id', r.id);

    console.log(`  ✓ [${r.id}] PUBLIKOVANÉ → ${r.kategoria} / ${r.podkategoria || '—'} | ${r.produkt.substring(0, 50)}`);
    stats.publikovane++;
  }

  if (naSkip.length > 0) {
    console.log(`\n  Preskočené (akcia=skip): ${naSkip.length}`);
    for (const r of naSkip) console.log(`    [${r.id}] ${r.produkt.substring(0, 50)}`);
  }

  console.log('\n' + '='.repeat(70));
  console.log('SÚHRN:');
  console.log(`  ✓ Publikované:  ${stats.publikovane}`);
  console.log(`  ✗ Zamietnuté:   ${stats.zamietnute}`);
  console.log(`  — Duplikáty:    ${stats.duplikaty}`);
  console.log(`  ! Chyby:        ${stats.chyby}`);
  console.log(`  · Skip:         ${naSkip.length}`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────
if (APPLY) {
  krok2Apply().catch(e => { console.error(e); process.exit(1); });
} else {
  krok1Vypis().catch(e => { console.error(e); process.exit(1); });
}
