// Auto-review skript pre produkty z Skenera.
// Skontroluje brand, doplní kategóriu/podkategóriu/typ_parfumu a publikuje.
//
// Použitie:
//   node src/review-auto.js                     # spracuj Vivantis parfumy
//   node src/review-auto.js --dry-run            # len výpis, žiadne zmeny
//   node src/review-auto.js --eshop Notino       # iný eshop
//   node src/review-auto.js --eshop all          # všetky eshopy

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { priradPodkategoriu, priradZPravidiel } from '../filters.js';

const DRY_RUN = process.argv.includes('--dry-run');
const ESHOP_ARG = (() => {
  const i = process.argv.indexOf('--eshop');
  return i !== -1 ? process.argv[i + 1] : 'Vivantis';
})();

// ─── Supabase ──────────────────────────────────────────────────────────────
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Chyba: skopíruj scraper/.env.example → scraper/.env a vyplň kľúče.');
  process.exit(1);
}
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// ─── Podkategórie z DB ─────────────────────────────────────────────────────
async function nacitajPodkatPravidlaZDB() {
  try {
    const { data, error } = await supabase
      .from('podkategorie_pravidla')
      .select('kategoria, podkategoria, keywords, poradie')
      .order('poradie');
    if (error || !data || data.length === 0) return null;
    console.log(`  Podkategórie: ${data.length} pravidiel načítaných z DB.`);
    return data;
  } catch (e) {
    console.warn(`  WARN: pravidlá z DB sa nenačítali (${e.message}). Používam zabudované.`);
    return null;
  }
}

// ─── Normalizácia textu (diakritika, medzery) ──────────────────────────────
function norm(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// ─── Brand kontrola ────────────────────────────────────────────────────────
async function nacitajPovoleneBrandy() {
  const { data, error } = await supabase
    .from('parfum_znacky_filter')
    .select('znacka')
    .eq('je_povolena', true)
    .eq('kategoria', 'parfum');
  if (error) throw new Error('Chyba načítania brandov: ' + error.message);
  return data.map(r => norm(r.znacka));
}

function jeParfumBrandPovoleny(nazov, povolene) {
  if (povolene.length === 0) return true;
  const n = norm(nazov);
  return povolene.some(z => n.includes(z));
}

// ─── Detekcia typ_parfumu z názvu produktu ─────────────────────────────────
function detectTypParfumu(nazov) {
  const n = nazov.toLowerCase();
  // EDP — slovo "edp" kdekoľvek (aj na konci "- EDP" alebo "- EDP (plnitelná)")
  if (
    n.includes('eau de parfum') || /\bedp\b/.test(n) ||
    n.includes('parfumová voda') || n.includes('extrait de parfum') ||
    n.includes('pure parfum') || n.includes('parfum spray') ||
    n.includes('parfum intense') || n.includes('parfumovaná voda') ||
    n.includes('parfumový extrakt') || n.includes('parfumovaný extrakt') ||
    /[-–]\s*parfém\s*$/.test(n) || n.endsWith(' parfém')
  ) return 'EDP';
  if (
    n.includes('eau de toilette') || /\bedt\b/.test(n) ||
    n.includes('toaletná voda') || n.includes('toilette spray')
  ) return 'EDT';
  if (
    n.includes('eau de cologne') || /\bedc\b/.test(n) ||
    n.includes('kolínska voda') ||
    (n.includes('cologne') && !n.includes('eau de'))
  ) return 'EDC';
  if (
    n.includes('telová vôňa') || n.includes('telová hmla') ||
    n.includes('body lotion') || n.includes('body cream') ||
    n.includes('body splash') || n.includes('body mist') || n.includes('body spray') ||
    n.includes('sprchový gél') || n.includes('shower gel')
  ) return 'Telová vôňa';
  return null;
}

// ─── Detekcia pohlavia (podkategória) ──────────────────────────────────────
function detectPodkategoria(nazov) {
  const n = nazov.toLowerCase();

  const unisex = [
    'unisex', 'gender neutral', 'for all', 'men & women', 'women & men',
    'jardin ', 'un jardin', 'eau de basilic', 'eau des merveilles',
    'blu mediterraneo', 'aqua paradisi', 'costa azzurra',
    'khamrah', '24 carat', 'molecul', 'parole d',
  ];
  if (unisex.some(kw => n.includes(kw))) return 'Unisex';

  const fem = [
    'pour femme', 'for her', 'for women', "women's", ' women ', ' woman',
    'dámsk', 'pre ženy', 'femme', 'lady ', 'miss ',
    'mademoiselle', 'coco ', 'cherie', 'mon paris', 'la vie est belle',
    'chance ', 'allure ', "j'adore", 'jadore', 'olympéa', 'olympea',
    'flowerbomb', 'idôle', 'idole', ' si ', 'acqua di gioia', 'insolence',
    'bloom ', 'blossom', 'fleur ', 'pearl ', 'satin ',
    ' elle ', 'light blue', 'dolce eau', 'guilty pour femme', 'poison',
    'bright crystal', 'crystal noir', 'black opium', 'libre', 'mon guerlain',
    'gucci bloom', 'flora ', 'bamboo', 'guilty woman', 'feminity',
    'my way', 'mon jasmin', 'amazing grace', 'daisy', 'dot ', 'honey ',
    'lolita lempicka', 'cacharel', 'amor amor', 'nina ', 'ricci ',
    // rozšírené
    ' donna', 'goddess', 'her majesty', 'feminite', 'féminité',
    'ma vie', 'la petite robe', 'all of me', 'aqua allegoria',
    'peony', 'ginza', 'yara ', 'ansaam', 'hayaati', 'eclaire',
    'zikra', 'be delicious', 'devotion', 'fleurs d', 'seductive',
    'laylati', 'ishq al shuyukh silver',
  ];
  if (fem.some(kw => n.includes(kw))) return 'Dámske';

  const masc = [
    'pour homme', 'for him', 'for men', "men's", ' homme', ' man ',
    'pánsk', 'pre mužov', 'sir ', 'monsieur',
    'sauvage', 'adventure', 'invictus', 'bleu de', 'blu de',
    'gentleman', ' sport ', 'spicebomb', 'stronger with you',
    'terre d', 'le male', 'ultra male', 'bad boy',
    '1 million', 'one million', 'guilty homme',
    'acqua di giò', 'acqua di gio', 'acqua pour homme',
    'diesel only the brave', 'eternity for men', 'ck one shock for him',
    'dark rebel', 'fahrenheit', 'drakkar',
    // rozšírené
    'boss bottled', 'winners trophy', 'tony iommi', 'bottled infinite',
  ];
  if (masc.some(kw => n.includes(kw))) return 'Pánske';

  return null;
}

// ─── Je parfumový produkt? ──────────────────────────────────────────────────
function jeParfum(kategoria, nazov) {
  const k = (kategoria || '').toLowerCase();
  const n = (nazov || '').toLowerCase();

  // Vylúč kozmetické produkty ktoré nie sú parfémy
  const kozmetika = ['sérum', 'serum', 'krém', 'krem', 'pleťov', 'toner', 'micelár',
    'čistiaci', 'maska ', 'maska,', 'peeling', 'spf ', 'hydratačn', 'anti-aging',
    'antiwrinkle', 'retinol', 'niacinamid', 'hyaluron'];
  if (kozmetika.some(kw => n.includes(kw))) return false;

  return k.includes('parfum') || k.includes('parfém') || k === 'parfémy' ||
    n.includes('eau de') || n.includes('parfumová voda') || n.includes('toaletná voda') ||
    n.includes('parfum spray') || n.includes('parfumovaná voda');
}

// ─── Hlavná funkcia ────────────────────────────────────────────────────────
async function reviewPerfumes() {
  console.log('\n' + '='.repeat(60));
  console.log(`AUTO REVIEW — ${ESHOP_ARG}${DRY_RUN ? ' [DRY-RUN]' : ''}`);
  console.log('='.repeat(60));

  // 1. Načítaj povolené brandy + pravidlá podkategórií
  const [povolene, podkatPravidla] = await Promise.all([
    nacitajPovoleneBrandy(),
    nacitajPodkatPravidlaZDB(),
  ]);
  console.log(`Povolených brandov v DB: ${povolene.length}`);

  // 2. Načítaj nové produkty
  let q = supabase
    .from('scraper_produkty')
    .select('id, produkt, eshop, kategoria, podkategoria, typ_parfumu, nova_cena, povodna_cena, zlavnene_percento, obrazok_url, odkaz_url, alza_url, varianty')
    .eq('status', 'new');
  if (ESHOP_ARG !== 'all') q = q.eq('eshop', ESHOP_ARG);

  const { data: produkty, error } = await q;
  if (error) throw new Error('Chyba načítania: ' + error.message);

  const parfumy = produkty.filter(p => jeParfum(p.kategoria, p.produkt));
  const ostatne = produkty.filter(p => !jeParfum(p.kategoria, p.produkt));
  console.log(`Nové produkty: ${produkty.length} celkom | ${parfumy.length} parfumov | ${ostatne.length} ostatných`);

  const stats = { publikovane: 0, zamietnuteNoBrand: 0, nechaneManualne: 0, doplnene: 0, chyby: 0 };
  const manualneLog = [];

  for (const p of parfumy) {
    console.log(`\n  ${p.produkt}`);

    // 3. Skontroluj brand
    if (!jeParfumBrandPovoleny(p.produkt, povolene)) {
      console.log('    ✗ ZAMIETNUTÉ — brand nie je v zozname povolených');
      if (!DRY_RUN) {
        await supabase.from('scraper_produkty').update({ status: 'rejected' }).eq('id', p.id);
      }
      stats.zamietnuteNoBrand++;
      continue;
    }

    // 4. Doplň polia
    const kategoria   = 'Parfémy';
    const typParfumu  = p.typ_parfumu  || detectTypParfumu(p.produkt);
    const podkat      = p.podkategoria || detectPodkategoria(p.produkt);

    console.log(`    Brand: ✓ | Typ: ${typParfumu || '?'} | Pohlavie: ${podkat || '?'}`);

    // 5. Ak pohlavie neznáme → aktualizuj polia, nechaj na manuál
    if (!podkat) {
      console.log('    ⚠ Ponechané na manuálne schválenie — neznáme pohlavie');
      if (!DRY_RUN) {
        await supabase.from('scraper_produkty').update({
          kategoria,
          typ_parfumu: typParfumu || null,
          platna_do: null,
        }).eq('id', p.id);
      }
      stats.nechaneManualne++;
      manualneLog.push(p.produkt);
      continue;
    }

    // 6. Kontrola duplikátu v zlavy
    if (!DRY_RUN) {
      const url = p.odkaz_url || p.alza_url;
      if (url) {
        const { data: existing } = await supabase
          .from('zlavy').select('id').eq('odkaz_url', url).eq('je_aktivna', true).limit(1);
        if (existing && existing.length > 0) {
          console.log('    — Preskočené — produkt je už aktívny v zlavy');
          await supabase.from('scraper_produkty').update({ status: 'published' }).eq('id', p.id);
          continue;
        }
      }
    }

    // 7. Publikuj
    const zlavaRow = {
      produkt:           p.produkt,
      eshop:             p.eshop,
      kategoria,
      podkategoria:      podkat,
      typ_parfumu:       typParfumu || null,
      nova_cena:         p.nova_cena,
      povodna_cena:      p.povodna_cena,
      zlavnene_percento: p.zlavnene_percento,
      obrazok_url:       p.obrazok_url || null,
      odkaz_url:         p.odkaz_url || p.alza_url || null,
      platna_do:         null,   // Vivantis: žiadna platnosť
      je_aktivna:        true,
      // veľkosti / vône toho istého parfumu (zlúčené v čakárni)
      ...(Array.isArray(p.varianty) && p.varianty.length ? { varianty: p.varianty } : {}),
    };

    if (!DRY_RUN) {
      const { error: errI } = await supabase.from('zlavy').insert(zlavaRow);
      if (errI) {
        console.log(`    ✗ Chyba publikovania: ${errI.message}`);
        stats.chyby++;
        continue;
      }
      await supabase.from('scraper_produkty').update({
        status:       'published',
        published_at: new Date().toISOString(),
        kategoria,
        podkategoria: podkat,
        typ_parfumu:  typParfumu || null,
        platna_do:    null,
      }).eq('id', p.id);
    }

    console.log(`    ✓ PUBLIKOVANÉ → ${kategoria} / ${podkat} / ${typParfumu || 'bez typu'}`);
    stats.publikovane++;
  }

  console.log(`\nOstatné produkty (${ostatne.length}) — preskočené, riešia sa zvlášť.`);

  // Súhrn
  console.log('\n' + '='.repeat(60));
  console.log('SÚHRN:');
  console.log(`  ✓ Parfumy publikované:    ${stats.publikovane}`);
  console.log(`  ✓ Ostatné doplnené:       ${stats.doplnene}  (čakajú na tvoje Publikovať v Skeneri)`);
  console.log(`  ✗ Zamietnuté (brand):     ${stats.zamietnuteNoBrand}`);
  console.log(`  ⚠ Manuálne schválenie:    ${stats.nechaneManualne}`);
  console.log(`  ! Chyby:                  ${stats.chyby}`);

  if (manualneLog.length > 0) {
    console.log('\nParfumy čakajú na manuálne schválenie (neznáme pohlavie):');
    manualneLog.forEach(n => console.log(`  - ${n}`));
    console.log('\n→ V Skeneri nájdeš ich s vyplnenou kategóriou/typom, len nastav pohlavie a publikuj.');
  }

  if (DRY_RUN) console.log('\n[DRY-RUN: žiadne zmeny neboli zapísané do DB]');
}

reviewPerfumes().catch(e => { console.error(e); process.exit(1); });
