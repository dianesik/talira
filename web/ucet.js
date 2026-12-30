/* =====================================================================
   ÚČET TALIRA – zdieľaný skript pre stránky so zákazníckym účtom
   ---------------------------------------------------------------------
   Použitie (v <head>, PO supabase-js):
       <script src="ucet.js" data-chranena></script>
       const _supabase = TaliraUcet.klient(supabaseUrl, supabaseKey);

   - data-chranena  → bez prihlásenia presmeruje na prihlasenie.html
   - element #ucet-nav v hlavičke → avatar s menu / tlačidlo „Prihlásiť sa"
   - TaliraUcet.uroven → Promise: 0 bez účtu, 1 účet zadarmo, 2 všetko
     (rozhoduje databáza, funkcia moja_uroven; stránka podľa toho len ukáže správny obsah)
   - „Zapamätaj si ma": session v localStorage (prežije zatvorenie
     prehliadača) alebo v sessionStorage (len do zatvorenia okna)
   - admin.html tento skript NEPOUŽÍVA (má vlastnú autentifikáciu)
   ===================================================================== */
(function () {
    const skript = document.currentScript;
    const CHRANENA = !!(skript && skript.hasAttribute('data-chranena'));
    const KLUC_ZAPAMATAJ = 'talira-zapamataj';

    // Kým nevieme, či je prihlásená, chránenú stránku neukazujeme (žiadne bliknutie obsahu)
    if (CHRANENA) document.documentElement.style.visibility = 'hidden';

    // ---------------- Úložisko session podľa „Zapamätaj si ma" ----------------
    const bezpecne = fn => { try { return fn(); } catch (e) { return null; } };
    const zapamataj = () => bezpecne(() => localStorage.getItem(KLUC_ZAPAMATAJ)) !== '0';
    const uloziste = {
        getItem: k => bezpecne(() => sessionStorage.getItem(k)) ?? bezpecne(() => localStorage.getItem(k)),
        setItem: (k, v) => {
            if (zapamataj()) { bezpecne(() => localStorage.setItem(k, v)); bezpecne(() => sessionStorage.removeItem(k)); }
            else { bezpecne(() => sessionStorage.setItem(k, v)); bezpecne(() => localStorage.removeItem(k)); }
        },
        removeItem: k => { bezpecne(() => localStorage.removeItem(k)); bezpecne(() => sessionStorage.removeItem(k)); }
    };

    let klient = null;
    let vyriesRelaciu;
    const relacia = new Promise(r => { vyriesRelaciu = r; });

    function vytvorKlienta(url, kluc) {
        klient = supabase.createClient(url, kluc, {
            auth: { storage: uloziste, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
        klient.auth.getSession().then(({ data }) => {
            const s = data && data.session;
            if (CHRANENA && !s) { window.location.replace('prihlasenie.html'); return; }
            document.documentElement.style.visibility = '';
            vyriesRelaciu(s || null);
        }).catch(() => {
            if (CHRANENA) window.location.replace('prihlasenie.html');
            else { document.documentElement.style.visibility = ''; vyriesRelaciu(null); }
        });
        // Odhlásenie v inej karte → preč z chránenej stránky
        klient.auth.onAuthStateChange((udalost, s) => {
            if (udalost === 'SIGNED_OUT' && CHRANENA) window.location.replace('prihlasenie.html');
            if (udalost === 'SIGNED_IN' || udalost === 'SIGNED_OUT' || udalost === 'USER_UPDATED') vykresliNav(s);
        });
        return klient;
    }

    async function odhlasit() {
        if (klient) await klient.auth.signOut();
        window.location.href = 'prihlasenie.html';
    }

    // ---------------- Navigácia: avatar + menu ----------------
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    function inicialy(s, meno) {
        if (meno) return meno.trim().charAt(0).toUpperCase();
        const email = (s && s.user && s.user.email) || '';
        return (email.charAt(0) || 'T').toUpperCase();
    }

    function vlozStyl() {
        if (document.getElementById('ucet-styl')) return;
        const st = document.createElement('style');
        st.id = 'ucet-styl';
        st.textContent = `
        .ucet { position: relative; flex-shrink: 0; }
        .ucet-avatar { width: 42px; height: 42px; border-radius: 50%; background: var(--farba-limetka, #A8FD63); color: #000; border: none; cursor: pointer;
            display: grid; place-items: center; font-family: var(--font-logo, 'Playfair Display', serif); font-style: italic; font-size: 1.15em; padding: 0; }
        .ucet-avatar:focus-visible { outline: 2px solid #000; outline-offset: 2px; }
        .ucet-menu { position: absolute; right: 0; top: calc(100% + 10px); min-width: 220px; background: #fff; border: 1px solid rgba(0,0,0,.11);
            border-radius: 14px; box-shadow: 0 14px 30px rgba(0,0,0,.08); padding: 6px; z-index: 200; display: none; text-align: left; }
        .ucet.otvoreny .ucet-menu { display: block; }
        .ucet-email { font-size: 0.78em; color: #5A5A5A; padding: 10px 12px 8px; border-bottom: 1px solid rgba(0,0,0,.08); margin-bottom: 4px;
            overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ucet-polozka { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 10px 12px; border-radius: 10px;
            background: none; border: none; cursor: pointer; text-decoration: none; color: #000; font-family: var(--font-ui, 'Unbounded', sans-serif);
            font-size: 0.7em; font-weight: 600; text-align: left; }
        .ucet-polozka:hover { background: var(--farba-ruzova-jemna, #FFE6F2); }
        .ucet-polozka[aria-disabled="true"] { color: #9a9a9a; cursor: default; }
        .ucet-polozka[aria-disabled="true"]:hover { background: none; }
        .ucet-stitok { font-size: 0.85em; font-weight: 500; color: #9a9a9a; }
        .ucet-prihlasit { font-family: var(--font-ui, 'Unbounded', sans-serif); font-size: 0.72em; font-weight: 600; text-decoration: none; color: #000;
            padding: 10px 16px; border-radius: var(--radius-tlacidlo, 40px); border: 1.5px solid #000; background: #fff; white-space: nowrap; }
        .ucet-prihlasit:hover { background: var(--farba-ruzova, #FF80BD); }`;
        document.head.appendChild(st);
    }

    let posledneMeno = null;
    function vykresliNav(s) {
        const miesto = document.getElementById('ucet-nav');
        if (!miesto) return;
        vlozStyl();
        if (!s) {
            miesto.innerHTML = `<a class="ucet-prihlasit" href="prihlasenie.html">Prihlásiť sa</a>`;
            return;
        }
        miesto.innerHTML = `
        <div class="ucet">
            <button type="button" class="ucet-avatar" aria-haspopup="menu" aria-expanded="false" title="Môj účet" aria-label="Môj účet">${esc(inicialy(s, posledneMeno))}</button>
            <div class="ucet-menu" role="menu">
                <div class="ucet-email">${esc(s.user.email)}</div>
                <a class="ucet-polozka" role="menuitem" href="ucet.html">Môj účet</a>
                <a class="ucet-polozka" role="menuitem" href="wishlist.html">Môj wishlist</a>
                <button type="button" class="ucet-polozka" role="menuitem" data-odhlasit>Odhlásiť sa</button>
            </div>
        </div>`;
        const obal = miesto.querySelector('.ucet');
        const btn = obal.querySelector('.ucet-avatar');
        btn.addEventListener('click', e => {
            e.stopPropagation();
            const otv = obal.classList.toggle('otvoreny');
            btn.setAttribute('aria-expanded', otv);
        });
        obal.querySelector('[data-odhlasit]').addEventListener('click', odhlasit);
    }
    document.addEventListener('click', e => {
        document.querySelectorAll('.ucet.otvoreny').forEach(u => {
            if (!u.contains(e.target)) { u.classList.remove('otvoreny'); u.querySelector('.ucet-avatar').setAttribute('aria-expanded', 'false'); }
        });
    });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') document.querySelectorAll('.ucet.otvoreny').forEach(u => u.classList.remove('otvoreny'));
    });

    // Po načítaní DOM vykresli navigáciu a doplň meno z profilu (ak ho má)
    function poDome(fn) { document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn) : fn(); }
    relacia.then(s => poDome(async () => {
        vykresliNav(s);
        if (!s || !klient) return;
        const { data } = await klient.from('profiles').select('meno').eq('id', s.user.id).maybeSingle();
        if (data && data.meno) {
            posledneMeno = data.meno;
            const a = document.querySelector('#ucet-nav .ucet-avatar');
            if (a) a.textContent = inicialy(s, posledneMeno);
        }
    }));

    // ---------------- Spätná väzba („Napíš nám“) – len pre prihlásených ----------------
    function pridajSpatnuVazbu() {
        if (document.getElementById('vazba-btn') || typeof HTMLDialogElement !== 'function') return;
        const st = document.createElement('style');
        st.textContent = `
        #vazba-btn { position: fixed; right: 16px; bottom: 16px; z-index: 80; font-family: var(--font-ui, 'Unbounded', sans-serif); font-size: 12px; font-weight: 600;
            background: #000; color: #fff; border: none; border-radius: 40px; padding: 13px 18px; cursor: pointer; box-shadow: 0 8px 22px rgba(0,0,0,.18); }
        #vazba-okno { box-sizing: border-box; max-width: calc(100vw - 32px); overflow-x: hidden; border: 1px solid #000; border-radius: 18px; padding: 22px; width: min(440px, calc(100vw - 32px)); font-family: var(--font-text, Figtree, sans-serif); color: #1E1E1E; }
        #vazba-okno::backdrop { background: rgba(0,0,0,.42); }
        #vazba-okno h2 { margin: 0 0 6px; font-size: 1.35em; font-weight: 400; }
        #vazba-okno p { margin: 0 0 12px; font-size: .9em; color: #5A5A5A; }
        #vazba-okno textarea { width: 100%; box-sizing: border-box; min-height: 130px; font: inherit; padding: 12px 14px; border: 1.5px solid rgba(0,0,0,.14); border-radius: 12px; resize: vertical; }
        #vazba-okno textarea:focus { outline: none; border-color: #E4016F; }
        .vazba-tlacidla { display: flex; justify-content: flex-end; gap: 10px; margin-top: 14px; }
        .vazba-tlacidla button { font-family: var(--font-ui, 'Unbounded', sans-serif); font-size: 12px; font-weight: 600; padding: 12px 20px; border-radius: 40px; border: 1.5px solid #000; background: #fff; cursor: pointer; }
        .vazba-tlacidla button[type=submit] { background: #000; color: #fff; }
        .vazba-tlacidla button:disabled { opacity: .5; cursor: wait; }
        #vazba-stav { min-height: 1.2em; margin: 8px 0 0; }
        @media print { #vazba-btn { display: none; } }`;
        document.head.appendChild(st);
        document.body.insertAdjacentHTML('beforeend', `
        <button type="button" id="vazba-btn">Napíš nám</button>
        <dialog id="vazba-okno" aria-labelledby="vazba-nadpis">
            <form id="vazba-forma">
                <h2 id="vazba-nadpis">Napíš nám</h2>
                <p>Niečo nefunguje, chýba alebo sa ti páči? Sme v skúšobnej prevádzke a každá správa pomôže.</p>
                <textarea id="vazba-text" maxlength="2000" minlength="3" required aria-label="Tvoja správa"></textarea>
                <p id="vazba-stav" role="status"></p>
                <div class="vazba-tlacidla"><button type="button" id="vazba-zavri">Zavrieť</button><button type="submit" id="vazba-posli">Odoslať</button></div>
            </form>
        </dialog>`);
        const okno = document.getElementById('vazba-okno');
        const stav = document.getElementById('vazba-stav');
        document.getElementById('vazba-btn').addEventListener('click', () => { stav.textContent = ''; okno.showModal(); });
        document.getElementById('vazba-zavri').addEventListener('click', () => okno.close());
        document.getElementById('vazba-forma').addEventListener('submit', async e => {
            e.preventDefault();
            const pole = document.getElementById('vazba-text');
            const sprava = pole.value.trim();
            if (sprava.length < 3) { stav.textContent = 'Napíš aspoň pár slov.'; return; }
            const btn = document.getElementById('vazba-posli');
            btn.disabled = true;
            const { error } = await klient.from('spatna_vazba').insert({ sprava, stranka: location.pathname.slice(0, 120) });
            btn.disabled = false;
            if (error) { stav.textContent = 'Nepodarilo sa odoslať. Skús to neskôr.'; return; }
            pole.value = '';
            stav.textContent = 'Ďakujeme, správa prišla.';
        });
    }
    relacia.then(s => poDome(() => { if (s) pridajSpatnuVazbu(); }));

    // ---------------- Úroveň účtu ----------------
    // Pri chybe (aj bez migrácie 20261231_clenstvo_1_urovne) 2: stránka neskryje nič navyše
    // a databáza aj tak vydá len to, na čo má účet právo.
    const uroven = relacia.then(async s => {
        if (!s) return 0;
        try {
            const { data, error } = await klient.rpc('moja_uroven');
            return error || typeof data !== 'number' ? 2 : data;
        } catch (e) { return 2; }
    });
    const WISHLIST_ZADARMO = 5;   // rovnaké číslo stráži databáza (wishlist_limit)
    // Hláška k chybe pri ukladaní do wishlistu
    const chybaWishlistu = error => /WISHLIST_LIMIT/.test(error && error.message || '')
        ? `S účtom zadarmo sa do wishlistu zmestí ${WISHLIST_ZADARMO} vecí. Najprv niektorú odstráň.`
        : 'Nepodarilo sa uložiť. Skús to znova.';

    window.TaliraUcet = {
        klient: vytvorKlienta,
        relacia,                                   // Promise<session | null>
        uroven,                                    // Promise<0 | 1 | 2>
        WISHLIST_ZADARMO,
        chybaWishlistu,
        odhlasit,
        nastavZapamataj: ano => bezpecne(() => localStorage.setItem(KLUC_ZAPAMATAJ, ano ? '1' : '0')),
        zapamataj
    };
})();
