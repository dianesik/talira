/* =====================================================================
   POSÚVANIE LIŠTY DO STRÁN – zdieľané pre index.html a archiv.html
   ---------------------------------------------------------------------
   Lišty kategórií majú skrytý posuvník. Na počítači s myšou sa preto
   nedali posunúť. Tu pribudnú:
     - šípky vľavo a vpravo (len na zariadeniach s myšou),
     - koliesko myši posúva lištu do strán, kým nie je na konci.
   Použitie: TaliraPosuv.pripoj(lista, obal)
     lista – prvok s overflow-x: auto
     obal  – predok s position: relative, do ktorého sa vložia šípky
   ===================================================================== */
(function () {
    const SIPKA = smer => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${smer < 0 ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'}"/></svg>`;

    function vlozStyl() {
        if (document.getElementById('posuv-styl')) return;
        const st = document.createElement('style');
        st.id = 'posuv-styl';
        st.textContent = `
        .posuv-sipka { position: absolute; z-index: 3; width: 34px; height: 34px; margin-top: -17px; border-radius: 50%;
            border: 1.5px solid rgba(0,0,0,.11); background: #fff; color: #000; display: none; place-items: center; padding: 0;
            cursor: pointer; box-shadow: 0 2px 10px rgba(0,0,0,.12); transition: border-color .15s; }
        .posuv-sipka:hover { border-color: #000; }
        .posuv-sipka svg { width: 16px; height: 16px; }
        @media (hover: hover) and (pointer: fine) { .posuv-sipka.viditelna { display: grid; } }`;
        document.head.appendChild(st);
    }

    function pripoj(lista, obal) {
        if (!lista || !obal || lista.dataset.posuv) return;
        lista.dataset.posuv = '1';
        vlozStyl();
        const [vlavo, vpravo] = [-1, 1].map(smer => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'posuv-sipka';
            b.setAttribute('aria-label', smer < 0 ? 'Posunúť doľava' : 'Posunúť doprava');
            b.innerHTML = SIPKA(smer);
            b.addEventListener('click', e => {
                e.stopPropagation();
                lista.scrollBy({ left: smer * Math.max(160, lista.clientWidth * 0.7), behavior: 'smooth' });
            });
            obal.appendChild(b);
            return b;
        });

        function obnov() {
            const max = lista.scrollWidth - lista.clientWidth;
            const r = lista.getBoundingClientRect(), o = obal.getBoundingClientRect();
            const cs = getComputedStyle(lista);
            const stred = r.top - o.top + r.height / 2;
            vlavo.style.top = vpravo.style.top = stred + 'px';
            vlavo.style.left = (r.left - o.left + parseFloat(cs.paddingLeft) - 6) + 'px';
            vpravo.style.left = (r.right - o.left - parseFloat(cs.paddingRight) - 28) + 'px';
            vlavo.classList.toggle('viditelna', lista.scrollLeft > 4);
            vpravo.classList.toggle('viditelna', max > 4 && lista.scrollLeft < max - 4);
        }

        // Koliesko myši: zvislý pohyb posúva lištu do strán; na konci lišty sa posúva stránka
        lista.addEventListener('wheel', e => {
            if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
            const max = lista.scrollWidth - lista.clientWidth;
            if (max <= 0) return;
            if ((e.deltaY < 0 && lista.scrollLeft <= 0) || (e.deltaY > 0 && lista.scrollLeft >= max - 1)) return;
            e.preventDefault();
            lista.scrollBy({ left: e.deltaY, behavior: 'instant' });
        }, { passive: false });

        lista.addEventListener('scroll', obnov, { passive: true });
        window.addEventListener('resize', obnov);
        new MutationObserver(obnov).observe(lista, { childList: true });
        if (window.ResizeObserver) { const ro = new ResizeObserver(obnov); ro.observe(lista); ro.observe(obal); }
        obnov();
    }

    window.TaliraPosuv = { pripoj };
})();
