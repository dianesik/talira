export function parsePrice(text) {
  if (!text) return null;
  const s = String(text).replace(/\u00a0/g, ' ').replace(/&nbsp;/g, ' ');
  // S desatinnou: "1 505,00" alebo "44,90"
  const withDec = s.match(/(\d{1,3}(?:[ .]\d{3})*,\d{2})/);
  if (withDec) return parseFloat(withDec[1].replace(/[ .]/g, '').replace(',', '.'));
  // Bez desatinnej: "1 505" alebo "2 499" (BF listing zobrazuje ceny bez ,00)
  const noDec = s.match(/(\d{1,3}(?:[ .]\d{3})+)/);
  if (noDec) return parseFloat(noDec[1].replace(/[ .]/g, ''));
  // Jednocifern\u00e9/dvojcifern\u00e9 bez oddelovaca: "89" (len ak ma \u20ac v texte)
  if (/\u20ac/.test(s)) {
    const bare = s.match(/(\d+)/);
    if (bare) return parseFloat(bare[1]);
  }
  return null;
}

export function parseKupon(text) {
  if (!text) return null;
  const kod = String(text).match(/ALZ[A-Z0-9]+\d*/i);
  const diakritika = String(text).match(/z\u013eavu\s+(\d+)\s*%/i);
  const bezDiakritiky = String(text).match(/zlavu\s+(\d+)\s*%/i);
  const perc = diakritika ? diakritika[1] : bezDiakritiky ? bezDiakritiky[1] : null;
  return {
    kod: kod ? kod[0].toUpperCase() : null,
    perc: perc ? parseInt(perc, 10) : null
  };
}

export function cenaPoKupone(zaklad, perc) {
  if (typeof zaklad !== 'number' || !Number.isFinite(zaklad)) return null;
  if (!perc) return zaklad;
  return Math.round(zaklad * (1 - perc / 100) * 100) / 100;
}

export function zlavnenePercento(stara, nova) {
  if (!stara || !nova || stara <= 0) return 0;
  return Math.floor(((stara - nova) / stara) * 100);
}

export function mapKategorie(rawKategoria, rawPodkategoria, mapping) {
  const kat = (rawKategoria || '').trim();
  const pod = (rawPodkategoria || '').trim();
  const cesta = kat && pod ? `${kat} > ${pod}` : kat;
  const hit = mapping[cesta] || mapping[pod.toLowerCase()] || mapping[kat.toLowerCase()];
  if (hit) {
    return {
      kategoria: hit.kategoria,
      podkategoria: hit.podkategoria || null,
      potrebuje_kategoriu: false,
      alza_kategoria: kat || null,
      alza_podkategoria: pod || null
    };
  }
  return {
    kategoria: null,
    podkategoria: null,
    potrebuje_kategoriu: true,
    alza_kategoria: kat || null,
    alza_podkategoria: pod || null
  };
}