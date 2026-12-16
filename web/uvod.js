/* =====================================================================
   ÚVOD PO REGISTRÁCII – výber obľúbených kategórií a značiek
   ---------------------------------------------------------------------
   Ukáže sa raz, pri prvom otvorení indexu (profiles.uvod_hotovy = false
   a ešte nič nevybrané). Výber sa ukladá do user_categories a user_brands
   – rovnako ako v Môj účet, kde sa dá kedykoľvek zmeniť.
   Použitie: TaliraUvod.spusti({ supabase, pouzivatel, zlavy, kat, poUlozeni, nahlad })
   Náhľad bez nového účtu: index.html?uvod=1 – okno sa ukáže, ale nič neuloží.
   ===================================================================== */
(function () {
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const CSS = `
    .uvod-obal { position: fixed; inset: 0; z-index: 200; background: rgba(0,0,0,.5); display: flex; align-items: center; justify-content: center; padding: 16px; animation: uvodZjav .2s; }
    @keyframes uvodZjav { from { opacity: 0; } }
    .uvod { background: #fff; width: 100%; max-width: 640px; max-height: calc(100vh - 32px); border-radius: 18px; display: flex; flex-direction: column; overflow: hidden; }
    .uvod-hlava { padding: 30px 32px 14px; }
    .uvod-krok { font-family: var(--font-ui); font-size: .62em; font-weight: 600; letter-spacing: var(--tracking-stitok); text-transform: uppercase; color: var(--farba-textu-jemny); }
    .uvod h2 { font-weight: 400; font-size: 1.6em; line-height: 1.15; letter-spacing: -.015em; margin: 8px 0 6px; }
    .uvod h2 .kurziva { font-family: var(--font-kurziva); font-style: italic; color: var(--farba-akcent); }
    .uvod-popis { color: var(--farba-textu-jemny); font-size: .95em; margin: 0; }
    .uvod-telo { padding: 6px 32px 20px; overflow-y: auto; flex: 1; }
    .uvod-chipy { display: flex; flex-wrap: wrap; gap: 9px; }
    .uvod-chip { font-family: var(--font-ui); font-size: .72em; font-weight: 600; padding: 10px 15px; border-radius: var(--radius-tlacidlo); border: 1.5px solid var(--farba-hairline); background: #fff; color: var(--farba-textu); cursor: pointer; display: inline-flex; align-items: center; gap: 7px; }
    .uvod-chip:hover { border-color: #000; }
    .uvod-chip[aria-pressed="true"] { background: var(--farba-akcent); border-color: var(--farba-akcent); color: #fff; }
    .uvod-chip .pocet { font-weight: 400; opacity: .6; }
    .uvod-hladaj { width: 100%; font: inherit; padding: 11px 15px; margin-bottom: 14px; border: 1.5px solid var(--farba-hairline); border-radius: var(--radius-tlacidlo); background: var(--farba-plocha); }
    .uvod-hladaj:focus { outline: none; border-color: var(--farba-akcent); background: #fff; }
    .uvod-prazdne { color: var(--farba-textu-jemny); font-size: .9em; }
    .uvod-skupina + .uvod-skupina { margin-top: 18px; }
    .uvod-skupina-nazov { font-family: var(--font-ui); font-size: .68em; font-weight: 600; letter-spacing: var(--tracking-stitok); text-transform: uppercase; margin-bottom: 9px; }
    .uvod-viac { font: inherit; font-size: .85em; background: none; border: none; color: var(--farba-textu-jemny); text-decoration: underline; cursor: pointer; padding: 10px 4px; }
    .uvod-pata { display: flex; align-items: center; gap: 12px; padding: 16px 32px 22px; border-top: 1px solid var(--farba-hairline); }
    .uvod-pata .medzera { flex: 1; }
    .uvod-preskocit, .uvod-spat { font: inherit; font-size: .9em; background: none; border: none; color: var(--farba-textu-jemny); text-decoration: underline; cursor: pointer; padding: 6px 2px; }
    .uvod-dalej { font-family: var(--font-ui); font-size: .74em; font-weight: 600; padding: 13px 22px; border-radius: var(--radius-tlacidlo); border: none; background: #000; color: #fff; cursor: pointer; }
    .uvod-dalej:disabled { opacity: .5; cursor: wait; }
    .uvod-pocet { font-size: .85em; color: var(--farba-textu-jemny); }
    @media (max-width: 600px) {
        .uvod-obal { padding: 0; align-items: flex-end; }
        .uvod { max-height: 92vh; border-radius: 18px 18px 0 0; }
        .uvod-hlava { padding: 24px 20px 10px; }
        .uvod-telo { padding: 6px 20px 16px; }
        .uvod-pata { padding: 14px 20px 18px; }
        .uvod h2 { font-size: 1.35em; }
    }`;

    // Prvé slová názvov, ktoré nie sú značky
    const BEZNE_SLOVA = new Set(('sada darčeková darčekový darčekové set balenie súprava multipack mega nový nová nové ' +
        'krém šampón kondicionér sprchový sprchová telové telový telová pleťový pleťová pleťové náplň kozmetická kozmetický ' +
        'zubná zubný ústna ústny prací pracie gél mydlo olej parfumovaná toaletná vlasový vlasová vlasové maska sérum rúž lak ' +
        'odličovač micelárna dámsky dámska dámske pánsky pánska pánske detský detská detské elektrická elektrický holiaci ' +
        'zastrihávač kefka kefky žehlička sušič fén kulma epilátor tabletky kapsule kapsuly gélové aviváž osviežovač ' +
        'vreckovky papierové toaletný utierky plienky vlhčené dezodorant antiperspirant voda parfum parfém tónovací ' +
        'samoopaľovací opaľovací balzam tuš očné pery nechty doplnok výživový vitamín').split(' '));

    function spusti({ supabase, pouzivatel, zlavy, kat, znameZnacky, poUlozeni, nahlad = false }) {
        if (!document.getElementById('uvod-css')) {
            const s = document.createElement('style'); s.id = 'uvod-css'; s.textContent = CSS; document.head.appendChild(s);
        }
        const kategorie = new Set(), znacky = new Set();
        let krok = 1, hladat = '';

        // Počty aktuálnych zliav – nech vidí, kde je čo
        const vKat = new Map();
        zlavy.forEach(z => vKat.set(z._kat, (vKat.get(z._kat) || 0) + 1));
        const hlavne = kat.HLAVNE.filter(([k]) => vKat.get(k));

        const obal = document.createElement('div');
        obal.className = 'uvod-obal';
        obal.innerHTML = `<div class="uvod" role="dialog" aria-modal="true" aria-labelledby="uvod-nadpis">
            <div class="uvod-hlava"><div class="uvod-krok" id="uvod-krok"></div><h2 id="uvod-nadpis"></h2><p class="uvod-popis" id="uvod-popis"></p></div>
            <div class="uvod-telo" id="uvod-telo"></div>
            <div class="uvod-pata"><button type="button" class="uvod-spat" id="uvod-spat">Späť</button><button type="button" class="uvod-preskocit" id="uvod-preskocit">Preskočiť</button>
                <span class="medzera"></span><span class="uvod-pocet" id="uvod-pocet"></span><button type="button" class="uvod-dalej" id="uvod-dalej"></button></div>
        </div>`;
        document.body.appendChild(obal);
        document.body.style.overflow = 'hidden';
        const $ = id => obal.querySelector('#' + id);

        // Značka produktu: z názvu „Značka - produkt“, inak známa značka na začiatku názvu, inak prvé slovo
        // (ak to nie je bežné slovo ako „Sada“ či „Krém“). Rovnaké značky s inými veľkými písmenami sa zlúčia.
        const zname = (znameZnacky || []).slice().sort((a, b) => b.length - a.length);
        // Viacslovné značky (Round Lab, House of Hur): ak za slovom v názvoch takmer vždy ide to isté slovo, patrí k značke
        const slovaNazvu = z => String(z.produkt || '').trim().split(/\s+/);
        const nasleduje = new Map();
        zlavy.forEach(z => {
            const s = slovaNazvu(z);
            for (let i = 0; i < 2 && s[i + 1]; i++) {
                const k = s.slice(0, i + 1).join(' ').toLowerCase();
                if (!nasleduje.has(k)) nasleduje.set(k, new Map());
                const m = nasleduje.get(k); m.set(s[i + 1], (m.get(s[i + 1]) || 0) + 1);
            }
        });
        const pokracuje = (k, dalsie) => {
            const m = nasleduje.get(k.toLowerCase()); if (!m) return false;
            let spolu = 0; m.forEach(p => { spolu += p; });
            const spojka = /^(of|&|de|di|la)$/i.test(dalsie) || /^(of|&|de|di|la)$/i.test(k.split(' ').pop());
            const kratke = k.split(' ')[0].length <= 5 || /\.$/.test(k);   // Round Lab, Nine Less, DR. Jart – nie Tchibo Cafissimo
            return spolu >= 3 && m.get(dalsie) / spolu >= 0.8 && (spojka || (kratke && /^[A-ZÁČĎÉÍĽĹŇÓÔŔŠŤÚÝŽ]/u.test(dalsie)));
        };
        const znackaZ = z => {
            if (z.znacka) return z.znacka;
            const n = String(z.produkt || '').trim(), mal = n.toLowerCase();
            const zn = zname.find(b => mal.startsWith(b.toLowerCase() + ' '));
            if (zn) return zn;
            const s = slovaNazvu(z), w = s[0] || '';
            if (!/^[A-ZÁČĎÉÍĽĹŇÓÔŔŠŤÚÝŽ][\p{L}&'.+-]{1,19}$/u.test(w) || BEZNE_SLOVA.has(w.toLowerCase())) return '';
            let znacka = w;
            if (s[1] && pokracuje(w, s[1])) {
                znacka += ' ' + s[1];
                if (s[2] && pokracuje(znacka, s[2])) znacka += ' ' + s[2];
            }
            return znacka.length >= 3 && !/\.$/.test(znacka) ? znacka : '';   // „DR.“ samo osebe nie je značka
        };
        // KRIČIACE slová (dlhšie ako 3 znaky) prepíšeme na Veľké začiatočné: HARUHARU -> Haruharu, VT ostane
        const pekne = s => s.split(' ').map(w => w.length > 3 && w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w).join(' ');
        const vsetkyZnacky = new Map();   // malými písmenami -> { meno, kat: Map(kat -> počet) }
        zlavy.forEach(z => {
            const surova = znackaZ(z); if (!surova) return;
            // správny zápis; '' = nezmyselná značka (useknutý názov, filmová séria…) -> vynechať
            const zn = kat.nazovZnacky ? kat.nazovZnacky(pekne(surova)) : pekne(surova); if (!zn) return;
            const k = zn.toLowerCase();
            if (!vsetkyZnacky.has(k)) vsetkyZnacky.set(k, { meno: zn, kat: new Map() });
            const kk = vsetkyZnacky.get(k).kat; kk.set(z._kat, (kk.get(z._kat) || 0) + 1);
        });

        // Značky jednej kategórie (alebo všetkých pri kat = null): obľúbené prvé, potom podľa počtu zliav
        const zorad = (polozky, k) => kat.zoradZnacky ? kat.zoradZnacky(polozky, k) : polozky.sort((a, b) => b[1] - a[1]);
        function znackyKategorie(k) {
            const m = [];
            vsetkyZnacky.forEach(({ meno, kat: kk }) => {
                const n = k ? (kk.get(k) || 0) : [...kk.values()].reduce((a, b) => a + b, 0);
                if (n) m.push([meno, n]);
            });
            return zorad(m, k);
        }
        const NA_KATEGORIU = 12;
        const rozbalene = new Set();   // kategórie, kde si klikla „Ďalšie značky“
        const chip = ([z, n]) => `<button type="button" class="uvod-chip" data-uvod-znacka="${esc(z)}" aria-pressed="${znacky.has(z)}">${esc(z)}${n ? `<span class="pocet">${n}</span>` : ''}</button>`;
        // Bez hľadania: po kategóriách (jej vybrané, inak všetky so zľavami). S hľadaním: jeden zoznam zo všetkých.
        function znackyHtml() {
            const q = hladat.toLowerCase().trim();
            if (q) {
                const zoz = znackyKategorie(null).filter(([z]) => z.toLowerCase().includes(q)).slice(0, 60);
                return zoz.length ? `<div class="uvod-chipy">${zoz.map(chip).join('')}</div>` : '<span class="uvod-prazdne">Taká značka teraz nie je v zľave.</span>';
            }
            const kats = (kategorie.size ? hlavne.filter(([k]) => kategorie.has(k)) : hlavne);
            return kats.map(([k, nazov]) => {
                const vsetky = znackyKategorie(k);
                if (!vsetky.length) return '';
                const ukaz = rozbalene.has(k) ? vsetky : vsetky.slice(0, NA_KATEGORIU);
                // vybrané nech ostanú viditeľné aj mimo prvých 12
                vsetky.forEach(p => { if (znacky.has(p[0]) && !ukaz.includes(p)) ukaz.push(p); });
                const viac = vsetky.length - ukaz.length;
                return `<div class="uvod-skupina"><div class="uvod-skupina-nazov">${esc(nazov)}</div><div class="uvod-chipy">${ukaz.map(chip).join('')}
                    ${viac > 0 ? `<button type="button" class="uvod-viac" data-uvod-viac="${esc(k)}">+ ďalšie (${viac})</button>` : ''}</div></div>`;
            }).join('') || '<span class="uvod-prazdne">Teraz tu nie sú žiadne značky v zľave.</span>';
        }

        function vykresli() {
            $('uvod-krok').textContent = `Krok ${krok} z 2`;
            $('uvod-spat').hidden = krok === 1;
            if (krok === 1) {
                $('uvod-nadpis').innerHTML = 'Čo ťa <span class="kurziva">baví?</span>';
                $('uvod-popis').textContent = 'Vyber kategórie a zľavy z nich ti ukážeme ako prvé. Neskôr to zmeníš v Môj účet.';
                $('uvod-telo').innerHTML = `<div class="uvod-chipy">${hlavne.map(([k, n]) =>
                    `<button type="button" class="uvod-chip" data-uvod-kat="${esc(k)}" aria-pressed="${kategorie.has(k)}">${esc(n)}<span class="pocet">${vKat.get(k)}</span></button>`).join('')}</div>`;
                $('uvod-dalej').textContent = 'Ďalej';
                $('uvod-pocet').textContent = kategorie.size ? `Vybrané: ${kategorie.size}` : '';
            } else {
                $('uvod-nadpis').innerHTML = 'Obľúbené <span class="kurziva">značky</span>';
                $('uvod-popis').textContent = 'Pri každej kategórii vyber značky, ktoré ťa bavia. Najobľúbenejšie sú prvé. Pokojne nevyber nič.';
                const hl = $('uvod-hladaj');
                if (!hl) {
                    $('uvod-telo').innerHTML = `<input type="search" class="uvod-hladaj" id="uvod-hladaj" placeholder="Hľadať značku…" aria-label="Hľadať značku"><div id="uvod-znacky"></div>`;
                    $('uvod-hladaj').addEventListener('input', e => { hladat = e.target.value; vykresli(); });
                }
                $('uvod-znacky').innerHTML = znackyHtml();
                $('uvod-dalej').textContent = 'Hotovo';
                $('uvod-pocet').textContent = znacky.size ? `Vybrané: ${znacky.size}` : '';
            }
        }

        obal.addEventListener('click', e => {
            const v = e.target.closest('[data-uvod-viac]');
            if (v) { rozbalene.add(v.dataset.uvodViac); vykresli(); return; }
            const b = e.target.closest('[data-uvod-kat],[data-uvod-znacka]'); if (!b) return;
            const mn = b.dataset.uvodKat !== undefined ? kategorie : znacky, h = b.dataset.uvodKat ?? b.dataset.uvodZnacka;
            if (mn.has(h)) mn.delete(h); else mn.add(h);
            // tá istá značka môže byť vo viacerých kategóriách (Nike v Športe aj Móde)
            if (mn === znacky) obal.querySelectorAll('[data-uvod-znacka]').forEach(x => { if (x.dataset.uvodZnacka === h) x.setAttribute('aria-pressed', znacky.has(h)); });
            else b.setAttribute('aria-pressed', mn.has(h));
            $('uvod-pocet').textContent = mn.size ? `Vybrané: ${mn.size}` : '';
        });
        $('uvod-spat').addEventListener('click', () => { krok = 1; hladat = ''; vykresli(); });
        $('uvod-dalej').addEventListener('click', () => { if (krok === 1) { krok = 2; vykresli(); } else uloz(true); });
        $('uvod-preskocit').addEventListener('click', () => uloz(false));

        async function uloz(sVyberom) {
            if (nahlad) { zavri(); return; }   // náhľad (?uvod=1): nič neukladá
            const btn = $('uvod-dalej'); btn.disabled = true;
            try {
                if (sVyberom && kategorie.size) {
                    const { error } = await supabase.from('user_categories').insert([...kategorie].map(k => ({ user_id: pouzivatel, kategoria: k })));
                    if (error && !/duplicate/i.test(error.message)) throw error;
                }
                if (sVyberom && znacky.size) {
                    const { error } = await supabase.from('user_brands').upsert([...znacky].map(z => ({ user_id: pouzivatel, znacka: z })), { onConflict: 'user_id,znacka', ignoreDuplicates: true });
                    if (error) throw error;
                }
                await supabase.from('profiles').update({ uvod_hotovy: true }).eq('id', pouzivatel);
            } catch (e) {
                console.error('uvod', e);
                btn.disabled = false;
                $('uvod-pocet').textContent = 'Nepodarilo sa uložiť, skús znova.';
                return;
            }
            zavri();
            if (poUlozeni) poUlozeni(sVyberom && (kategorie.size || znacky.size));
        }
        function zavri() { obal.remove(); document.body.style.overflow = ''; }
        vykresli();
        setTimeout(() => { const prvy = obal.querySelector('.uvod-chip'); if (prvy) prvy.focus(); }, 50);
    }

    window.TaliraUvod = { spusti };
})();
