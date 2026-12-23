# 📺 KinoX — IPTV voor Android, Windows en web

Gratis films, series en live tv op één plek, plus je eigen IPTV-abonnementen.
Alles blijft zichtbaar: er wordt niets gecontroleerd, verborgen of samengevoegd — elke zender, serie en film staat er zoals de bron hem aanlevert.

**Downloads (Android .apk / Windows .exe):** [Releases → latest](https://github.com/Darude91/Regtur/releases/latest)

## Ingebouwde mpv = de echte libmpv van MPVNova (tv) en mpv for Android (telefoon)
- **Twee Android-APK's:** `KinoX-tv.apk` voor Android TV / Google TV / Fire TV en `KinoX-phone.apk` voor telefoon en tablet. De ingebouwde mpv is niet meer een losse AAR van derden, maar precies de libmpv-build van de bijbehorende app: **MPVNova** (tag `2026-12-09-hotfix2`: OpenSSL, LuaJIT, FFmpeg n9.1, libass-fork en de MPVNova-patches) op de tv en **mpv for Android** (release `2026-09-17`: mbedTLS, Lua 5.2, FFmpeg n9.0) op de telefoon.
- Waarom twee APK's: de libs heten in beide apps hetzelfde (`libmpv.so`, `libavcodec.so`, …) maar zijn niet uitwisselbaar.
- Bron, build en herkomst: zie [`native/README.md`](native/README.md).

## v2.10.28 — decoder "direct naar scherm"
- 🎞 Decoder heeft een vierde keuze: **direct** (`vo=mediacodec_embed` + `hwdec=mediacodec`): de decoder van de tv schrijft zonder GPU rechtstreeks naar het scherm, zoals Netflix/VLC. Volgorde: automatisch → kopie → software → direct.
- mpv tekent dan geen ondertitels; KinoX toont de tekst (`sub-text`) zelf in een tekstvak met dezelfde grootte/positie/kleur-instellingen. Beeld-ondertitels (PGS/DVD/DVB) schakelen die stream automatisch terug naar kopie.
- Werkt `mediacodec_embed` niet in deze libmpv, dan valt KinoX na 2 s terug op kopie en onthoudt dat. Beeldverhouding (⛶) en kleurinstellingen hebben in deze modus geen effect.

## v2.10.27 — MPVNova-standaardopties op de tv
- tv: `display-fps-override` (scherm-Hz), `video-sync=audio`, `interpolation=no`, `deband=no`, `vd-lavc-fast=no`, `vd-lavc-skiploopfilter=default`, `vd-lavc-threads=0`, `framedrop=vo`, `osd-on-seek=no`, `osd-bar=no`, `demuxer-mkv-subtitle-preroll=yes`, achteruit-cache 64 MiB (film/serie) en `hwdec-codecs` zoals MPVNova (mpeg2/mpeg4 weer in hardware; v2.10.25 haalde die eruit).
- Bewust anders: `tls-verify=no`, `input-default-bindings=no`, cache/probesize/timeshift voor live en streams.

## v2.10.26 — beeldverhouding zoals MPVNova
- Aanpassen/Vullen/16:9/4:3 zetten nu dezelfde mpv-opties als MPVNova (`video-aspect-method=container`, `video-aspect-override=no`, `panscan`), ook bij "Aanpassen" en bij het starten; niet meer de verouderde waarde `-1`.

## v2.10.25 — decoder per stream onthouden
- Standaard weer "automatisch" (snelste pad, zoals MPVNova). De keuze geldt nu per stream en niet meer globaal.
- Geeft een stream problemen (vastlopen, of jij drukt op 🎞 Decoder → kopie/software), dan onthoudt KinoX dat voor streams met dezelfde codec, profiel, resolutie en pixelformaat; de volgende keer start zo'n stream meteen met die decoder. Terug naar "automatisch" via dezelfde knop wist de herinnering.
- tv: mpeg2/mpeg4 worden in software gedecodeerd (hardware-decoders van veel tv's geven daar groene/zwarte beelden op).

## v2.10.24 — live zoeken terug, decoder-terugval
- Zoeken: resultaten verschijnen ~250 ms nadat je stopt met typen (Enter werkt nog steeds meteen).
- Speler: `profile=fast` nu ook op tv (oorzaak zwart beeld Philips). Op tv is de decoder standaard "hardware (kopie)"; staat hij op "automatisch" en loopt het beeld vast of valt weg, dan schakelt KinoX zelf naar kopie.

## v2.10.23 — beeld op de Philips-tv: scherm opgezet zoals mpvNova
- De ingebouwde mpv op tv gebruikt exact dezelfde libmpv als mpvNova, en mpvNova speelt op die Philips wel goed. Het verschil zat dus niet in de decoder maar in hoe KinoX het scherm opzet. Nu hetzelfde als mpvNova: venster in RGBA_8888, zwarte vensterachtergrond in plaats van een zwarte bovenliggende view, en de weergave (vo) wordt bij de eerste koppeling niet meer dubbel gestart.
- De Philips-standaard “hardware (kopie)” uit 2.10.22 is weer teruggedraaid (mpvNova gebruikt daar ook automatisch). De automatische terugval bij ontbrekend beeld en de knop “🎞 Decoder” blijven.

## v2.10.22 — zwart beeld met geluid in de ingebouwde mpv (o.a. Philips-tv's)
- Oorzaak: sommige tv's (zoals Philips/TP Vision) kunnen de directe hardware-weergave (mediacodec) niet tonen, terwijl het geluid wél speelt.
- Op Philips/TP Vision-toestellen start de speler nu standaard met de veilige modus “hardware (kopie)”.
- Ziet de speler na 6 s dat er geen beeld binnenkomt, dan schakelt hij zelf naar de volgende decoder (automatisch → kopie → software) en onthoudt dat voor dit toestel.
- Nieuwe knop **🎞 Decoder** in de speler: wisselt handmatig tussen automatisch, hardware (kopie) en software; de keuze blijft bewaard.

## v2.10.21 — intro-einde herkennen en onthouden (geen “+10 s meer” meer)
- De knop “+10 s meer” is weg. KinoX leert nu zelf waar de intro van een serie eindigt:
  1. **Hoofdstukmarkeringen** in het bestand (intro/opening/titelmuziek) gelden meteen en exact (Android/TV en Windows).
  2. **Leren van jou:** druk je op “Intro overslaan” of spoel je zelf voorbij de intro en kijk je daarna 8 seconden gewoon door, dan geldt die plek als intro-einde. Spoel je direct nog eens bij, dan telt de verbeterde plek. Per serie bewaart de app de laatste 5 metingen en gebruikt de middelste waarde, dus één afwijkende aflevering verstoort niets.
  3. Vanaf de volgende aflevering springt de knop meteen naar dat moment en verdwijnt hij precies daar. Gewist worden kan met “Intro-tijden wissen” in Instellingen.
- De instelling “sprong in seconden” geldt alleen nog voor de allereerste aflevering van een serie.
- Werkt in de webspeler, de ingebouwde mpv op Android/TV en mpv op Windows.

## v2.10.20 — intro-knop verdwijnt direct, en lichter op de achtergrond
- “Intro overslaan” verdwijnt nu meteen na de intro (zonder opgeslagen intro-einde: na de ingestelde intro-lengte + 15 s, voorheen + 120 s). Na één keer “+10 s meer” onthoudt de app het exacte intro-einde per serie.
- Sneller en zuiniger, zonder iets aan beeld of speler te veranderen: grote playlists worden regel voor regel gelezen (±30% sneller, veel minder geheugen), tekst-opmaak (`esc`) doet geen onnodig werk meer, het instellingenscherm wordt tijdens het laden niet meer onzichtbaar opnieuw opgebouwd, en de Android-speler zet tekst in de balk alleen nog als hij echt verandert.

## v2.10.19 — ondertitelweergave en beeldverhouding
- Nieuw in Instellingen → Beeld en ondertitels: grootte (klein tot extra groot), positie (onderaan / iets hoger / hoog), stijl (wit of geel, met rand of op donkere balk) met een voorbeeld, en de standaard beeldverhouding.
- Geldt voor de ingebouwde mpv op Android/TV, mpv op Windows en de webspeler (daar bepaalt de browser de positie).
- Tijdens het kijken: knop “⛶ Beeld” (Android, webspeler) wisselt tussen aanpassen, vullen (bijsnijden), 16:9 uitgerekt en 4:3. In mpv op Windows: Shift+A en W.

## v2.10.18 — abonnement veel makkelijker invoeren
- **Invullen via je telefoon** (Instellingen → IPTV-abonnementen, Android/Android TV en Windows): de tv toont een QR-code, je scant die met je telefoon, plakt daar je link of gegevens en drukt op Versturen. Het abonnement verschijnt direct op de tv. Werkt alleen op hetzelfde wifi; de pagina is beveiligd met een code (na 5 foute pogingen stopt hij) en gaat weer uit zodra je het scherm sluit.
- **Slim plakveld**: plak een M3U- of Xtream-link (of "server, gebruikersnaam, wachtwoord") en het formulier vult zichzelf in en kiest het juiste type.

## v2.10.17 — rustiger, staand én liggend
- Kop zakt onder de Android-statusbalk (tijd/batterij lagen over logo en knoppen) en kan nooit meer breder worden dan het scherm.
- Staand: vlakke, stille knoppen; onderbalk met grijze iconen (alleen de actieve kleurt), korte naam "Gekeken"; kleiner poster, titel max. 2 regels.
- Liggend op de telefoon: één compacte kopregel in plaats van twee rijen, hero met poster rechts, veel meer ruimte voor beeld.
- Minder gloed en schaduw overal, geen springende kaartjes op aanraakschermen.

## v2.10.16 — NL in titel of categorie: geen dubbele ondertitels meer
- De NL-herkenning mist niets meer: `NL | Titel`, `┃NL┃`, `|NL|`, `(NL)`, `Titel NL`, `Titel - NL` en een categorie die NL heet (ook met andere soorten verticale streepjes).
- Bij zo'n titel wordt geen ondertitel gedownload én zet de speler (ingebouwde mpv op Android/TV, mpv op Windows, webspeler) het ingebouwde ondertitelspoor niet meer vanzelf aan. Handmatig kiezen in het spoorkeuzemenu kan nog.

## v2.10.15 — beeld liep heel traag bij de eerste serie na het opstarten
Bij de eerste serie/film na het opstarten van de app liep het beeld heel traag; daarna was alles goed. Oorzaak (waarschijnlijk): de ondertitel werd 4 s ná de start toegevoegd, en dat start in libmpv de ondertitel-engine (libass + fontconfig, lettertypen inlezen) midden in het afspelen. Live tv heeft nooit een ondertitel, dus die engine was nog niet opgestart; bij de tweede aflevering is alles al warm.
- De speler start nu **gepauzeerd** (spinner), voegt de ondertitel meteen toe en begint pas te spelen als dat klaar is (max. 8 s wachten). Tik je zelf op ▶, dan begint hij direct.
- **Diagnose-log voor films/series:** `Android/data/<app>/files/kinox-mpv.log` (wordt elke sessie overschreven). Blijft het toch traag, stuur dan dit bestand mee: het toont of de hardware-decoder (mediacodec) is gestart en waar de tijd naartoe gaat.

## v2.10.14 — zoekbalk, opnameknop, cursor
- **Zoekbalk** werd door de knoppen in de bovenbalk dichtgedrukt tot een klein ovaaltje (staand én liggend op de telefoon). Staand krijgt de zoekbalk nu een eigen rij over de volle breedte; liggend/smal zijn de knoppen alleen een icoon en blijft de balk minimaal 180 px breed.
- **Opnameknop (⏺)** staat niet meer in het hoofdmenu, maar verschijnt alleen op de tab Live TV.
- **Letters omgekeerd (mama → amam):** de cursorcontrole van v2.10.12/13 greep nooit in, omdat de cursor tijdens het input-event al op 0 stond. Nu wordt een cursor op positie 0 (terwijl er tekst staat en je zelf niet getikt hebt) direct naar het einde gezet.

## v2.10.13 — zoeken pas bij Enter
De pagina werd tijdens het typen opnieuw opgebouwd, waardoor de cursor van het zoekveld op telefoon én tv naar het begin sprong (house → esuoh). Zoeken gebeurt nu bij Enter / de zoektoets van het toetsenbord (of als je het veld verlaat). Veld leegmaken herstelt de lijst meteen.

## v2.10.12 — zoekveld: letters omgekeerd (telefoon)
Op sommige telefoons sprong de cursor na elke letter naar het begin (rick → kcir). Het zoekveld is nu een gewoon tekstveld met zoek-toetsenbord, wacht met zoeken tot het toetsenbord klaar is met samenstellen en zet de cursor terug als hij ineens naar het begin springt.

## v2.10.11 — “NL |” in de titel
Ook “NL | Titel” (met of zonder spaties, ook midden in de titel) telt als Nederlands: geen ondertitel downloaden.

## v2.10.10 — geen ondertitel downloaden bij (NL)-titels
Staat er (NL), [NL], |NL| of “NL:” bij de titel van een serie of film, dan downloadt KinoX geen ondertitel meer (ook niet vooraf zoeken). Zo komt er geen tweede ondertitel bovenop een ingebakken ondertitel.

## v2.10.9 — haperend beeld bij de eerste sessie
De font- en shadercaches van de ingebouwde mpv stonden in de cachemap van Android, die (vooral op tv) vaak wordt leeggemaakt. Daardoor moest bij de eerste afspeelsessie opnieuw het fontcache (voor ondertitels) en de videoshaders worden opgebouwd, wat haperen geeft. Ze staan nu in de blijvende app-map.

## v2.10.8 — opnames plannen en opnemen in de speler
- **Opnames plannen vanuit de programmagids** (📅 bij een zender): bij elk programma dat nog moet beginnen staat **⏺ Opnemen**; nog eens tikken = annuleren. Bij het programma dat nu loopt neemt ⏺ meteen op tot het einde. Een opname start standaard 1 min eerder en stopt 5 min later (⚙ → Opnames, instelbaar).
- **⏺-knop in de ingebouwde speler (live tv, Android):** neemt de zender op (knop wordt ⏹ met de duur). Ook de toets *Record* op de afstandsbediening. In het gidspaneel van de speler plan je een toekomstig programma met een tik.
- **Android:** opnames lopen in een voorgrondservice (melding met *Stoppen*) en gaan door als je zapt, de speler sluit of de app dicht is. Geplande opnames starten via een wekker en worden na een herstart van het toestel opnieuw ingepland. Bestanden: `Android/data/<app>/files/Movies/KinoX opnames/` (.ts).
- **Windows:** geplande opnames starten zolang KinoX draait; sluit je het venster terwijl er iets bezig of gepland is, dan blijft KinoX in het systeemvak (naast de klok) en houdt de pc wakker tijdens een opname. Daarna sluit KinoX zelf af. Ook HLS-zenders (.m3u8, onversleuteld) kunnen nu opgenomen worden.
- **Nieuw: ⏺ Opnames** (knop naast ⬇): gepland, bezig en klaar, met afspelen, stoppen en verwijderen.
- Let op: heeft je abonnement maar 1 verbinding, dan kan opnemen terwijl je een andere zender kijkt mislukken.

## v2.10.7 — crash bij volgende aflevering + altijd vers opstarten
- **Crash bij “volgende aflevering” opgelost:** de ingebouwde mpv (libmpv is een singleton) werd pas in `onDestroy` vrijgegeven, terwijl de app al de volgende aflevering startte. Daardoor draaiden soms twee libmpv-instanties door elkaar en crashte de app native. De speler geeft libmpv nu direct vrij vóórdat het resultaat terugkomt, een nieuwe speler ruimt een eventuele oude eerst op, en na het vrijgeven worden aanroepen naar libmpv genegeerd.
- **Geen herstelde sessies meer:** een afspeelsessie wordt nooit hersteld (Android startte `MpvActivity` na een proces-kill of taak-herstel opnieuw met de oude aflevering). De speler stopt en sluit zodra je de app verlaat (home, ander programma, scherm uit; positie wordt bewaard), staat niet meer in recente apps (`noHistory`), `MainActivity` start altijd schoon en opnieuw openen vanaf het startscherm wist de taak (`clearTaskOnLaunch`).
- **Tv of telefoon wordt nu zeker bepaald:** de app vraagt het de Android-plugin in plaats van te raden op pijltjestoetsen. Een telefoon blijft niet meer in tv-modus hangen (bv. na een Bluetooth-toetsenbord) en een tv is meteen een tv, ook als de WebView dat niet in de user-agent meldt.
- **Speler pauzeert als de koptelefoon losgaat** (of bluetooth wegvalt).
- **Series in de ingebouwde speler, Netflix-stijl:** knoppen **⏮ Vorige afl.** en **Volgende afl. ⏭**, een lijst **☰ Afleveringen** (zijpaneel, springt naar elke aflevering) en een gele knop **Volgende aflevering ⏭** die alleen in beeld komt tijdens de outro (hoofdstuk Outro/Credits als het bestand dat heeft, anders de laatste 40 s). Op de tv doet OK op een zwevende knop (intro of outro) die actie meteen; de mediatoetsen ⏮/⏭ wisselen van aflevering. Vanaf de outro naar de volgende telt als uitgekeken.
- **Afspeelsnelheid** (⚡ 0,75× – 2×) in de speler.
- **Live terugspoelen: veel meer buffer, zonder vooraf geheugen te reserveren:** maximaal 1024 MB op een telefoon en 512 MB op een tv (de helft om terug te spoelen: grofweg 11 min resp. 5,5 min bij HD). libmpv vult de buffer pas tijdens het kijken; hij wordt direct vrijgegeven bij zappen, sluiten van de speler en zodra je na terugspoelen weer op live zit (⏭ Live of bijgespoeld). Standaardwaarde van de instelling is nu 1024 MB; 0 = minimaal.
- **Wachttimer van 5 s naar de volgende aflevering:** aan het einde van een aflevering toont de speler “Volgende aflevering over 5 s” met **Nu afspelen** en **Annuleren** (Terug = annuleren). Na annuleren blijft de speler staan en start de app niet zelf de volgende. De outro-knop en de ⏭-knoppen starten meteen, zonder wachttijd.
- **Terugkijken via het menu (programmagids) werkt nu in de ingebouwde mpv:** die startte het programma als gewone film met `.m3u8` en viel bij providers die dat niet starten terug op de webspeler. Nu eerst `.ts` en na ±12 s automatisch `.m3u8`, precies als de terugkijkknop in de speler. Lukt geen van beide, dan pas de webspeler.
- **Ondertitel-sync** (⏱ Sync): ondertitels vertragen of vervroegen in stappen van 0,1 en 0,5 s, met resetknop.
- **Fout opgelost:** de “Intro overslaan”-knop kwam alleen bij de eerste aflevering van de wachtrij; nu bij elke aflevering.

## v2.10.6 — opgeruimd
- **“Verras me” is verwijderd.**
- **Losse mpv for Android / MPVNova worden niet meer gebruikt of aangeboden:** geen keuze meer in de instellingen, geen installatieknop, geen download- of installatie-dialoog en geen toestemming “onbekende apps installeren”. De ingebouwde mpv (libmpv) is de enige mpv; een oude keuze voor een losse app wordt automatisch “Standaard”. (De libmpv-bibliotheken van die twee apps zitten nog wel in de build: daar draait de ingebouwde speler op.)
- **Intro overslaan-knop verdwijnt zodra de intro voorbij is** (bij een onthouden intro-einde precies daar; anders ná intro-seconden + 2 minuten) in plaats van ±5 minuten te blijven staan. Geldt voor de ingebouwde mpv én de webspeler.

## v2.10.5 — terugkijken in de ingebouwde mpv start met .ts
Terugkijken probeert nu eerst `.ts` en valt pas daarna terug op `.m3u8` (de webspeler houdt de instelling “Terugkijk-formaat”).

## v2.10.4 — terugkijken in de ingebouwde mpv robuuster
Start een terugkijk-programma niet binnen ±12 s, dan probeert de speler automatisch het andere formaat (.ts of .m3u8) en onthoudt wat werkt. Lukt dat ook niet, dan meldt hij dat en gaat terug naar live (in plaats van stil te blijven staan).

## v2.10.3 — intro overslaan, live-bediening, terugkijken en timeshift (ingebouwde mpv)
- **Series:** knop *Intro overslaan ⏭* rechtsonder (zelfde gedrag als in de webspeler: nog eens drukken = 10 s verder en het intro-einde voor die serie onthouden; instelling “intro-seconden” blijft gelden). Op tv: OK opent de bediening en zet de focus op de knop.
- **Live tv, sneller starten:** Xtream-zenders starten als `.ts` in plaats van `.m3u8` (valt automatisch terug op het origineel als dat niet lukt), met kortere analyse bij het openen en zonder wachten op de cache.
- **Zappen:** ⏮ / ⏭ in de bediening, ▲▼ (tv), kanaaltoetsen en cijfertoetsen (nummer intikken); zenders wisselen binnen dezelfde speler (geen herstart).
- **☰ Zenderlijst** en **📅 Gids** (nu/straks bovenin, volledige gids per dag). Programma's in het archief: tik/OK = ⏪ terugkijken, “● Naar live” brengt je terug.
- **Timeshift:** live pauzeren en terugspoelen (±10 s knoppen, ◀ ▶ op tv); “⏪ −m:ss” toont de achterstand, “⏭ Live” springt terug. Buffer in het geheugen, volgens de instelling “Live terugspoelen (MB)”, max. 256 MB (telefoon) / 128 MB (tv).

## v2.10.2 — ingebouwde libmpv altijd eerste keus
In de stand “Standaard” start KinoX voor films, series en live tv nu altijd de **ingebouwde libmpv** (telefoon: die van mpv for Android, tv: die van MPVNova). De losse apps worden niet meer eerst gekozen en er verschijnt geen installatie-dialoog meer; ze zijn alleen nog een vangnet als de ingebouwde mpv echt niet kan starten. Een mislukte start schakelt ook niet meer blijvend over op de losse app.

## v2.10.1 — meer radiozenders
- **Populaire zenders staan er nu altijd in**, o.a. Qmusic, Qmusic Non-Stop, Radio 538, Sky Radio, Radio Veronica, Radio 10, SLAM!, 100% NL, Sublime, Joe, Radio Decibel, Arrow Classic Rock, KINK en Classic NL. Ontbreekt er een in de database, dan zoekt KinoX hem op naam op; lukt dat niet, dan staat er een vaste reserve-stream klaar (Qmusic, 538, Sky Radio, Veronica, Radio 10, SLAM!).
- Nieuwe chip **⭐ Populair** bovenaan de Radio-lijst.
- Zenders met een onbeveiligde (http) stream worden in de web-versie niet meer verborgen: KinoX probeert ze via https. Biedt de zender dat niet aan, dan staat er een duidelijke melding.

## v2.10.0 — intro overslaan en live opnemen
- **Intro overslaan** (series): in de eerste minuten van een aflevering verschijnt een knop \"Intro overslaan\" in beeld (toets **i**, of **OK** op de tv). Hij springt standaard 85 s vooruit (⚙ → instelbaar). Druk je meteen nog eens, dan gaat hij 10 s verder en onthoudt KinoX het intro-einde voor die serie; bij de volgende aflevering springt hij daar direct naartoe. In **mpv op Windows** werkt dezelfde toets **i** (met een hoofdstuk \"Intro/Opening\" springt mpv naar het einde daarvan).
- **Live tv terugspoelen (Windows, mpv):** mpv bewaart standaard 512 MB aan live beeld in het geheugen, zodat je met de pijltjestoetsen terug kunt spoelen (⚙ → instelbaar, 0 = uit).
- **Live tv opnemen (Windows):** toets **r** in mpv, of de knop ⏺ in de ingebouwde speler. Opnames komen als .ts-bestand in Video's › KinoX opnames (⚙ → \"Map met opnames openen\"). Alleen directe streams; HLS (.m3u8) kan niet.

## v2.9.2 — sneller starten, YouTube opgeschoond
- **Starten wacht niet meer op de ondertitelzoektocht.** Windows (mpv): de stream opent direct; de ondertitel wordt op de achtergrond gezocht en door mpv zelf toegevoegd, alleen als de stream na 3 s geen Nederlands spoor heeft. Android: hooguit 3,5 s wachten (was 12 s).
- **Vooraf zoeken:** op de detailpagina (film, of de volgende aflevering) zoekt KinoX alvast de beste ondertitel, zodat die bij het starten al klaar ligt. Daarbij wordt niets bij OpenSubtitles gedownload (geen daglimiet verbruikt).
- **Alle bronnen tegelijk:** OpenSubtitles (hash én titel), SubDL en SubSource, en Nederlands én Engels, lopen nu parallel in plaats van na elkaar. Een exacte hash-treffer wint meteen.
- Kortere time-outs (zoeken 6 s, downloaden 8 s, hash 4 s) en maximaal 3 kandidaten vergelijken, hooguit 6 s.
- Webspeler: controle op een eigen Nederlands spoor na 10 s (was 30 s).
- YouTube: het veld "Plak een YouTube-link" is verwijderd; je zoekt voortaan alleen.

## v2.9.0 — Radio
- YouTube werkt nu direct: er zit een standaard-API-sleutel in de app (een eigen sleutel in ⚙ → YouTube gaat voor).
- **Ondertitels uit drie bronnen:** naast OpenSubtitles zoekt KinoX nu ook bij **SubDL** en **SubSource** (standaardsleutels ingebouwd; eigen sleutels in ⚙ → Ondertitels). Ontbreekt of faalt een bron, dan gaat KinoX gewoon door met de rest.
- **Ondertitel die aansluit bij wat er gezegd wordt:** exact op bestandshash (OpenSubtitles) → anders de release die bij jouw bestand past (bron, resolutie, groep) → onderlinge vergelijking van de beste kandidaten (begin en einde van de dialoog) → controle op filmduur, met correctie van 25 ↔ 23,976 fps. Wat dan nog afwijkt, zet je met − / + goed; dat wordt per titel onthouden.
- Ondertitels uit zips worden ook doorgegeven aan Windows (mpv/VLC) en Android (MPVNova, mpv, MX, VLC; via een klein lokaal adres op het toestel zelf).
- Nieuw tabblad **Favorieten** (na Live TV): al je favoriete films, series en zenders op één plek. Voeg toe met ☆ op de detailpagina; "Mijn lijst" en "Favoriete zenders" blijven ook in Films, Series en Live TV staan.
- Nieuw tabblad **Radio** met **alle Nederlandse radiozenders** (landelijk, regionaal en lokaal), uit de gratis [Radio Browser](https://www.radio-browser.info)-database. Geen sleutel nodig.
- Zoeken, genre-chips (Nieuws, Pop, Klassiek, …), **favorieten** (★) en **recent geluisterd**.
- De radio speelt door als je het scherm sluit; een balkje onderin laat de zender zien met pauze, vorige/volgende en stop. Start je een film of zender, dan gaat de radio vanzelf stil.
- In de web-versie (https) worden zenders met een onbeveiligde http-stream verborgen (de browser blokkeert die); de Android- en Windows-app tonen ze wel.
- Is de database onbereikbaar, dan staat er een reservelijst met de grote landelijke zenders.

## v2.7.0 — YouTube
- Nieuw tabblad **YouTube**: zoeken, populaire video's (per land) en categorieën (Muziek, Games, Nieuws, …), en recent bekeken.
- Gebruikt alleen de officiële wegen: de **YouTube Data API v3** (jouw eigen gratis sleutel, ⚙ → YouTube) en de **officiële ingebouwde YouTube-speler**. Geen losse streams of downloads.
- Een zoekopdracht kost 100 van de 10.000 gratis punten per dag; resultaten worden 30 minuten bewaard om quotum te sparen.
- Staat een video geen insluiten toe, dan gebruik je "Openen op YouTube" in de speler.
- De terugknop / Esc sluit de speler. In de Windows-app krijgt de ingesloten speler een herkomst-header mee (anders meldt YouTube "fout 153").

## v2.6.0 — meer streamingdienst-gevoel
- **Top 10-rij** met grote cijfers (zoals Netflix) bovenaan Films en Series, op basis van beoordeling en populariteit uit al je bronnen.
- **NIEUW-label** op titels die de afgelopen 14 dagen aan je aanbod zijn toegevoegd (als de bron dat doorgeeft, zoals Xtream).

## v2.5.3 — ingebouwde mpv als vangnet
De ingebouwde mpv (libmpv) blijft in de app als **reserve**: hij springt in als MPVNova / mpv for Android ontbreekt (na "Annuleren") of als de losse app de stream niet wil openen of niet start. Is de losse app er, dan blijft die altijd de eerste keus.

## v2.5.2 — altijd de echte mpv-app
- **"Standaard" = de echte app, op elk Android-toestel:** tv → **MPVNova**, telefoon → **mpv for Android** (`is.xyz.mpv`). Niet meer de eigen ingebouwde speler van KinoX, die er anders uitzag.
- **Ontbreekt de app?** KinoX biedt aan hem te installeren (MPVNova rechtstreeks van GitHub, mpv for Android via de Play Store). Alleen na "Annuleren" gebruikt hij voorlopig de ingebouwde mpv.
- **Zien welke speler er gebruikt wordt:** bij het starten staat even "Openen in MPVNova…" (of "mpv for Android…") in beeld, en ⚙ → Externe speler toont of beide apps geïnstalleerd zijn en waarin KinoX nu afspeelt.

## v2.5.1 — controleronde
- **Opslag-hang verholpen:** een afgebroken cache-/downloadopdracht (bijv. opslag vol) liet de app eeuwig wachten; die meldt nu een fout en gaat door. Een mislukte start van de lokale opslag wordt bij de volgende keer opnieuw geprobeerd.
- **Service worker:** één ontbrekend bestand laat de offline-installatie niet meer mislukken; alleen complete (200) antwoorden worden bewaard.
- **Android-speler:** een lopende ondertitel-download wordt afgewacht voordat de speler wordt afgebroken (voorkomt een native crash bij snel afsluiten).
- Opgeruimd: ongebruikte code in de Windows-app en de streamingcode.

## v2.5.0 — echte MPVNova op Android TV
- **Op Android TV is MPVNova nu de standaardspeler** (de echte app, MIT-licentie, `app.mpvnova.player`), met zijn eigen tv-bediening. Films, series en live tv openen daarin en KinoX onthoudt waar je gebleven bent.
- **Staat MPVNova er nog niet op?** KinoX vraagt of hij hem mag downloaden en installeren (GitHub, ±30 MB). Android vraagt daarbij eenmalig om "Onbekende apps installeren" voor KinoX toe te staan. Zeg je nee, dan gebruikt de tv voorlopig de ingebouwde mpv. ⚙ → Externe speler → "MPVNova installeren / bijwerken" doet het later alsnog.
- **Ingebouwde mpv hing bij ondertitels:** het toevoegen van een ondertitel (die mpv eerst downloadt) blokkeerde de hele speler tot 30 s. Dat loopt nu op de achtergrond.

## v2.4.0 — nieuw
- **Mijn lijst** (☆ op de detailpagina) voor films en series, en **Favoriete zenders** voor live tv: staan als eerste rij onder "Verder kijken".
- **🎲 Verras me** naast "Bekijken" in de uitgelichte titel: opent een willekeurige titel uit dit tabblad.
- **Kleurthema** (⚙ → Weergave): Neon, Zonsondergang, Oceaan, Bos of Roze nacht.
- **Laad-skeletons:** tijdens het laden van de index zie je meteen schimmen van de rijen in plaats van een lege pagina.
- **Cache werkt automatisch**, zoals bij streamingapps: de instellingen zijn weg. Verse gegevens komen uit de cache, oudere worden meteen getoond en op de achtergrond ververst, en wat veel te oud is wordt vanzelf opgeruimd (downloads blijven staan). Zonder internet wordt de laatst bewaarde index gebruikt.

## v2.3.0 — vloeiender scrollen op Android en Android TV
- Het vaste achtergrondverloop (werd bij elke scrollstap opnieuw getekend) is nu één vaste laag.
- Op touch-apparaten en tv: geen blur-filters (menubalk, labels, pop-ups, hero-achtergrond), geen schaduwen/glans op kaarten, geen scroll-snap in rijen en geen hover-animaties.
- De hero-achtergrond gebruikt op die apparaten een klein plaatje dat vanzelf zacht oogt, in plaats van een zware blur.
- Rijen buiten beeld worden niet meer gerenderd (`content-visibility`; niet op tv, daar zoekt de afstandsbediening via de plek van elke kaart).
- De uitgelichte titel wisselt niet meer (en laadt geen plaatjes) als je naar beneden gescrold bent.

## Wat zit erin
- **Films** en **Series** (en **Live TV** zodra er zenders zijn), Netflix-achtige rijen met thumbnails
- **Gratis bronnen:**
  - Internet Archive — duizenden rechtenvrije speelfilms, tv-series en tekenfilms (on demand), met rijen voor **kinder- & familiefilms, animatiefilms, kinder-tv, tekenfilms en sprookjes**, plus de open films van Blender
  - iptv-org — openbaar beschikbare film-, serie-, klassieke, animatie-, **kinder-, familie- en comedykanalen** + Nederlandse zenders (aan/uit te zetten bij ⚙; documentaires, Nederlandstalig en België staan standaard uit)
  - Free-TV — gecureerde lijst legale gratis zenders (standaard uit)
- **Abonnementen:** Xtream Codes (server + gebruikersnaam + wachtwoord) of een M3U-link.
  Films, series (met seizoenen/afleveringen) en zenders worden automatisch ingedeeld.
  Een verlopen of niet-werkend abonnement toont niets.
- **Altijd een plaatje:** posters worden klein (sneller, vooral op Android TV) ingeladen. Ontbreekt er een of laadt hij niet, dan zoekt KinoX er zelf een (iTunes); lukt dat niet, dan staat er een kleurvlak met initialen.
- **Hoogste kwaliteit:** de webspeler kiest bij HLS altijd de variant met de hoogste bitrate, mpv (Windows) start met `--hls-bitrate=max` en een grote buffer, en bij Internet Archive wordt per titel het grootste (= beste) mp4-bestand gekozen. (mpv/MPVNova op Android doen standaard al `hls-bitrate=max`.)
- Zoeken, detailpagina's, automatisch volgende aflevering, "Kopieer link" voor VLC.

## Installeren
| Platform | Hoe |
|---|---|
| Android telefoon/tablet | Download `KinoX-phone.apk` uit Releases en installeer (onbekende bronnen toestaan) |
| Android TV / Google TV / Fire TV | Download `KinoX-tv.apk` uit Releases (via *Downloader* of *Send Files to TV*) |
| Windows | `KinoX-Setup-x.exe` of de portable `.exe` uit Releases |
| Beide (lichtgewicht) | Open de web-versie in Chrome/Edge → *Installeren* / *Toevoegen aan startscherm* |

De Android- en Windows-app hebben geen browserbeperkingen (CORS, http-streams) en tonen dus meer zenders dan de web-versie.

## Web-versie met proxy (optioneel)
Veel IPTV-servers blokkeren browsers. Draai `python3 proxy.py` (bijv. op een Raspberry Pi) en
open `http://<pi-ip>:8090/`, of vul `http://<pi-ip>:8090/proxy?url=` in bij ⚙ → CORS-proxy.

## Zelf bouwen
Elke push naar `main` bouwt via GitHub Actions automatisch de web-versie (Pages), de APK en de EXE.
Lokaal: `npm install && npm start` (Windows-app) of `npx cap add android && npx cap sync && npx cap open android`.

> KinoX levert zelf geen content; het speelt openbare gratis streams en jouw eigen abonnementen af.


## Standaardspeler: mpv — ingebouwd (v2.1)
mpv zit nu **in KinoX zelf**; je hoeft geen losse speler meer te installeren.
- **Android (telefoon/tablet):** ingebouwde mpv (libmpv, dezelfde motor als *mpv for Android*). Tikken = bediening, dubbeltik links/rechts = −10/+10 s, midden = pauze. Knoppen voor ondertitels, audiospoor en sluiten.
- **Android TV / Google TV / Fire TV:** dezelfde ingebouwde mpv met **MPVNova-achtige bediening**: OK = pauze + balk, ◀ ▶ = spoelen (ingedrukt houden = 30/60 s), ▲ ▼ = balk, Terug = balk dicht / stoppen, mediatoetsen werken.
- **Windows:** de meegeleverde `mpv.exe` speelt **in het KinoX-venster** (beweegt, schaalt en gaat volledig scherm mee). Esc/Backspace = terug, F of dubbelklik = volledig scherm. Uit te zetten bij ⚙ → Speler (dan weer een los mpv-venster).
- Techniek: Android `scripts/android/MpvActivity.java` + de libs uit `native/` (tv = MPVNova, telefoon = mpv for Android; Gradle-flavors via `patch-android.py`, zie `native/README.md`); Windows `electron/main.js` (`--wid` + IPC-pijp).
- Lukt de ingebouwde mpv op een toestel niet (bijv. heel oude Android), dan valt KinoX terug op *mpv for Android* / *MPVNova* als die geïnstalleerd zijn, anders op de webspeler. Na 2× een motorfout gebruikt dat toestel voortaan de losse app. Die losse apps blijven ook kiesbaar bij ⚙ → Speler.
- Elke APK wordt flink groter (libmpv + FFmpeg voor ARM 32/64-bit en x86_64).
- Licentie: libmpv/FFmpeg zijn (L)GPL; wie de APK verspreidt hoort de broncode van die onderdelen te kunnen aanwijzen. Die staat in `native/src/` (MPVNova-tag en mpv-android-tag) met de herkomst in `native/README.md`.
- Is de speler niet geïnstalleerd, dan biedt KinoX de installatiepagina aan of speelt hij met de webspeler.
- **Uitzondering: live tv** opent altijd in de webspeler (Windows én Android), zodat 📅 Gids en ⏪ Terugkijken in de speler beschikbaar zijn. Films en series gaan nog steeds naar mpv. Wil je een zender toch in mpv, gebruik dan de knop ↗ op de zenderpagina.
- Uitzetten of een andere speler kiezen kan bij ⚙ → Speler. De browser-versie blijft de webspeler gebruiken.
- Hervatten, ondertitels (OpenSubtitles, Nederlands eerst) en automatisch de volgende aflevering werken ook met de ingebouwde mpv.

## v2.1.1 — mpv op Windows hersteld
- **Live tv in mpv op Windows:** ⚙ → *Live-speler* → "Altijd externe speler" opent zenders (met de hele groep als zaplijst) in mpv; "Bij mislukken automatisch in externe speler" werkt nu ook op Windows (webspeler geeft geen beeld → mpv). Standaard blijft live in de webspeler vanwege de programmagids.
- **Verouderd spelerpad:** wees het bewaarde pad naar een mpv die er niet meer staat (typisch bij de portable .exe, die bij elke start naar een andere tijdelijke map uitpakt), dan gaf KinoX "Speler niet gevonden". Nu valt hij terug op de meegeleverde/gevonden mpv en onthoudt die.
- **Ingebouwd afspelen mislukt?** Start de ingebouwde mpv (`--wid`) niet, dan opent KinoX automatisch een los mpv-venster. Meldt mpv een fout, dan toont KinoX die als melding; het volledige mpv-log staat in `%TEMP%\kinox\mpv.log`.

## v2.2 — ondertitels die kloppen, afleveringsplaatjes, meer zoals dit
- **Ondertitel exact op bestand (hash):** KinoX leest 2 × 64 KB van de stream (begin en einde) en vraagt OpenSubtitles om de ondertitel die precies bij dat bestand hoort. Lukt dat niet (server zonder Range-verzoeken), dan wordt er zoals eerder op titel gezocht. Uitzetten kan bij ⚙ → Ondertitels. Een ✓ in de speler betekent: exact passend.
- **Webspeler:** bovenin bij een OpenSubtitles-ondertitel **− / +** (0,5 s eerder of later, wordt per titel onthouden) en **↻** voor de volgende gevonden ondertitel. Op Windows kan je in mpv zelf ook **z / x** (−/+ 0,1 s) gebruiken.
- **Afleveringen:** plaatje, speelduur en korte beschrijving per aflevering. Heeft je provider die niet (of overal dezelfde poster), dan vult KinoX ze aan via TVMaze (gratis, geen sleutel; wordt 30 dagen bewaard). Zonder plaatje staat er een nette lege tegel.
- **Meer zoals dit:** onderaan elke film of serie een rij uit je eigen aanbod (dus altijd afspeelbaar), gekozen op genre, jaar, beoordeling en titelreeks; dubbele titels uit andere bronnen worden overgeslagen.
- **Windows, ingebouwde mpv:** staat standaard aan: mpv opent randloos precies over het KinoX-venster, met hardwareversnelling en de gewone mpv-bediening. Esc of Backspace = terug.
- **Live tv:** speelt standaard af in mpv; in ⚙ Instellingen kun je terug naar de webspeler (Automatisch).

## Externe spelers & volgende aflevering
Kies bij ⚙ een externe speler (Windows: VLC, mpv, MPC-HC, PotPlayer…; Android: VLC, mpv, MX Player, Just Player, Kodi…).
Start je een aflevering vanuit een serie, dan gaat de speler automatisch door met de volgende:
- **Windows (VLC/mpv/…):** KinoX geeft een afspeellijst met de gekozen en alle volgende afleveringen mee.
- **Android:** MX Player krijgt de hele lijst; bij VLC, mpv en Just Player start KinoX de volgende aflevering zodra de speler meldt dat de vorige uit is. Geeft een speler dat niet door, dan vraagt KinoX of de volgende mag starten.

## Live TV zappen & afstandsbediening (Android TV)
Start een zender uit een groep, dan zit de hele groep in een zapper:
- **▲ / ▼** (of kanaal +/−, PageUp/PageDown): volgende / vorige zender · **cijfertoetsen**: direct naar zendernummer
- **OK**: zenderlijst openen (kies met ▲ ▼, OK om te schakelen, Terug om te sluiten)
- Externe speler (Windows): de hele groep gaat als afspeellijst mee; zap met "volgende/vorige" in VLC/mpv
- Menu's en instellingen zijn volledig met de pijltjes en OK te bedienen; TV-modus staat aan op Android TV (⚙ → TV-modus)

## Series per genre
Series staan zowel per categorie van je aanbieder als in genre-rijen (Drama, Romantiek, Thrillers, Misdaad, Actie, …), gebaseerd op de genre-gegevens die de aanbieder per serie meegeeft. Een genre-rij verschijnt vanaf 8 series.

## Categorieën-menu
Bovenin staat naast de taalknop een **☰ Categorieën**-menu: alle categorieën en genres van het huidige tabblad (Films / Series / Live TV), met zoekveld. Kies er één om hem als raster te openen. Genre-rijen staan op Series nu tussen de aanbiedercategorieën verspreid, net als bij Films.

## Laatst gekeken
Het tabblad **Laatst gekeken** toont per soort (films, series, zenders) wat je het laatst hebt afgespeeld (max. 60, alleen op dit apparaat bewaard). Klik een kaart om opnieuw te openen/af te spelen.

## Instellingen/menu's met de afstandsbediening
Zodra een scherm (instellingen, detail, raster, menu) open is, wordt de achtergrond vergrendeld en gaat de focus naar binnen; pijltjes werken dan altijd, ook als TV-modus niet automatisch herkend is. Zet anders in ⚙ "TV-modus" op **Aan**.

## Hervatten & ondertitels
- **Ingebouwde speler:** onthoudt per film/aflevering waar je gebleven bent (ook na een dag of herstart) en springt daar zelf naar toe. Knoppen tonen "⏵ Hervatten (12:34)" en "Van begin af"; afleveringen tonen hun hervat-tijd. Uitgekeken (laatste ~3%) telt als klaar.
- **Externe speler Android:** KinoX geeft de opgeslagen positie mee (MX Player, VLC, Just Player, mpv) en bewaart wat de speler bij stoppen terugmeldt.
- **Externe speler Windows:** mpv start met `--save-position-on-quit`, VLC met `--qt-continue=2` (zelf hervatten).
- **Ondertitels:** ingebouwde speler zet Nederlands aan, anders Engels (niet als de titel al Nederlands gesproken is). mpv krijgt `--slang=nl,nld,dut,en,eng`, VLC `--sub-language=nl,en`. Op Android bepaalt de externe speler zelf: stel daar in MX/VLC de voorkeurstaal ondertitels in op Nederlands, dan Engels. **mpv for Android en MPVNova** kunnen na het starten niet bevraagd worden: KinoX zet daar direct een Nederlandse OpenSubtitles-ondertitel aan (een Engelse wordt alleen toegevoegd). Voor ingebouwde Nederlandse sporen: zet in de mpv-app bij instellingen → mpv.conf de regel `slang=nl,nld,dut,en,eng`. **Windows-mpv en de webspeler** kijken ~9 s na het starten of er een Nederlands ondertitelspoor is; zo niet, dan wordt de OpenSubtitles-ondertitel toegevoegd en aangezet.

## Ondertitels via OpenSubtitles
Er zit een standaard-API-sleutel in de app; een eigen sleutel kan bij ⚙ → "Ondertitels (OpenSubtitles)". Heeft een stream geen eigen ondertitels, dan zoekt KinoX Nederlands, anders Engels, en zet die aan. Gevonden ondertitels worden lokaal bewaard (telt dus maar één download). Ingebouwde speler: altijd; Windows: mpv/VLC bij losse films en afleveringen; Android: MX Player/Just Player/VLC voor de eerste titel.

## Downloads (offline kijken)
Bij elke film en aflevering staat een **⬇**-knop (bij een serie ook "Hele seizoen downloaden"). Gedownloade titels spelen ook zonder internet, in de ingebouwde én in de externe speler. Overzicht, voortgang, pauzeren/hervatten en verwijderen via de **⬇**-knop bovenin.
- **Windows:** bestanden komen in de app-map (`%APPDATA%\KinoX\downloads`); in het overzicht opent een knop die map. Afgebroken downloads hervatten.
- **Android/Android TV:** opslag in de app-map van het toestel (geen toestemming nodig). Externe spelers krijgen het bestand via een FileProvider (`scripts/patch-android.py` regelt dat). Downloads lopen zolang de app open is; daarna kun je ze hervatten.
- **Browser:** opgeslagen in IndexedDB (handig voor kleine bestanden; vereist CORS of proxy).
- Livezenders en HLS-streams (.m3u8) kunnen niet gedownload worden.

## Casten (telefoon en Windows → tv)
Bij elke film, aflevering en zender staat **📺** (ook in de speler zelf). Er is **geen koppelcode** nodig: de apparaten worden vanzelf gevonden.
- **Android-telefoon/tablet én Android TV:** de knop is altijd te zien. Kies je Chromecast / Google TV / Android TV met Cast in de lijst; de stream speelt dan op de tv en je toestel wordt de afstandsbediening (balk onderin: pauze, ±30 s, ander apparaat, stop). Lukt het niet, dan zegt KinoX waarom (bijv. ontbrekende Google Play-services).
- **Windows:** KinoX zoekt zelf Chromecasts / Google TV's in je netwerk (mDNS) en praat er direct mee via het Cast-protocol — zonder extra programma's. Wordt er niets gevonden: controleer of pc en tv op hetzelfde netwerk zitten en of de Windows-firewall de app toestaat in het privénetwerk.
Positie wordt onthouden en bij een serie gaat de volgende aflevering automatisch door. Cast gebruikt de standaard mediaspeler van Google: .mp4/.m3u8 werken het best; sommige .mkv/.ts-streams kan de tv niet afspelen. Gedownloade bestanden worden vanaf de originele stream gecast.
Techniek: Android `scripts/android/CastPlugin.java` + `CastOptionsProvider.java` (`patch-android.py` voegt `play-services-cast-framework` en de manifest-regel toe); Windows `electron/cast.js`.

## Programmagids & terugkijken (Xtream Codes)
Live-zenders hebben een **📅**-knop (op de kaart, in de speler en met toets G/Info/Guide op de afstandsbediening). De gids toont per dag wat er loopt, met "Nu / Straks". Programma's die de provider heeft opgeslagen krijgen **⏪ Terugkijken**; het huidige programma heeft ook **⏮ Vanaf begin**. Werkt als je provider `tv_archive` aanbiedt (Xtream). De terugkijk-link is `…/timeshift/<gebruiker>/<wachtwoord>/<minuten>/<JJJJ-MM-DD:UU-MM>/<id>.m3u8`; start dat niet, kies dan bij ⚙ "Terugkijken: formaat" voor `ts`. M3U-lijsten zonder Xtream hebben geen gids.

## Live tv op Android TV (v1.5)
Live tv speelt eerst in de webspeler, maar op sommige tv's (bijv. Changhong) blijft de ingebouwde WebView-speler hangen zonder foutmelding. Vanaf 1.5.0:
- KinoX kiest zelf een **motor** (hls.js of de ingebouwde speler), controleert na enkele seconden of er echt beeld loopt en schakelt anders automatisch over. De werkende motor wordt per apparaat onthouden.
- Lukt het niet, dan start de zender automatisch in **MPVNova/mpv** (uit te zetten bij ⚙ → "Bij mislukken automatisch in externe speler"). De foutmelding toont wat er mis ging (bijv. `hls.js: networkError … · ingebouwde speler: mediafout 4`) en is met de afstandsbediening bedienbaar.
- ⚙ → **Live-speler (Android)**: Automatisch / hls.js / Ingebouwd / Altijd externe speler, om zelf te forceren.
- Op tv: laadindicator, geen 4K-varianten (max 1080p) en kleinere buffers tegen geheugenproblemen, herstel na netwerkhik (opnieuw verbinden), Xtream `.ts`-adressen worden als `.m3u8` geprobeerd, en snel doorzappen start pas na een korte rust.

## Nederlandse ondertitels (v1.5.1)
Nederlands wordt automatisch gekozen als de stream zelf een Nederlands spoor heeft (webspeler, mpv Windows, mpv/MPVNova Android).
Heeft de stream er geen, dan haalt KinoX de Nederlandse ondertitel van OpenSubtitles op:
- **Webspeler** en **mpv (Windows):** 30 seconden na het starten wordt gecontroleerd of er een Nederlands spoor is; zo niet, dan wordt de OpenSubtitles-ondertitel toegevoegd en aangezet.
- **mpv / MPVNova (Android):** deze spelers laten zich na het starten niet aansturen, dus de OpenSubtitles-ondertitel wordt bij het starten meegegeven en aangezet. Wil je dat een ingebouwd Nederlands spoor voorrang krijgt, zet dan in mpv/MPVNova de voorkeurstaal voor ondertitels op `nld,dut,nl`.

## Verder kijken & volgende aflevering (v1.6)
Werkt zoals bij de streamdiensten:
- **Verder kijken**-rij bovenaan Films en Series, met voortgangsbalk. Series tonen de aflevering waar je was of "Volgende: S1 · A4".
- **Detailpagina:** grote knop bovenaan — *Verder kijken · Afl. 3 (12:30)*, *Volgende aflevering*, *Afspelen* of *Opnieuw kijken*. Afleveringen krijgen ✓ Gezien of een voortgangsbalkje; het juiste seizoen staat al open.
- **Webspeler:** de laatste 25 seconden verschijnt "Volgende aflevering" (OK of klik = meteen; anders start hij vanzelf aan het einde). Na de laatste aflevering/film sluit de speler. Hervatten begint 3 seconden eerder.
- **Gezien** telt vanaf de laatste minuut / 4% (aftiteling). Opnieuw kijken wist het vinkje.
- **Externe spelers:** Android (mpv/MPVNova/VLC/Just/MX) meldt positie en uitgekeken terug; mpv op Windows schrijft per aflevering de voortgang weg (ook binnen een afspeellijst) en KinoX verwerkt die zodra mpv sluit. VLC op Windows meldt niets terug.

## iPhone & iPad (v1.7, experimenteel)
Dezelfde web-app in een Capacitor-iOS-schil (`scripts/patch-ios.py`, job `ios` in de workflow). Op iOS speelt alles in de ingebouwde speler (native HLS, **AirPlay** via de knop in de speler); live-tv, ondertitels, verder kijken en volgende aflevering werken zoals in de web-app.
- Niet beschikbaar op iOS: downloads naar opslag, casten naar Chromecast (gebruik AirPlay) en mpv. Voor MKV e.d. gebruik je ↗ → **VLC of Infuse** (⚙ → Externe speler).
- **Installeren:** de build levert `KinoX-unsigned.ipa` (niet ondertekend). Zet hem op je toestel met Sideloadly of AltStore (gratis Apple ID, 7 dagen geldig, daarna opnieuw) of TrollStore. Voor TestFlight/App Store is een betaald Apple Developer-account nodig.
- Zonder installatie kan het ook: open de web-versie in Safari → Deel → *Zet op beginscherm* (zie "Web-versie met proxy" voor http-streams).
- Let op: nog nooit op een echt toestel getest.

## Live tv in de webspeler op Android TV (v1.7.1)
- Nieuwe motor: **hls.js met laden via de native HTTP-laag van de app** (geen CORS, geen kapotte WebView-XHR). Op tv is dat nu de eerste keuze; daarna de ingebouwde speler, daarna hls.js met gewone XHR, en pas dan mpv/MPVNova. Terugkijken gebruikt dezelfde volgorde.
- Lukt het toch niet: ⚙ → Over/Info toont onder "Laatste live-fout" wat er per motor misging (bijv. `hls.js: networkError … HTTP 403`).
- **Programmagids/terugkijken op tv:** houd **OK ingedrukt** op een zender (of druk Menu/Info/geel), of druk tijdens het kijken op OK → bovenaan de lijst staat 📅 *Programmagids / terugkijken*.

## v1.7.3 — live-tv weer snel
- De **ingebouwde speler is weer de eerste keus** op alle Android-toestellen (telefoon én tv), zoals in de oorspronkelijke versie. hls.js is alleen terugval.
- Een andere motor wordt pas onthouden na **2× achter elkaar** een mislukte start met de ingebouwde speler; een trage zender telt niet meer als "kapot" (wachttijd 15 s i.p.v. 9 s).
- hls.js heeft weer de oorspronkelijke instellingen (low-latency voor live). Alleen de variant die alles via de app-brug laadt begint op ≤720p en schakelt automatisch, omdat die zwaarder is.
- Blijft live op een oude tv toch haperen in de webspeler? ⚙ → Live-speler → "Altijd externe speler" (mpv/MPVNova).

## Nieuwe uitstraling (v2.0)
Streaming-look zoals Netflix, Disney+ en Prime:
- **Billboard** bovenaan Films/Series: schermbrede hero met ambient achtergrond, titel, jaar/beoordeling, korte omschrijving en grote knop; wisselt elke 9 s tussen 6 uitgelichte titels (bolletjes om te kiezen; op tv wisselt hij niet vanzelf).
- **Menubalk** is doorzichtig over de hero en wordt vast en wazig bij scrollen; tabs met accentlijn.
- **Rijen en kaarten:** grotere titels, zachte zoom + schaduw bij aanwijzen/focus, pijltjes ‹ › bij rijen (muis), "Alles ›" verschijnt bij aanwijzen.
- **Telefoon:** tabbalk onderin (Films · Series · Live · Geschiedenis) en een compacte bovenbalk.
- **Tv:** grotere teksten, witte focusrand met schaduw, gevulde hero-knop met oranje focus.
- **Detailvenster:** grotere banner, witte hoofdknop, nettere chips.

## 2.8.0
- **PeerTube** als extra gratis bron (Films en Series): tekenfilms, cartoons, kinderseries, sprookjes en open films via SepiaSearch. Alleen video's met een Creative Commons-licentie, zonder NSFW. Aan/uit te zetten bij Instellingen → ingebouwde bronnen. De licentie en de bronserver staan in het detailvenster.

## 2.8.1
- **Nieuw tabblad "Gratis"**: Internet Archive en PeerTube staan nu apart van je Xtream/M3U-abonnementen. Films, Series en Live TV bevatten alleen nog je eigen bronnen (en de iptv-org-lijsten als je die aan hebt). Top 10, "Verras me" en Mijn lijst blijven op je eigen aanbod gebaseerd. YouTube heeft zijn eigen tab.
