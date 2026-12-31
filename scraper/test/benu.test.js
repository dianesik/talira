// Benu Lekáreň scraper - testy cistych funkcii (bez prehliadaca/DB).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrahujVypis, jeZostupne, spracujProdukt } from '../src/adapters/benu.js';
import { zlavaPerc } from '../src/lekaren-liek.js';
import * as cheerio from 'cheerio';

const text = s => String(s || '').replace(/\s+/g, ' ').trim();

test('zlavaPerc: pocita zlavy spravne', () => {
  assert.equal(zlavaPerc(10, 20), 50);
  assert.equal(zlavaPerc(15, 20), 25);
  assert.equal(zlavaPerc(20, 20), 0);
  assert.equal(zlavaPerc(0, 20), 0);
  assert.equal(zlavaPerc(10, 0), 0);
});

test('extrahujVypis: najde produkty na stranke zliav', () => {
  const html = `
    <html><body>
    <div class="product-box product-box--main product-box--base relative">
      <a href="/produkt/la-roche-posay-cicaplast-baume-b5-balzam-100-ml-123456">
        LA ROCHE-POSAY Cicaplast baume B5+ balzam 100 ml
      </a>
      <span>13,12 €</span><s>17,49 €</s>
      <img src="https://www.benulekaren.sk/data/images/img-large/1/1_123456.jpg" />
    </div>
    <div class="product-box product-box--main product-box--base relative">
      <a href="/produkt/imunoglukan-p4h-100-mg-60-kapsul-789012">
        IMUNOGLUKAN P4H 100 mg 60 kapsúl
      </a>
      <span>25,00 €</span>
    </div>
    </body></html>
  `;
  const result = extrahujVypis(html);
  assert.ok(result, 'vypis sa mal najst');
  assert.equal(result.karty.length, 2);
  assert.equal(result.karty[0].url, 'https://www.benulekaren.sk/produkt/la-roche-posay-cicaplast-baume-b5-balzam-100-ml-123456');
  assert.equal(result.karty[0].nazov, 'LA ROCHE-POSAY Cicaplast baume B5+ balzam 100 ml');
  assert.equal(result.karty[0].nova, 13.12);
  assert.equal(result.karty[0].povodna, 17.49);
  assert.equal(result.karty[1].nova, 25.00);
  assert.equal(result.karty[1].povodna, null);
});

test('extrahujVypis: stranka bez produktov vrati null', () => {
  assert.equal(extrahujVypis('<html><body>žiadne produkty</body></html>'), null);
});

test('extrahujVypis: detekuje 1+1 ZADARMO akciu v nazve produktu', () => {
  const html = `
    <html><body>
    <div class="product-box product-box--main product-box--base relative">
      <a href="/produkt/medpharma-vitamin-c-1000-mg-100-7-zdarma-123456">
        MEDPHARMA Vitamín C 1000 mg 100 + 7 tabliet ZADARMO
      </a>
      <span>10,00 €</span>
      <img src="https://www.benulekaren.sk/data/images/img-large/1/1_123456.jpg" />
    </div>
    <div class="product-box product-box--main product-box--base relative">
      <a href="/produkt/test-produkt-1+1-789012">
        TEST Produkt 1+1 ZADARMO
      </a>
      <span>20,00 €</span>
    </div>
    </body></html>
  `;
  const result = extrahujVypis(html);
  assert.ok(result, 'vypis sa mal najst');
  assert.equal(result.karty.length, 2);

  // Prvy produkt: 100+7 ZADARMO => 7/107 = 6.5% => zlava 6% (pod 40%, ale akcia sa zaznamena)
  assert.equal(result.karty[0].akcia_typ, 'bonus');
  assert.equal(result.karty[0].akcia_poznamka, '100+7 ZADARMO');
  assert.equal(result.karty[0].zlavnene_percento, 6);

  // Druhy produkt: 1+1 ZADARMO => 1/2 = 50%
  assert.equal(result.karty[1].akcia_typ, 'bonus');
  assert.equal(result.karty[1].akcia_poznamka, '1+1 ZADARMO');
  assert.equal(result.karty[1].zlavnene_percento, 50);
  // Efektívna cena za kus: 20 * 1/2 = 10
  assert.equal(result.karty[1].nova, 10);
});

test('spracujProdukt: detekuje 1+1 ZADARMO z textu detailnej stranky', async () => {
  const karta = { url: 'https://www.benulekaren.sk/produkt/test-123', nazov: 'Test Produkt', nova: 20, povodna: 20 };
  const html = `<html><body>
    <h1>TEST Produkt 1+1 ZADARMO</h1>
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": "TEST Produkt 1+1 ZADARMO",
      "brand": { "@type": "Brand", "name": "TESTBRAND" },
      "offers": {
        "@type": "Offer",
        "price": 20,
        "priceCurrency": "EUR",
        "availability": "https://schema.org/InStock"
      }
    }
    </script>
    <div class="product-description">Produkt v akcii 1+1 ZADARMO</div>
    </body></html>`;
  const result = spracujProdukt(karta, html);
  assert.ok(result, 'produkt sa mal spracovat');
  assert.equal(result.akcia_typ, 'bonus');
  assert.equal(result.akcia_poznamka, '1+1 ZADARMO');
  assert.equal(result.zlavnene_percento, 50);
  // Efektívna cena za kus: 20 * 1/2 = 10
  assert.equal(result.nova_cena, 10);
});

test('spracujProdukt: detekuje 2+1 ZADARMO z textu detailnej stranky', async () => {
  const karta = { url: 'https://www.benulekaren.sk/produkt/test-456', nazov: 'Test Produkt', nova: 30, povodna: 30 };
  const html = `<html><body>
    <h1>TEST Produkt 2+1 ZADARMO</h1>
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": "TEST Produkt 2+1 ZADARMO",
      "offers": {
        "@type": "Offer",
        "price": 30,
        "priceCurrency": "EUR",
        "availability": "https://schema.org/InStock"
      }
    }
    </script>
    </body></html>`;
  const result = spracujProdukt(karta, html);
  assert.ok(result);
  assert.equal(result.akcia_typ, 'bonus');
  assert.equal(result.akcia_poznamka, '2+1 ZADARMO');
  assert.equal(result.zlavnene_percento, 33);
  // Efektívna cena za kus: 30 * 2/3 = 20
  assert.equal(result.nova_cena, 20);
});

test('jeZostupne: zostupne zoradenie prejde', () => {
  // zlavy: 50%, 50%, 24% (v zostupnom poradi)
  assert.equal(jeZostupne([{ nova: 10, povodna: 20 }, { nova: 15, povodna: 30 }, { nova: 13.12, povodna: 17.49 }]), true);
});

test('jeZostupne: narastuce zoradenie neprejde', () => {
  // zlavy: 24%, 50% (v narastucom poradi -> neni zostupne)
  assert.equal(jeZostupne([{ nova: 13.12, povodna: 17.49 }, { nova: 10, povodna: 20 }]), false);
});

test('spracujProdukt: JSON-LD Produkt sa spracuje spravne', async () => {
  const karta = { url: 'https://www.benulekaren.sk/produkt/test-123', nazov: 'Test Produkt', nova: 13.12, povodna: 17.49 };
  const html = `<html><body>
    <h1>LA ROCHE-POSAY Cicaplast baume B5+ balzam 100 ml</h1>
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": "LA ROCHE-POSAY Cicaplast baume B5+ balzam 100 ml",
      "brand": { "@type": "Brand", "name": "LA ROCHE-POSAY" },
      "image": "https://www.benulekaren.sk/data/images/img-large/2/2_219432.jpg",
      "identifier": "1234567890123",
      "offers": {
        "@type": "Offer",
        "price": 13.12,
        "priceCurrency": "EUR",
        "priceSpecification": {
          "@type": "UnitPriceSpecification",
          "priceType": "https://schema.org/StrikethroughPrice",
          "price": 17.49,
          "priceCurrency": "EUR"
        },
        "availability": "https://schema.org/InStock",
        "priceValidUntil": "2026-12-31"
      }
    }
    </script>
    </body></html>`;
  const $ = cheerio.load(html);
  const result = spracujProdukt(karta, html);
  assert.ok(result, 'produkt sa mal spracovat');
  assert.equal(result.produkt, 'LA ROCHE-POSAY Cicaplast baume B5+ balzam 100 ml');
  assert.equal(result.znacka, 'LA ROCHE-POSAY');
  assert.equal(result.nova_cena, 13.12);
  assert.equal(result.povodna_cena, 17.49);
  assert.equal(result.zlavnene_percento, 24); // floor((17.49-13.12)/17.49*100) = floor(24.98) = 24
  assert.equal(result.dostupny, true);
  assert.equal(result.exspiracia, '2026-12-31');
  assert.equal(result.obrazok_url, 'https://www.benulekaren.sk/data/images/img-large/2/2_219432.jpg');
});

test('spracujProdukt: bez JSON-LD vrati null', async () => {
  const karta = { url: 'https://www.benulekaren.sk/produkt/test-123', nazov: 'Test', nova: 10, povodna: 20 };
  const result = spracujProdukt(karta, '<html><body>žiadne data</body></html>');
  assert.equal(result, null);
});

test('spracujProdukt: nedostupny produkt (OutOfStock)', async () => {
  const karta = { url: 'https://www.benulekaren.sk/produkt/test-123', nazov: 'Test', nova: 10, povodna: 20 };
  const html = `<html><body>
    <h1>Test Produkt</h1>
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": "Test Produkt",
      "offers": {
        "@type": "Offer",
        "price": 10,
        "priceCurrency": "EUR",
        "availability": "https://schema.org/OutOfStock"
      }
    }
    </script>
    </body></html>`;
  const result = spracujProdukt(karta, html);
  assert.ok(result);
  assert.equal(result.dostupny, false);
});
