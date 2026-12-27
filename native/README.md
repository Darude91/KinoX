# Native mpv voor KinoX (Android)

KinoX heeft twee Android-varianten (Gradle-flavors), elk met **de echte libmpv-build van de bijbehorende speler-app**:

| Variant | APK | Speler waar de libs uit komen | Versie | Bron in deze map |
|---|---|---|---|---|
| `tv`    | `KinoX-tv.apk`    | **MPVNova** (Laskco/mpvNova)             | tag `2026-12-09-hotfix2` (commit `e37a94d4…`) | `src/mpvnova/` |
| `phone` | `KinoX-phone.apk` | **mpv for Android** (mpv-android/mpv-android) | release `2026-09-17`                          | `src/mpv-android/` |

De twee builds kunnen niet in één APK: de bibliotheken heten in beide hetzelfde (`libmpv.so`, `libavcodec.so`, …), gebruiken andere FFmpeg-/TLS-versies en de JNI-laag (`libplayer.so`) is aan een andere Java-klasse gebonden (`app.mpvnova.player.MPVLib` resp. `is.xyz.mpv.MPVLib`).

## Hoe het in elkaar zit

```
native/
  fetch-libs.sh        haalt de kant-en-klare libs op in tv/jniLibs/ en phone/jniLibs/ (niet in git)
  build-libmpv.sh      bouwt dezelfde libs zelf uit src/ (NDK nodig; zie hieronder)
  tv/java/…/MPVLib.java      JNI-brug voor MPVNova (tv)
  tv/assets/                 cacert.pem + MPVNova-ondertitelfonts
  phone/java/…/MPVLib.java   JNI-brug voor mpv for Android (telefoon)
  phone/assets/              cacert.pem
  src/mpvnova/               volledige bron van MPVNova 2026-12-09-hotfix2 (zonder .git, binaire libs en doc-afbeeldingen)
  src/mpv-android/           volledige bron van mpv for Android 2026-09-17
```

- `scripts/patch-android.py` zet in het door Capacitor gegenereerde Android-project de flavors `tv` en `phone` neer; elke flavor krijgt zijn eigen `jniLibs`, `assets` en `MPVLib.java`.
- `scripts/android/MpvActivity.java` is de speler. Hij zoekt via reflectie de aanwezige `MPVLib`-klasse, zet dezelfde runtime-omgeving klaar als de originele apps (config-map met `cacert.pem` en `fonts.conf`, bij tv ook de meegeleverde fonts) en bedient libmpv.
- De `MPVLib.java`-bestanden hebben **exact dezelfde native methoden** als upstream (gecontroleerd tegen de geëxporteerde `Java_…`-symbolen van beide `libplayer.so`'s). Het enige verschil met upstream: de Kotlin-event-bruggen van MPVNova en de Kotlin-versie van mpv-android zijn Java-observerlijsten geworden, zodat de Capacitor-app geen Kotlin nodig heeft.

## Libs ophalen (standaard, ook in CI)

```sh
bash native/fetch-libs.sh            # tv + phone, ABI's armeabi-v7a arm64-v8a x86_64
ABIS="arm64-v8a" VARIANTS=tv bash native/fetch-libs.sh
```

- **tv**: sparse checkout van de tag in de MPVNova-repo (die levert zijn libs mee in `app/src/main/jniLibs`); de commit wordt gecontroleerd. `libmpvnova_anitomy.so` (aflevering-herkenning van de MPVNova-app zelf) wordt weggelaten.
- **phone**: de officiële release-APK's van mpv for Android per ABI; de SHA-256 van elke APK wordt gecontroleerd, daarna worden alleen `lib/<abi>/*.so` uitgepakt.

## Zelf bouwen uit de bron

```sh
bash native/build-libmpv.sh tv    arm64      # of: phone, en armv7l / x86_64 / x86
```
Dat draait de officiële buildscripts van het betreffende project (`download.sh`, `buildall.sh --arch … --only-deps`, daarna `ndk-build` voor `libplayer.so`) en zet het resultaat in `native/<variant>/jniLibs/<abi>/`. Vereist Linux met internet (Android SDK/NDK r30, FFmpeg, mpv, libass, … worden door die scripts gedownload), `meson`, `ninja`, `nasm`, `autoconf`, `libtool`, `pkgconf`. Een volledige build duurt lang; gebruik `fetch-libs.sh` tenzij je de libs echt zelf wilt reproduceren of aanpassen.

> **Let op (phone):** mpv for Android pint mpv, libass, dav1d en libplacebo niet op een revisie, dus een herbouw vandaag is niet bit-identiek aan release 2026-09-17. De tv-build is wél vastgepind (MPVNova pint alle onderdelen). Voor de exacte release-libs: `fetch-libs.sh`.
> `build-libmpv.sh` is niet getest in de ontwikkelomgeving waar deze integratie is gemaakt (daar was geen toegang tot de Android NDK); de scripts die hij aanroept zijn die van de projecten zelf.

## Licenties

libmpv, FFmpeg, libass e.d. zijn (L)GPL; MPVNova is MIT-gelicenseerd met ook een GPLv3-tekst in de repo (zie `src/mpvnova/LICENSE` en `COPYING.GPLv3`), mpv for Android is MIT (zie `src/mpv-android/LICENSE`). De meegeleverde fonts (Atkinson Hyperlegible, Tinos) staan onder de SIL OFL; de licentieteksten staan in `tv/assets/font-licenses/`. Wie een KinoX-APK verspreidt hoort de bron van de ingesloten libs te kunnen aanwijzen: dat is `src/` (en de verwijzingen in deze README).
