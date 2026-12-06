// Podkategória športových e-shopov (Sport Vision, A3 Sport) podľa kategórie v URL produktu.
// Dlaždice v zozname niekedy priradia produktu kategóriu suseda; URL produktu je spoľahlivá.
// Kategória e-shopu z URL -> podkategória Taliry; [hlavná, ...povolené spresnenia]
export const PODLA_URL = {
  'tenisky': ['Tenisky', 'Kopačky', 'Členková obuv', 'Zimná obuv'],
  'sprinterske-tretry': ['Tenisky'],
  'kopacky': ['Kopačky'],
  'clenkova-obuv': ['Členková obuv', 'Zimná obuv'],
  'zimna-obuv': ['Zimná obuv', 'Členková obuv'],
  'sandale': ['Sandále', 'Šľapky', 'Žabky'],
  'slapky': ['Šľapky'],
  'zabky': ['Žabky', 'Šľapky'],
  'sortky': ['Šortky', 'Plavecké šortky', 'Cyklistické šortky', 'Bermudy'],
  '2-v-1-sortky': ['Šortky'],
  'bermudy': ['Bermudy', 'Šortky'],
  'cyklisticke-sortky': ['Cyklistické šortky'],
  'plavecke-sortky': ['Plavecké šortky'],
  'nohavice': ['Nohavice', 'Tepláky', 'Legíny'],
  'teplaky': ['Tepláky', 'Nohavice', 'Legíny'],
  'leginy': ['Legíny'],
  'mikina': ['Mikiny'], 'mikiny': ['Mikiny'], 'sveter': ['Sveter', 'Mikiny'],
  'bundy': ['Bundy', 'Vetrovky', 'Vesty'], 'vetrovky': ['Vetrovky', 'Bundy'], 'vesty': ['Vesty'],
  'tricka': ['Tričká s krátkym rukávom', 'Tielka', 'Dresy', 'Polo tričká'],
  'tricka-s-kratkym-rukavom': ['Tričká s krátkym rukávom', 'Dresy'],
  'tricka-s-dlhym-rukavom': ['Tričká s dlhým rukávom'],
  'polo-tricka': ['Polo tričká'], 'tielka': ['Tielka', 'Crop top'], 'crop-top': ['Crop top', 'Tielka'],
  'dresy-sub': ['Dresy'], 'kosele': ['Košele'], 'saty': ['Šaty'], 'sukne': ['Sukne'], 'body': ['Body'],
  'podprsenky': ['Podprsenky'], 'spodne-pradlo': ['Spodné prádlo'], 'boxerky': ['Spodné prádlo', 'Boxerky'],
  'horne-kompresne-pradlo': ['Horné kompresné prádlo'], 'spodne-kompresne-pradlo': ['Spodné kompresné prádlo'],
  'jednodielne-plavky': ['Jednodielne plavky'], 'dvojdielne-plavky': ['Bikiny', 'Horný diel plaviek', 'Spodný diel plaviek'],
  'vrchny-diel-plaviek': ['Horný diel plaviek'], 'spodny-diel-plaviek': ['Spodný diel plaviek'],
  'ponozky': ['Ponožky', 'Spodné kompresné prádlo'], 'stulpne': ['Štulpne'],
  'capica': ['Čiapka'], 'siltovka': ['Šiltovka'], 'satka': ['Šatka'], 'celenka': ['Potítka'], 'potitka': ['Potítka'],
  'rukavice': ['Rukavice', 'Brankárske rukavice'], 'brankarske-rukavice': ['Brankárske rukavice'],
  'batoh': ['Batoh'], 'batohy': ['Batoh'], 'taska': ['Taška'], 'tasky': ['Taška'], 'mala-taska': ['Malá taška'],
  'treningova-taska': ['Tréningová taška'], 'penazenka': ['Peňaženky'],
  'plavecka-ciapka': ['Plavecká čiapka'], 'plavecke-okuliare': ['Plavecké okuliare'],
  'plavecke-stuple-do-usi': ['Plavecké štuple do uší'],
  'chranice': ['Chrániče'], 'chranice-kolena': ['Chrániče kolena'],
  'lopta': ['Lopty'], 'lopty': ['Lopty'], 'flase': ['Fľaše'],
  'lyziarske-okuliare': ['Zimné športy'], 'prilby': ['Zimné športy'], 'okuliare': ['Zimné športy'],
};
export function podkatPodlaUrl(url, aktualna) {
  let seg = '';
  try { seg = new URL(url).pathname.split('/')[1] || ''; } catch { return null; }
  const pravidlo = PODLA_URL[seg];
  if (!pravidlo) return null;
  return pravidlo.includes(aktualna) ? null : pravidlo[0];
}

