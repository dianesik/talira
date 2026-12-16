# Bod 14 – neutrálny rod (vykanie/plurál): zoznam zmenených textov

> **Historický dokument (bod 14, november 2026).** Web sa neskôr vrátil k tykaniu (beta checklist D1). Vykanie ostalo len v právnych textoch.

Všetky texty prepísané z tykania a ženského rodu do neutrálnej podoby (vykanie/plurál).
Súbory: `prihlasenie.html`, `index.html`, `wishlist.html`, `archiv.html`, `podmienky.html`, `ochrana-udajov.html`.

## prihlasenie.html (entry)
| Pôvodne | Nové |
|---|---|
| …čo ťa naozaj zaujíma. (meta) | …čo vás naozaj zaujíma. |
| Zľavy, ktoré by si inak prehliadla (title) | Zľavy, ktoré by ste inak prehliadli |
| Nájdi zľavu, ktorú si zaslúžiš. | Nájdite zľavu, ktorú si zaslúžite. |
| …sledujeme za teba | …sledujeme za vás |
| …ktorú u nás nájdeš | …ktorú u nás nájdete |
| Talira je tvoj osobný výber… čo naozaj používaš… ťa nebude zdržiavať. | Talira je váš osobný výber… čo naozaj používate… vás nebude zdržiavať. |
| Napíš to vlastnými slovami. | Napíšte to vlastnými slovami. |
| Ty dostaneš len to, čo ťa zaujíma / z tvojho wishlistu / ktoré nechceš. | Dostanete len to, čo vás zaujíma / z vášho wishlistu / ktoré nechcete. |
| Jeden e-mail a zajtra ráno máš… | …máte svoje zľavy pripravené. |
| Vytvor si účet a už nezmeškáš… | Vytvorte si účet a už nezmeškáte… |
| Vytvorením účtu súhlasíš… tvoje údaje, nájdeš v… | …súhlasíte… vaše údaje, nájdete v… |
| Už máš účet? Prihlás sa | Už máte účet? Prihláste sa |
| Tvoje zľavy na teba čakajú. | Vaše zľavy na vás čakajú. |
| Zapamätaj si ma | Zapamätať si ma |
| Ešte nemáš účet? Pridaj sa | Ešte nemáte účet? Pridajte sa |
| Pošleme ti odkaz, cez ktorý si nastavíš… | Pošleme vám odkaz, cez ktorý si nastavíte… |
| Nastav si nové heslo | Nastavte si nové heslo |
| Potom ťa pustíme rovno k zľavám. | Potom vás pustíme rovno k zľavám. |
| Pozri sa do schránky / Skús sa prihlásiť / Skús to o chvíľu / Skús to znova | Pozrite sa… / Skúste sa… / Skúste to… |
| Poslali sme ti e-mail… Klikni na odkaz… a si dnu. | Poslali sme vám… Kliknite na odkaz… a ste dnu. |
| Si prihlásená ako | Ste prihlásení ako |
| Je v tvojom rozpočte. (demo) | Je vo vašom rozpočte. |

## index.html
| Pôvodne | Nové |
|---|---|
| Nájdi zľavu, ktorú si zaslúžiš (title + tagline) | Nájdite zľavu, ktorú si zaslúžite |
| Ukáž ďalšie | Zobraziť ďalšie |
| Zľavy, ktoré si už prepásla | Zľavy, ktoré ste už prepásli |
| Skús iný e-shop alebo slovo. | Skúste iný e-shop alebo slovo. |
| Otvor e-shop… dostaneš sa rovno… | Otvorte e-shop… dostanete sa rovno… |
| …nájdeš ju tu. | …nájdete ju tu. |
| Skús iné slovo alebo zruš niektorý filter. | Skúste iné slovo alebo zrušte niektorý filter. |
| Nepodarilo sa uložiť. Skús to znova. | …Skúste to znova. |
| Zadaj kód v košíku | Zadajte kód v košíku |

## wishlist.html
| Nájdi zľavu, ktorú si zaslúžiš. | Nájdite zľavu, ktorú si zaslúžite. |
| Ťukni na srdiečko… sa ti páči, a nájdeš ju tu. | Ťuknite na srdiečko… sa vám páči, a nájdete ju tu. |
| Skús obnoviť stránku / Skús to znova | Skúste… |

## archiv.html
| Prehľad výsledných zľav nájdeš nižšie | …nájdete nižšie |

## podmienky.html
Vykanie v celom dokumente; ženské tvary → neutrál:
Registrovaným používateľkám → používateľom · obsah určený pre členky → pre používateľov ·
práva spotrebiteľky → práva spotrebiteľa · Ako spotrebiteľka môžeš → Ako spotrebiteľ môžete ·
čo si chcela → čo ste chceli · keď si ho sama objednáš → keď si ho sami objednáte ·
+ všetky „môžeš/máš/ťa/tvoj/budeš/uveď/chráň/napíš/skontroluj" → vykanie.

## ochrana-udajov.html
Vykanie v celom dokumente; ženské tvary → neutrál:
každá používateľka → každý používateľ · ktoré si sama nastavíš → ktoré si sami nastavíte ·
aby si sa nemusela prihlasovať → aby ste sa nemuseli prihlasovať ·
+ všetky „tvoj/tebe/ťa/môžeš/máš/napíšeš/klikneš/pošli" → vykanie.

## Ešte otvorené (mimo repa)
- **E-mailové šablóny** (potvrdenie registrácie, reset hesla, upozornenia) sú konfigurované v **Supabase dashboarde**, nie v repozitári. Tieto treba upraviť ručne v Supabase → Authentication → Email Templates. Viem dodať navrhnuté neutrálne znenia.
- **admin.html** je interný nástroj (len pre teba) – pár komentárov v kóde „zákazníčky" som nechal, nie sú viditeľné používateľom. Ak chceš, prepíšem aj ich.
