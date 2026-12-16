/* =====================================================================
   DRUHY V PODKATEGÓRIÁCH – tretia úroveň filtrovania (index.html)

   Po kliknutí na podkategóriu (napr. Hygiena › Holenie a zastrihávače) sa vo
   filtroch ukáže riadok „Druh" (Strojčeky · Žiletky a hlavice · …) a pri
   niektorých podkategóriách aj „Pre koho" (Ženy · Muži).

   Druh sa určuje z NÁZVU PRODUKTU podľa pravidiel nižšie – netreba nič meniť
   v databáze a pravidlá platia hneď pre všetky zľavy.

   Ako pravidlá fungujú:
   - názov sa porovnáva malými písmenami a BEZ DIAKRITIKY (preto sú pravidlá
     písané bez mäkčeňov a dĺžňov: "ziletk" nájde aj „žiletky")
   - pravidlá sa skúšajú zhora nadol, platí PRVÉ, ktoré sedí → špecifickejšie
     pravidlá patria vyššie (napr. „náhradné hlavice" pred „zubné kefky")
   - produkt, ktorému žiadne pravidlo nesedí, nemá druh: vidno ho pod „Všetko"
   - poradie druhov v DRUHY je aj poradie tlačidiel na webe

   Overenie na reálnych názvoch: scraper/test/druhy.test.js
   ===================================================================== */
(function (koren) {
    const bezDiakritiky = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

    /* podkategória (ako ju vracia TaliraKategorie.podkat) → [[druh, pravidlo], …] */
    const DRUHY = {
        // ---------------------------------------------------------------- ZDRAVIE
        'lieky a zdravotnícke potreby': [
            ['Ortézy a bandáže', /\bortez|bandaz|\bsupport\b|\btejp|kinesio|\btape\b|elastick\w* obinadl|\blaket\b|nakolennik|chranic\w* (kolena|zapastia|clenka)|\bknee\b|\belbow\b|\bwrist\b|\bankle\b|kompresn\w* (pancuch|navlek)/],
            ['Zdravotnícke pomôcky', /first aid|lekarnick|naplast|obvaz|obinadl|\bgaza\b|dezinfek|teplomer|tlakomer|oxymeter|inhalator|odsavack|\btest\b|testy?\b|rusk\w* (na|proti)|\brusko|respirator|\bspray? do nosa\b|\bvata\b|strikack|\bpinzet|cistic\w* (usi|uchа)|\bear ?(cleaner|wax)|\bbebird\b|\botoskop|\bglukomer|kompres\b|chladiac\w* (vrecko|gel)|\bbarle|chodit/],
            ['Lieky', /\bmg\b|\btablet|\btbl\b|kapsul|\bsirup|\bmast\b|\bkrem\b|\bgel\b|kvapk|pastil|\bsprej\b|cipk|\bliek|\bbalzam\b|\bemulgel|\binjek|\bsacky?\b|\bprasok\b|ibuprofen|paralen|paracetamol|\bnurofen|capsagamma|voltaren|olynth|stoptussin/],
        ],
        'doplnky stravy': [
            ['Proteíny a športová výživa', /protein|\bwhey\b|\biso\b|kazein|\bgainer|kreatin|creatine|\bbcaa\b|\beaa\b|glutamin|aminokyselin|amino\b|pre-?workout|elektrolyt|iontov|\benerget|\btyck|\bbar\b|beta-?alanin|carnitin|karnitin|\btaurin|\bcitrulin|\barginin|\bgel\b.*\bsport|sportov\w* (vyziv|napoj)/],
            ['Minerály', /\bhorcik|magnez|magnesium|\bvapnik|\bcalcium|\bzinok|\bzinc\b|\bzelezo|\biron\b|\bselen|\bjod\b|\bdraslik|\bmedi?\b|\bchrom\b|mineral/],
            ['Vitamíny', /vitamin|multivit|multi-?gumm|\bb-?komplex|b-?complex|\bd3\b|\bk2\b|\bomega|rybi\w* olej|\bfolat|kyselin\w* listov|\bbiotin|\bkolagen|collagen|probiot|\bq10\b|koenzym/],
        ],
        // masáže a relaxácia – zámerne bez druhov

        // ---------------------------------------------------------------- HYGIENA
        'holenie a zastrihávače': [
            // peny a gély prvé: „Gillette ProGlide 200 ml" je gél, nie žiletka
            ['Peny a gély', /\bpena\b|\bpeny\b|\bgel\b|foam|holiac\w* (krem|mydl|olej)|\bbalzam|after ?shave|po holeni|shaving (cream|gel|oil|soap)|\b\d{2,3} ?ml\b/],
            ['Epilátory', /epil|silk.?epil|\bipl\b|lumea|\bdepila|\blaser\w* (epil|odstran)|perfect skin|bikin/],
            ['Žiletky a hlavice', /ziletk|\brazor\b|cepiel|\bblade|nahradn\w* (hlavic|britv|cepel|hrebe)|\bcassette\b|\bkazet|holiac\w* hlavic|\bhlavic|\bcomb\b|\bcombs\b|\bnastavce?\b|\bfusion\b|\bproglide\b|\bmach ?3\b|\bvenus\b|\bskinguard\b|\bgillette\b|\b\d{2}[bs]\b,? ?1 ks|\b21b\b/],
            ['Zastrihávače', /zastrihav|trimmer|clipper|\bstrojcek na vlasy|\bhc ?\d{3,4}|\bmg ?\d{4}|\bbt ?\d{4}|\bxt ?\d{4}|\ber-?g[bn]|\ben ?\d{2}\b|\bhair ?cut|quickcut|multigroom|\bbeard|\bfuz|\bvlasov\b|aio ?\d{4}|\d+ v 1\b|shave ?& ?style/],
            ['Strojčeky', /holiac\w* strojc|\bshaver|series ?[1-9]|\bwet ?& ?dry|\bwet&dry|\bes-?r[wtl]|\bnevo\b|\bfoil\b|\bshave\b|\bi9000\b|\bonde\b|\bonebl/],
        ],
        'zubná starostlivosť': [
            ['Náhradné hlavice', /nahradn\w* (hlavic|kefk|nastav)|kefkov\w* hlavic|\bhlavice\b|\bhlavic\b|\b(io|pro|ultimate clean|precision clean|cross ?action|sensitive clean)\b[^,]*\b\d+ ?ks\b|\brefill/],
            ['Elektrické kefky', /elektrick\w* (zubn|kefk)|\bsonic|sonicare|\bio ?(series ?)?\d|\boral-?b (pro|vitality|io)\b(?!.*\bks\b)|\bvitality\b|\bdiamondclean|\bion sonic|\bkids\b.*(oral-?b|sonic)|oral-?b - pro kids/],
            ['Medzizubné a ústne sprchy', /medzizubn|interdent|zubn\w* nit|\bfloss|spar\w*dl|ustn\w* sprch|irigator|flossjet|\bwaterpik|\bjet\b/],
            ['Ústne vody', /ustn\w* vod|mouthwash|listerine|ustn\w* (deodorant|sprej)|\bvoda\b/],
            ['Zubné pasty', /zubn\w* past|\bpasta\b|\bparodontax\b|toothpaste|\bpasty\b/],
            ['Manuálne kefky', /zubn\w* kefk|\bkefka\b|\bkefky\b|toothbrush/],
        ],
        'deodoranty': [
            ['Antiperspiranty', /antiperspir|anti-?perspir|\bclinical\b|\bderma control\b|\b48 ?h\b.*\bprotect|\bmaximum protect/],
            ['Deodoranty', /deodor|dezodor|\bdeo\b|\bbody spray\b|\btelov\w* (sprej|dezodor)|\bspray\b|\bsprej\b|\b\d{2,3} ?ml\b/],
        ],
        'mydlá a sprchovanie': [
            ['Mydlá na ruky', /mydl\w* na ruky|tekut\w* mydl|hand ?(soap|wash)|na ruky/],
            ['Sprchové gély', /sprchov|shower|\bgel\b|body ?wash|kupel|pena do kupel/],
            ['Mydlá', /\bmydl|\bsoap\b|\bbar\b/],
        ],

        // ---------------------------------------------------------------- PLEŤ, LÍČENIE
        'pleťové krémy': [
            ['Očné krémy', /\beye\b|ocn\w* (krem|gel|kontur|okoli)|okolie oci|pod oci|\bbright eyes\b|\beye ?(cream|patch|gel)/],
            ['Nočné krémy', /\bnight\b|nocn\w* krem|\bnocn|\bsleeping|\bovernight|\bpre noc\b/],
            ['Denné krémy', /\bday\b|denn\w* krem|\bdenn|\bspf ?\d|\bdaily\b|\bden\b/],
        ],
        'čistenie a odlíčenie': [
            ['Micelárne vody', /micelar|micellar|\bh2o\b|cleansing water|cistiac\w* vod|odlicovac\w* vod|dvojfaz|skin naturals\b(?!.*(gel|pena))/],
            ['Odličovacie oleje', /cleansing (oil|balm)|\boil\b|\bolej|\bbalm\b|balzam|\bmlieko\b|\bmilk\b/],
            ['Mydlá', /\bmydl|\bsoap\b|cleansing bar|\bbar\b/],
            ['Peny a gély', /\bfoam|\bpena\b|\bpeny\b|\bgel\b|\bcleanser|\bwash\b|cistiac\w* (gel|pena|emulz)|powder wash|mochi|rice cake|clay-to-foam|gel to foam|cleansing/],
        ],
        'make-up a púdre': [
            ['Korektory', /korektor|concealer|\bcorrect/],
            ['Bázy', /\bbaz[ay]\b|primer|podkladov\w* baz|\billuminiz|\bglow\b.*\bserum\b|\bfixac|setting spray/],
            ['Púdre', /\bpuder\b|\bpudr\w*|\bpowder\b(?!.*foundation)|\bloose\b/],
            ['Make-upy', /make-?up|foundation|\bskin tint|\btint\b|\bcc\b|\bbb\b|tonovac|\bfluid\b|\bcushion/],
        ],

        // ---------------------------------------------------------------- MÓDA
        'šperky': [
            ['Prstene', /prsten|\bring\b|velkost ?\d{2}\b|\b(19\d{4}|1[0-9]\d{4}c\d{2})|\bklayr/],
            // kódy: Pandora 29… náušnice, 39… náhrdelníky, 56…/59… náramky, 76…/79… prívesky;
            // JSB 924… náušnice; Rebecca BDVB/BDVK náramky, BDVO náušnice; Karl Lagerfeld KLAYR prstene, KLAYD náušnice
            ['Náušnice', /nausnic|\bearring|\bkruhov\w* nau|\bklapk|\b29\d{4}c|\bbdvoo|\bdvoo\d|\bklayd|\b924\d{5}/],
            ['Náhrdelníky', /nahrdelnik|retiazk|\bnecklace|\bchoker|\b39\d{4}c|\bbnl\d/],
            ['Náramky', /naramok|naramky|naramk|bracelet|\bbangle|\b59\d{4}c|\b56\d{4}c|\bbdvbo|\bbdvko|\bbhkb|\bbom\d|\bmagnetica\b/],
            ['Prívesky', /privesok|privesk|\bcharm|\bpendant|\b79\d{4}c|\b76\d{4}c|\bklipov|\btalizman|\bkriz/],
        ],
        'hodinky': [
            ['Digitálne', /digit|\bled\b|\bg-?shock\b.*\bdw|\bcasio\b.*\b[ab]\d{3}|\bmarvel\b|\bdetsk/],
            ['Analógové', /./],
        ],
        'okuliare': [
            ['Dioptrické', /dioptr|\bram(y|cek)?\b|okuliarov\w* ram|\boptick|\bprego\b|karen simonsen|\baor0\d\d|\b\d{2} \d{2} \d{3}\b|\breader\b|na citanie|\bmodr\w* svetl|blue ?light|\bpc\b/],
            ['Slnečné', /slnecn|\bsun|polariz|\buv ?400|\bspy\b|\balpina\b|\bveyrey\b|\blaceto\b|\bwaye\b|\bgranite\b|\boakley\b|ray-?ban|\bcarrera\b|\bpolaroid\b|\bmirror\b|zorni/],
        ],

        // ---------------------------------------------------------------- DOMÁCNOSŤ
        'náradie a dielňa': [
            ['Príslušenstvo', /vrtak|vrtaky|\bbit(y|ov)?\b|nadstav|adapter|kotuc|\blamel|brusn\w* (papier|kotuc|nadst|platn)|\bdierovk|vystruznik|oporn\w* tanier|\btycink|\bspon[ky]|\bklince?\b|\bskrutk|bateri[ae]\b|\bakumulator\b|\bpodlozk|\bzasuvk|\bprijimac|\bnahradn|\bkit\b|\bsada\b.*\b(bitov|vrtakov|nadstavcov)|\bpowerplus - poweb|\benergizer\b/],
            ['Aku náradie', /\baku\b|\b(12|18|20|36|40) ?v\b|li-?ion|cordless|bez aku/],
            // sieťové elektrické náradie (brúska 450 W…) zámerne bez druhu
            ['Ručné náradie', /kluc|klieste|kladivo|\bpila\b|skrutkovac|zvierk|vodovah|\bmeter\b|\bnoz\b|\bknife\b|\bkufor\b|\bskrink|\bsada naradia|s naradim|\bkrimp|leatherman|multitool|detektor|\bpilk|\bhoblik|\bdlat/],
        ],
        'kuchynské a domáce potreby': [
            ['Nože', /\bnoz(e|ov)?\b|\bknife|santoku|brusk\w* na noz|\bnozik|victorinox|\bspartan\b/],
            ['Riad a hrnce', /\briad|\bhrn(ce|iec|cov)\b|hrncek|panvic|permadur|\bwok\b|tlakov\w* hrniec|\bkastrol|\bpohar|\bsalk|\bhrnck|\bprib(or|ory)|\btaniere?|\bmisk|naci?ni|mlyncek|solnick|koreni|latte macchiato|\bzatka|\bteplomer|\bpizza|\bfilter\b|\bflow.?n|\bkanvic|\bdoska na krajanie|\bplech|\bforma na/],
            ['Upratovanie', /\bmop\b|\bmopy|vrec\w* na odpad|\bodpad|\bhubk|\bhandr|\bmetl|\bupratov|\bcistiac|\brukavice\b|\bvedro|\bkefa\b|\bstierk|vreckovk|\butierk|\bvlhcen/],
            ['Úložné', /\bbox\b|\bboxy\b|\bprepravk|\bdoz[ay]\b|\bkontajner|\buloz|\bkos\b|\bkosik|olovrant|\bvreck|\bdoza\b|\borganiz|\bstojan/],
        ],
        'vysávače': [
            ['Robotické', /robot|roomba|robostar|\b(q|s)\d{1,2} ?(vf|max|pro|ultra)\b|\bx\d{2} (ultra|pro)|\bsrv ?\d|\brover\b|\bl\d{2} ultra|\bf\d{2} ultra|\baqua 10 ultra (roller|track)|\bmira mop|\bh60\b|\bx60\b|\bq10\b|\bf25\b|\bmax 705|robot vacuum/],
            ['Tyčové', /tycov|\bstick\b|\bcordless\b|\bvt-[pk]\d|\bturbo ?vac|\bh15\b|\bwet ?& ?dry|\bsvc ?\d{4}ti\b|\b\d v 1\b|\bfloor ?washer|\bmop\b/],
            ['Podlahové', /podlahov|vreckov|bezvreckov|\bcyclon|silence ?force|\bcompactgo|\baerostar\b|\bro\d{4}/],
            ['Ručné', /rucn\w* vysav|\bhandheld|\bautovysav|\bcar ?kit\b|\bbl\d{4}|\bdustbuster|\bmini vysav/],
        ],
        'pracie prostriedky': [
            ['Aviváže a vône', /avivaz|perlick|\bparfum na bieliz|parfem na bieliz|\bvon\w* (do prania|na bieliz)|coccolino|\blenor\b|softener|\bq-?soft/],
            ['Kapsuly', /kapsul|\bpods?\b|gelov\w* tablet|\btablet|\bcaps\b|\bdiscs?\b|\bpapier|\bks\b/],
            ['Prášky', /prasok|prasky|\bpowder\b|\bbox\b|\b\d+(,\d+)? ?kg\b/],
            ['Gély', /\bgel\b|tekut|\bliquid|\b\d+(,\d+)? ?l\b|\b\d{3,4} ?ml\b|\bpd\b|\bprani\b/],
        ],

        // ---------------------------------------------------------------- TECHNIKA
        'slúchadlá a audio': [
            ['Soundbary', /soundbar|\btheatre\b|\bht-?s\d|\bdolby atmos\b|\bsound ?bar|\btas \d{3}/],
            ['Reproduktory', /reproduktor|\bspeaker|\bparty\b|\bboss\b|\bsirius\b|\bblaze\b|\bult field|\bclipbeat|\bresonex\b|\bsss ?\d{4}|\bssb ?\d{4}|\bboombox|\bsoundbox|\bflip ?\d|\bcharge ?\d|\bgo ?\d\b.*jbl/],
            // do uší pred „cez hlavu": „Lamax Buds1 ANC" sú do uší, hoci majú ANC
            ['Do uší', /do usi|\bbuds?\d?\b|\bpods\b|\bpins\b|\btws\b|\bearbud|\bin-?ear|\bbeans\b|earpods|\bsennheiser cx|\bsportovn\w* slu|\bstellar\b|\bsora\b|\borion\b|\bsense lite\b|\blive flex\b|\bc[45]0i\b|\bv40\b|\bbuddy\b|\bsep \d{3}bt|\bt110\b|\bspacepods|\bfree ?\d|\bsep (sheen|grim)\b/],
            ['Cez hlavu',/headset|nahlavn|cez hlavu|over-?ear|on-?ear|\banc\b|\bquantum\b|\barctis\b|\binzone\b|\bkraken\b|\bcloud\b|\bgaming\b|\bhive prodigy|\btour one|\btune \d{3}|\blive \d{3}|\bq30\b|\bace\b|\btah\d|\bhp ?(flash|easy|\d{2})|\brs ?\d{3}\b|\bkph|\bshp\d|\bmesa\b|\bboost (pro|ultra)\b|\bbeatcomfort|\bsentinel|\bcyberwave|\bvulcan\b|\bphantom\b|\bbiohazard\b|\bodyssey\b|\bbattle\b|\bgh\d{3}|\bgxt|\bshc\d|\bh1\b|\bsep corporate|\bslucha/],
        ],
        'obaly a ochranné sklá': [
            ['Ochranné sklá a fólie', /\bsklo\b|\bskla\b|\bglass\b|tvrden|\bfoli|protector|privacy|paper ?feeling|paperlike|flexibleglass|\barc\+|\b1up\b|silky matt|stratcore|watch protection|diamondshiel|quantum eye/],
            ['Obaly a puzdrá', /\bcase\b|\bobal|\bpuzdr|\bkryt|flip|\bcover\b|\bram\b|\bbumper|\blanyard|\bpouzdro|\bpencil case|\bhardshell|\bmagcase|\barmor\b/],
        ],
        'myši a klávesnice': [
            ['Sety', /\bcombo\b|s mysou|klavesnic\w* a mys|keyboard and mouse|\bset\b|\bs klavesnic|\bkomplet/],
            ['Klávesnice', /klavesnic|keyboard|\btkl\b|\bkailh|\bgateron|\bswitch\b|\bcz\/sk\b|\bus\b|\ben\b|\bornata\b|\bapex\b|\bk\d{3}\b|\buniform\b|\btango\b|\bmechanic/],
            ['Myši', /\bmys\b|\bmysi\b|\bmouse\b|\bdpi\b|deathadder|pulsefire|\bg10[0-9]\b|\bg50[0-9]\b|\brival\b|\baerox\b|\bvenom\b|\bscourge\b|\bghoul\b|\blich\b|\bwt\d{3}\b|\bm\d{3}\b|\bvertical|\bvt1|\bmarrok|\bgm\d{3}|\bml\d{3}|\bmarshmallow|\bmd100|\bamr\d|\belements\b|\bcarbon\b/],
        ],
        'kancelária a ergonómia': [
            ['Stoličky', /stolick|\bchair\b|\bkreslo|\bsedadl|\bandaseat\b|\barozzi\b|\bavanti\b|\bluna\b|\bergowork|\bkaiser\b(?!.*tabletop)/],
            ['Stoly', /\bstol\b|\bstoly\b|\btable\b|\bdesk\b|\baltar\b|\baurora\b|\bgalley\b|\bpit\b|\bframe\b|\btabletop|\bsklopn|\bfixn\w* stol/],
            ['Držiaky a podstavce', /drziak|\barm\b|kĺbov|klbov|\bmonitor|podstav|stojan|\bme\d{2}\b|\bmh\d{2}\b|\bmisura\b|\bslatwall|\blista\b|\bm\d{3}b\b|\bf\d{3}b\b|\bfxl\d|\btube\b|\bbig load|\bt\d{3}b\b|\bnts-?\d/],
        ],
        'nabíjačky a powerbanky': [
            ['Powerbanky', /power ?bank|powerbank|\bmah\b|\bboost ultra\b|\bjump start|\bstarter\b/],
            ['Do auta', /car charger|do auta|\bauto|\bcar\b|ventilac|\bca\d{2}\b/],
            ['Bezdrôtové nabíjačky', /bezdrot|wireless|\bqi2?\b|magsafe|\bmagnetic pad|\bwqt|\bwt10/],
            ['Sieťové nabíjačky', /nabijack|charger|adapter|\bgan\b|\bwac-?\d|\bcompact a\d|\bapex [tg]\d|\b\d{2,3} ?w\b/],
        ],

        // ---------------------------------------------------------------- ŠPORT
        'cyklistika': [
            // príslušenstvo „na bicykel" (pumpa, stojan, košík…) musí byť pred bicyklami
            ['Zámky', /zamok|\block\b|\bbordo\b|\bugrip|\btresor|\braydo|\bivytex|\bprimo\b|\bpk symbols|\bmovistar|\btrelock\b(?!.*(svetl|lamp))|\bkodov|\bcode\b|\babus - \d{4}c\//],
            ['Okuliare', /okuliar|\blens\b|zornik|\bsonic\b|\bspeedlab\b|\bspeedcraft|\bhypercraft|\bram 2\.0|\bphotochrom|\bvantage\b|\bvorteks\b|\bpulse ath|\bath\d{2}/],
            ['Prilby', /prilb|helmet|\bmips\b|\balpina\b|\babus\b|\bmet - hooray|\bgiro\b|\betape\b|\bone - touch\b/],
            ['Svetlá', /svetl|\blamp|\bbuster\b/],
            ['Pumpy a náradie', /pump|\bkluc|naradie|\bstojan|zdvihak|cisten|\bmontaz|\bpracka\b|spare parts/],
            ['Nosiče a doplnky', /sedack|\bnosic|\bkosik|\btask|\bb,?fix|\btyc\b|\bhamax\b|\bdrziak|\bfl[ae]s|\bplastenk/],
            ['Plášte a diely', /\bplast(?!enk)|\bpneu|\bduse|\bventil|\bvalves?\b|\bsedlo\b|\bpedal|\bkluk|\bfc-?m\d|\bmatic|\bbrzd|\bretaz|\bkazeta\b|\bschwalbe\b|\bcontinental\b|\bshimano\b(?!.*obuv)|\bthinkrider\b|\btubeless/],
            ['Oblečenie a obuv', /rukavic|gloves|\bdres|\bmesh\b|\bobuv|\btretr|\bbund|\bnohavic|\bsortk/],
            ['Bicykle', /\bbicyk|\bbike\b|e-?bike|\be-?(city|gravel|citybike)|\btreking\b|\bmountainbike|\bcompactbike|\bcargo\b|\b(12|14|16|20|24|26|27,5|28|29)"|\blow step\b|\bover 29|\bolpran\b|\badore\b/],
        ],
        'fitness a posilňovanie': [
            ['Bežecké pásy a stroje', /bezeck\w* pas|treadmill|walking ?pad|\bstepper\b|\brotop|\bbody ?trainer|\bbodytrainer|\bvibra|\bbench\b|\blavic|polohovateln|\bcyberpad|\bfoldi|\bspacewalk|\bergometer|\bvesl|\bposilnovac\w* veza/],
            ['Švihadlá', /svihad|\brope\b(?!.*15 m)/],
            ['Podložky na cvičenie', /podlozk|\bmat\b|\bjog[ay]|\bpuzzle\b/],
            ['Gymnastické lopty a balančné pomôcky', /balanc|\bvalec|\broller|\bbosu|\bcore ?(board|sliders)|\bsliders|\bpilates|\bhula|\bobruc|\blopt|\bslimfit\b|\btransparent \d{2} cm|\bcorlok|\brotana\b|\bab wheel|koliesko/],
            ['Činky a záťaže', /\bcink|\bcinie?k|jednoruck|kettlebell|\bzataz|\bzavazi|\bpowerbag|\bsandbag|\btyc\b|\brychlouzaver|\bbarbell|\bdip belt|zatazov\w* vest|\bpowerball|\bvinylov|\b\d+(,\d)? ?kg\b/],
            ['Gumy a expandéry', /\bgum|expander|expand[ée]r|resistance|\bband\b|\bpopruh|\btrx\b|\brubber\b|posilnovac\w* lano/],
            ['Box', /\bbox|\bvrece\b|heavy bag|\bmouthguard|\beverlast/],
            ['Doplnky a príslušenstvo', /bandaz|\bstraps?\b|trhack|\bnavlek|\buterak|\bopasok|\bgrip\b|\brukavic|\bhrazd|do dveri|\bkruhy\b|\bpush ?up|\bkluky|\bfit prep|\bsack|\bpasky\b|\breflex|\bsupport\b|\badapter|\bsiet\b|\bkad\b|ice bath/],
        ],

        // ---------------------------------------------------------------- ZÁBAVA, DETI
        'videohry': [
            ['PC', /\bpc\b|\bsteam\b|\bwindows\b|\bdigital\b|\barma\b(?!.*(ps|xbox|switch))/],
            ['PlayStation', /\bps ?[45]\b|playstation/],
            ['Xbox', /\bxbox/],
            ['Nintendo Switch', /switch|nintendo|nintentdo/],
        ],
        'hračky': [
            ['Knihy a vzdelávacie hračky', /\bknih|\bkniz|lepork|maluj|malovank|omalovank|samolepk|kartick|abeced|ucen|naucn|vzdelav|montessori|motorick|vkladac|predloh|bludis|\bhodiny\b|poznav|tvary|xylofon|sachy|geometr|logick|zmyslov|\bsnurov|interaktivn|\bvtech\b|\bmideer\b/],
            ['Stavebnice', /stavebnic|\blego\b|\bkocky\b|\bkonstrukc|\bgravitrax\b|\bduplo\b|\bmerkur/],
            ['Bábiky a plyšáky', /babik|babatk|\bdoll\b|\bplys|\bplush|\bobleck|\boblecek|\breborn|\bl\.? ?o\.? ?l\b|\bbarbie|\bfigurk|\bmimon|\bminiverse|\bpostavic/],
            ['Autíčka a vozidlá', /\baut[oa]\b|\bautick|\bkamion|\bnaklad[ac]|\brc\b|\bracer\b|\bbumper\b|\bgrand prix\b|\bmotork|\bvespa\b|\bhonda\b|\bmercedes\b|\bvlak|\bbager|\bpolicajn|\brock climber|\bvozidl|\bbuddy - toys b(pc|ec|rc|2\d)/],
            ['Hry na povolania', /\bvozik\b|\bkufor\b|\bkufrik|\bsalon\b|kuchyn|\bdielna|\blekar|\bpokladn|\bobchod|\bnaradie\b/],
            ['Hry a puzzle', /\bpuzzle|\bhra\b|\bhry\b|\bspolocensk|\bkartov|\bstiraci|\bpexes|\bdomino\b|\bkvarteto/],
            ['Pre najmenších', /\bbaby\b|\bhrkal|\bkusatk|\bzirafa|\bsophi[ae]\b|\bvulli\b|\bchodit|\bkupel|\bhappling|\btannleke|\b0m\+|\bmoja prva/],
        ],
    };

    /* staré a iné názvy podkategórií → názov v DRUHY */
    const ALIAS = {
        'lieky a zdravotnícke': 'lieky a zdravotnícke potreby',
        'holenie a depilácia': 'holenie a zastrihávače',
        'dezodoranty': 'deodoranty',
    };
    const kluc = pod => { const p = String(pod || '').trim().toLowerCase(); return ALIAS[p] || p; };

    /* druh produktu, alebo '' keď ho nevieme určiť */
    function druh(pod, nazov) {
        const pravidla = DRUHY[kluc(pod)];
        if (!pravidla) return '';
        const n = bezDiakritiky(nazov);
        for (const [d, re] of pravidla) if (re.test(n)) return d;
        return '';
    }
    /* poradie druhov pre tlačidlá; [] = podkategória druhy nemá */
    const druhyPre = pod => (DRUHY[kluc(pod)] || []).map(([d]) => d);

    /* -------------------------------------------------------------- PRE KOHO
       V týchto podkategóriách sa pohlavie odhadne z názvu, keď ho e-shop neuviedol.
       Hodnoty ako v stĺpci pohlavie: 'ženy' | 'muži' | 'unisex'. */
    const S_POHLAVIM = new Set(['holenie a zastrihávače', 'deodoranty', 'mydlá a sprchovanie', 'šperky', 'hodinky', 'okuliare', 'pleťové krémy']);
    const UNISEX = /\bunisex\b|\bcouples\b|\bpre (neho a pre nu|oboch)\b/;
    const ZENY = /\bdam(sk|y)|\bzensk|\bpre zeny|\bwomen|\bwoman\b|\bfemme\b|\bfor her\b|\blady\b|\bladies\b|\bpour femme\b|\bt-?lady\b|\bgirl|\bdievc|\bvenus\b|silk.?epil|\bepil|\bipl\b|\blumea\b|\bbikin|\bscarlette\b|\bcarlie\b|\blovely\b|\bes\d{4}\b|\bfossil\b.*\bes\d|\bmichael kors\b.*\b(darrington mini|mk4\d{3})|\bdkny\b|\bpandora\b|\bjsb\b|\bbijoux\b|\bswarovski|\bvictoria ?cruz|\brosefield\b|\btous\b|\bbrosway\b|\bhot ?- ?diamonds\b|\bsilver ?- ?cat\b|\brebecca\b|\bmorellato\b|\bnausnic|\bnahrdelnik|\bprivesok|\bperl|\beverything for her\b|\bpink\b|\bruzov/;
    const MUZI = /\bpansk|\bmuzsk|\bpre muzov|\bmen\b|\bmen\+|\bmen ?expert|\bfor men\b|\bman\b|\bhomme\b|\bpour homme\b|\bfor him\b|\bgent\b|\bboy\b|\bchlap|\bold spice\b|\bstr8\b|\baxe\b|\bgillette\b(?!.*venus)|\bfusion\b|\bproglide\b|\bmach ?3\b|\bbeard|\bfuz|\bholiac\w* strojc|\bshaver|\bi9000\b|\bseries ?[3-9]\b|\bzastrihavac fuz|\bfs\d{4}\b|\bme\d{4}\b|\bsport tourer\b|\bbreaker\b|\bracer\b|\bmagnum\b|\bbasketball\b|\bmaddox\b|\bdiesel\b|\bemporio armani - (couples|eagle)/;

    /* pohlavie produktu: z e-shopu (z.pohlavie), inak odhad z názvu; '' = nevieme */
    function pohlavie(pod, nazov, zEshopu) {
        if (zEshopu) return zEshopu;
        if (!S_POHLAVIM.has(kluc(pod))) return '';
        const n = bezDiakritiky(nazov);
        if (UNISEX.test(n)) return 'unisex';
        const z = ZENY.test(n), m = MUZI.test(n);
        if (z && !m) return 'ženy';
        if (m && !z) return 'muži';
        return '';
    }

    koren.TaliraDruhy = { DRUHY, ALIAS, druh, druhyPre, pohlavie, bezDiakritiky };
})(typeof window !== 'undefined' ? window : globalThis);
