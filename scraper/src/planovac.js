// Plánovač nočných behov: volá ho jediná úloha Windows (Talira-planovac) každých 15 minút.
// Plán (zapnuté, dni, čas) sa nastavuje v admine: Nastavenia → Nočný beh (tabuľka nocny_plan).
//
//   node src/planovac.js            pozrie plán a spustí, čo je na rade
//   node src/planovac.js --nahlad   len vypíše, čo by spustil
//
// Úloha je na rade, keď:
//   - je zapnutá, dnes (alebo včera) je jej deň a jej čas už bol, najviac pred DOBEHNUT_HODIN
//     (zmeškaný beh pri vypnutom počítači sa dobehne po zapnutí),
//   - od toho času ešte nebežala a plán sa odvtedy nemenil,
//   - alebo v admine stlačíš „Spustiť teraz“ (aj pri vypnutej úlohe).
// Úlohy sa spúšťajú cez nocny-beh.js; koľko ich beží naraz, rozhoduje zamok.js (ostatné čakajú).

import 'dotenv/config';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JOBY } from './nocny-beh.js';

const KOREN = resolve(dirname(fileURLToPath(import.meta.url)), '..');   // scraper/
export const DOBEHNUT_HODIN = 12;

// ── Čisté funkcie (testované) ────────────────────────────────────────────────

/** Deň v týždni 1 = pondelok … 7 = nedeľa. */
export const denTyzdna = d => ((d.getDay() + 6) % 7) + 1;

/** Posledný naplánovaný čas úlohy, ktorý už bol (dnes alebo včera, miestny čas), inak null. */
export function poslednyTermin(p, teraz = new Date()) {
  const [h, m] = String(p.cas || '').split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const dni = (p.dni || []).map(Number);
  for (let spat = 0; spat <= 1; spat++) {
    const t = new Date(teraz.getFullYear(), teraz.getMonth(), teraz.getDate() - spat, h, m, 0, 0);
    if (t > teraz || !dni.includes(denTyzdna(t))) continue;
    return teraz - t <= DOBEHNUT_HODIN * 3600 * 1000 ? t : null;
  }
  return null;
}

/**
 * Ktoré úlohy spustiť teraz.
 * @param plan  riadky nocny_plan
 * @param behy  posledné behy z nocny_behy ({ uloha, zaciatok })
 * @returns {{ uloha: string, sposob: 'plan'|'rucne' }[]}
 */
export function naRade(plan, behy, teraz = new Date()) {
  const vysledok = [];
  for (const p of plan) {
    if (p.spustit_teraz) { vysledok.push({ uloha: p.uloha, sposob: 'rucne' }); continue; }
    if (!p.zapnute) continue;
    const t = poslednyTermin(p, teraz);
    if (!t) continue;
    if (p.upravene && new Date(p.upravene) > t) continue;   // plán zmenený po termíne → až nabudúce
    const bezala = behy.some(b => b.uloha === p.uloha && new Date(b.zaciatok) >= t);
    if (!bezala) vysledok.push({ uloha: p.uloha, sposob: 'plan' });
  }
  return vysledok;
}

/**
 * Riadky do nocny_plan pre úlohy, ktoré v pláne ešte nie sú. Nová úloha je vypnutá; zapnutá len vtedy,
 * keď má v JOBY `plan: { cas }` (schválila Diana). Úlohy, ktoré už v pláne sú, sa nikdy nemenia.
 */
export function noveUlohy(joby, plan) {
  return Object.entries(joby).filter(([k]) => !plan.some(p => p.uloha === k)).map(([k, j], i) => ({
    uloha: k, nazov: j.nazov, zapnute: !!j.plan, dni: [1, 2, 3, 4, 5, 6, 7], cas: j.plan?.cas || '09:00', poradie: 100 + i,
  }));
}

// ── Beh ──────────────────────────────────────────────────────────────────────

const cas = () => new Date().toLocaleString('sk-SK');

export async function planovac({ nahlad = false, log = console.log } = {}) {
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  // admin vidí, že počítač žije a plán kontroluje
  if (!nahlad) {
    await sb.from('nastavenia').upsert([{ kluc: 'planovac_ping', hodnota: new Date().toISOString() }], { onConflict: 'kluc' });
  }

  let { data: plan, error } = await sb.from('nocny_plan').select('*').order('poradie');
  if (error) throw new Error(`nocny_plan: ${error.message} (spustila si migráciu 20261213_nocny_plan.sql?)`);

  // nové úlohy z nocny-beh.js sa doplnia do admina
  const nove = noveUlohy(JOBY, plan);
  if (nove.length && !nahlad) {
    const { error: e2 } = await sb.from('nocny_plan').upsert(nove, { onConflict: 'uloha', ignoreDuplicates: true });
    if (e2) log(`WARN doplnenie úloh: ${e2.message}`);
    else log(`doplnené úlohy: ${nove.map(n => `${n.uloha} (${n.zapnute ? `zapnutá, denne ${n.cas}` : 'vypnutá'})`).join(', ')}`);
  }

  const od = new Date(Date.now() - (DOBEHNUT_HODIN + 24) * 3600 * 1000).toISOString();
  const { data: behy, error: e3 } = await sb.from('nocny_behy').select('uloha, zaciatok').gte('zaciatok', od);
  if (e3) throw new Error(`nocny_behy: ${e3.message}`);

  const rad = naRade(plan, behy || []).filter(r => {
    if (JOBY[r.uloha]) return true;
    log(`WARN neznáma úloha v pláne: ${r.uloha} (nie je v nocny-beh.js)`);
    return false;
  });
  if (!rad.length) { log(`[${cas()}] nič nie je na rade`); return []; }
  log(`[${cas()}] na rade: ${rad.map(r => `${r.uloha}${r.sposob === 'rucne' ? ' (spustiť teraz)' : ''}`).join(', ')}`);
  if (nahlad) return rad;

  // Najprv záznamy „čaká“ (ďalšie spustenie plánovača ich už nespustí znova), potom samotné behy.
  const spustene = [];
  for (const r of rad) {
    if (r.sposob === 'rucne') await sb.from('nocny_plan').update({ spustit_teraz: false }).eq('uloha', r.uloha);
    const { data: beh, error: e4 } = await sb.from('nocny_behy').insert({ uloha: r.uloha, sposob: r.sposob, stav: 'caka' }).select('id').single();
    if (e4) { log(`WARN záznam behu ${r.uloha}: ${e4.message} — preskakujem`); continue; }
    spustene.push({ ...r, id: beh.id });
  }
  // odštartujú v poradí z plánu, ďalej sa zoradia samy
  await Promise.all(spustene.map(async (r, i) => {
    await new Promise(res => setTimeout(res, i * 3000));
    log(`spúšťam ${r.uloha} (beh #${r.id})`);
    const kod = await new Promise(res => {
      const p = spawn(process.execPath, ['src/nocny-beh.js', r.uloha, '--beh-id', String(r.id)], { cwd: KOREN, stdio: 'inherit', windowsHide: true });
      p.on('close', res);
      p.on('error', e => { log(`chyba spustenia: ${e.message}`); res(1); });
    });
    log(`${r.uloha} skončil, kód ${kod}`);
  }));
  return spustene;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  planovac({ nahlad: process.argv.includes('--nahlad') })
    .then(() => process.exit(0))
    .catch(e => { console.error(e.message); process.exit(1); });
}
