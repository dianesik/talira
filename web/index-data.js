/* =====================================================================
   DÁTA HLAVNEJ STRÁNKY – sťahovanie zliav pre index.html
   ---------------------------------------------------------------------
   Beží už v <head>, aby dáta nečakali na zvyšok stránky; index.js si
   výsledok prevezme z window.TaliraData.

   - Zo zliav sa berú len stĺpce v STLPCE. Keď index.js, poradie.js,
     ceny.js alebo uvod.js začne používať nový stĺpec, treba ho pridať sem.
   - Odkaz do e-shopu (odkaz_url) sa načíta až pri otvorení detailu.
   - Pri návrate na stránku do 10 minút sa opisné údaje vezmú z prehliadača,
     ale zoznam platných zliav, ceny a kódy sa VŽDY pýtajú databázy.
     Skončená zľava sa preto z pamäte nikdy neukáže. Po F5 ide všetko nanovo.
   ===================================================================== */
window.TaliraData = (function () {
    // Mení sa z hodiny na hodinu, preto sa overuje aj pri návrate
    const ZIVE = 'id,nova_cena,povodna_cena,zlavnene_percento,platna_do,kupon_kod,eshop_akcia_id,eshop_akcie_ids';
    const STLPCE = ZIVE + ',produkt,kategoria,podkategoria,pohlavie,ucel,farba,typ_parfumu,eshop,obrazok_url,varianty,created_at,'
        + 'akcia_typ,akcia_poznamka,klubova_cena,skupina_id,banner_index,hero_vyber,hero_poradie';
    const VEL = 1000;                    // Supabase vráti naraz max. 1000 riadkov
    const PAMAT = 'talira-zlavy-1', PAMAT_MS = 10 * 60e3;
    const KLUC_DAVKY = 'talira-davky';   // koľko dávok bolo treba naposledy
    const d = dnes();

    // Vráti { riadky, uplne }; uplne = false, keď niektorá dávka zlyhala.
    // Dávky sa pýtajú naraz: počet odhadneme vopred, presný príde s prvou z nich.
    async function aktivne(tabulka, stlpce, odhad = 1) {
        const davka = p => _supabase.from(tabulka).select(stlpce, p ? undefined : { count: 'exact' })
            .or(`platna_do.is.null,platna_do.gte.${d}`).or('je_aktivna.is.null,je_aktivna.eq.true')
            .order('created_at', { ascending: false }).order('id', { ascending: false })
            .range(p * VEL, (p + 1) * VEL - 1);
        const vysledky = await Promise.all(Array.from({ length: odhad }, (_, i) => davka(i)));
        const potrebne = Math.ceil((vysledky[0].count || 0) / VEL);
        if (potrebne > odhad) vysledky.push(...await Promise.all(Array.from({ length: potrebne - odhad }, (_, i) => davka(odhad + i))));
        // počet neprišiel -> dávka po dávke, kým chodia plné
        while (vysledky[0].count == null && vysledky.at(-1).data?.length === VEL) vysledky.push(await davka(vysledky.length));
        const chyby = vysledky.filter(r => r.error);
        chyby.forEach(r => console.error(tabulka, r.error.message));
        return { riadky: vysledky.flatMap(r => r.data || []), uplne: !chyby.length, davok: potrebne };
    }

    const odhadDavok = () => { try { return Math.min(20, Math.max(1, Number(localStorage.getItem(KLUC_DAVKY)) || 4)); } catch (e) { return 4; } };

    async function zPamate() {
        try {
            if (performance.getEntriesByType('navigation')[0]?.type === 'reload') return null;
            const odpoved = await (await caches.open(PAMAT)).match('/zlavy');
            const ulozene = odpoved && await odpoved.json();
            const vek = ulozene ? Date.now() - ulozene.cas : -1;
            if (vek < 0 || vek > PAMAT_MS) return null;
            const zive = await aktivne('zlavy', ZIVE, odhadDavok());
            if (!zive.uplne) return null;
            const znama = new Map(ulozene.riadky.map(z => [z.id, z]));
            const nove = zive.riadky.filter(z => !znama.has(z.id)).map(z => z.id);
            if (nove.length > 100) return null;
            if (nove.length) {
                const { data, error } = await _supabase.from('zlavy').select(STLPCE).in('id', nove);
                if (error) return null;
                data.forEach(z => znama.set(z.id, z));
            }
            return zive.riadky.filter(z => znama.has(z.id)).map(z => ({ ...znama.get(z.id), ...z }));
        } catch (e) { return null; }
    }

    function doPamate(riadky) {
        const uloz = async () => {
            try { await (await caches.open(PAMAT)).put('/zlavy', new Response(JSON.stringify({ cas, riadky }))); } catch (e) {}
        };
        const cas = Date.now();
        setTimeout(() => window.requestIdleCallback ? requestIdleCallback(uloz) : uloz(), 1500);   // až keď sú karty na obrazovke
    }

    async function zlavy() {
        const ulozene = await zPamate();
        if (ulozene) return ulozene;
        const { riadky, uplne, davok } = await aktivne('zlavy', STLPCE, odhadDavok());
        if (uplne && riadky.length) {
            try { localStorage.setItem(KLUC_DAVKY, davok); } catch (e) {}
            doPamate(riadky);
        }
        return riadky;
    }

    // Účet zadarmo: 10 zliav dňa namiesto všetkých. Zvyšok by mu databáza aj tak nedala.
    async function podlaUctu() {
        const vsetky = zlavy();                  // sťahujeme hneď, člen na úroveň nečaká
        if (await TaliraUcet.uroven >= 2) return vsetky;
        const { data, error } = await _supabase.rpc('zlavy_dna').select(STLPCE);
        if (error) console.error('zlavy_dna', error.message);
        return data || [];
    }

    return Promise.all([
        _supabase.from('eshopy').select('nazov, logo_url'),
        podlaUctu(),
        aktivne('eshop_akcie', '*').then(v => v.riadky),
        _supabase.from('zlavy').select('id', { count: 'exact', head: true }).or(`je_aktivna.eq.false,platna_do.lt.${d}`),
        _supabase.rpc('get_public_settings'),
        TaliraUcet.uroven,
        TaliraUcet.uroven.then(u => u < 2 ? _supabase.rpc('pocty_zliav') : null)
    ]);
})();
