# KinoX 2.2

**Mediaspeler voor films, series, live tv en radio op Android, Android TV, Windows en het web.**

KinoX brengt je eigen IPTV-abonnementen (Xtream Codes of M3U) en openbare, gratis bronnen samen in één overzichtelijke interface die met touch, muis en afstandsbediening te bedienen is.

[**Download de nieuwste versie**](https://github.com/Darude91/Regtur/releases/latest)

> KinoX levert zelf geen content. De app speelt openbare gratis streams en je eigen abonnementen af.

## Functies

### Bibliotheek
- Films, series en live tv in overzichtelijke rijen met posters, Top 10 en categorieën- en genremenu
- Zoeken, favorieten, “Verder kijken” en kijkgeschiedenis
- Detailpagina’s met afleveringsinformatie en “Meer zoals dit”
- YouTube (officiële API en speler) en Nederlandse internetradio

### Afspelen
- Ingebouwde mpv-speler op Android, Android TV en Windows
- Hervatten, automatisch de volgende aflevering en intro overslaan
- Keuze van decoder, beeldverhouding en afspeelsnelheid (mogelijkheden verschillen per platform)
- Ondersteuning voor externe spelers, zoals VLC

### Live tv
- Zappen, zenderlijst en programmagids
- Terugkijken (als de aanbieder dit ondersteunt) en pauzeren of terugspoelen
- Opnemen en opnames plannen (Android en Windows)

### Ondertitels
- Automatisch zoeken via OpenSubtitles, SubDL en SubSource, Nederlands eerst
- Instelbare grootte, positie, stijl en synchronisatie

### Downloads en casten
- Films en afleveringen offline bewaren (niet voor live tv en HLS-streams)
- Casten naar Chromecast en Google TV vanaf Android en Windows

## Installatie

| Platform | Bestand | Opmerking |
|---|---|---|
| Android telefoon en tablet | `KinoX-phone.apk` | Sta installeren uit onbekende bronnen toe |
| Android TV, Google TV, Fire TV | `KinoX-tv.apk` | Bijvoorbeeld via *Downloader* of *Send Files to TV* |
| Windows | `KinoX-Setup-<versie>.exe` of `KinoX-Portable-<versie>.exe` | Installer of zonder installatie |
| iPhone en iPad (experimenteel) | `KinoX-unsigned.ipa` | Niet ondertekend; installeren met Sideloadly, AltStore of TrollStore |
| Web | Chrome, Edge of Safari | Toe te voegen aan het startscherm |

De webversie heeft browserbeperkingen (CORS, http-streams) en mist onder meer de ingebouwde mpv. Op iOS zijn downloads, Chromecast en mpv niet beschikbaar; gebruik daar AirPlay of VLC/Infuse.

## Aan de slag

1. Open **Instellingen → IPTV-abonnementen**.
2. Plak een M3U- of Xtream-link, of vul server, gebruikersnaam en wachtwoord in. Op Android, Android TV en Windows kan dit ook met je telefoon via een QR-code (zelfde wifi-netwerk).
3. Zet desgewenst de ingebouwde gratis bronnen aan of uit, zoals Internet Archive, PeerTube, iptv-org en Free-TV.

## Webversie met proxy (optioneel)

Veel IPTV-servers blokkeren verzoeken vanuit een browser. Start in dat geval de meegeleverde proxy, bijvoorbeeld op een Raspberry Pi:

```sh
python3 proxy.py
```

Open daarna `http://<ip-adres>:8090/`, of vul `http://<ip-adres>:8090/proxy?url=` in bij de instelling **CORS-proxy**.

## Ontwikkeling

```sh
# Windows-app lokaal starten
npm install
npm start

# Android-project opbouwen (Linux of WSL)
bash native/fetch-libs.sh
npx cap add android
python3 scripts/patch-android.py android build/icon.png
npx cap sync android
npx cap open android
```

Voor de ingebouwde speler in een lokale Windows-build moet `mpv.exe` in `build/mpv/` staan. Een push naar `main` bouwt via GitHub Actions de Windows-, Android- en iOS-bestanden en publiceert ze als release.

| Map | Inhoud |
|---|---|
| `www/` | Webapplicatie (gedeeld door alle platformen) |
| `electron/` | Windows-app |
| `scripts/` | Android- en iOS-aanpassingen |
| `native/` | libmpv voor Android, zie [`native/README.md`](native/README.md) |

## Versiegeschiedenis

### 2.2
- Ingebouwde libmpv met aparte builds voor telefoon (mpv for Android) en tv (MPVNova)
- Verbeterde beeldweergave op tv: decoderkeuze, aangepaste verversingssnelheid en ontvlechten
- Intro herkennen en overslaan, opnames plannen en eenvoudiger abonnementen toevoegen

## Licenties

De onderdelen libmpv, FFmpeg en libass vallen onder de (L)GPL. Wie een APK verspreidt, moet de broncode van deze onderdelen kunnen aanwijzen; de herkomst en licenties staan in [`native/README.md`](native/README.md).
