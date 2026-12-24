#!/usr/bin/env python3
"""Maakt de door `npx cap add android` gegenereerde app geschikt voor Android TV én telefoon.

- Leanback-launcher (verschijnt op het TV-startscherm) naast de gewone launcher
- touchscreen/leanback als optioneel (geen aanraakscherm nodig)
- TV-banner (320x180) en app-iconen
- http-streams toestaan (IPTV)
- Plugin 'ExternalPlayer' (VLC, mpv, MX Player, …) + MainActivity die hem registreert
- Ingebouwde mpv-speler (MpvActivity + de echte libmpv van MPVNova voor tv en van mpv for Android voor telefoon,
  als Gradle-flavors 'tv' en 'phone'; zie native/README.md): mpv in de app zelf
Idempotent: veilig om meerdere keren te draaien.   Gebruik: python3 scripts/patch-android.py [android-map] [icoon.png]
"""
import json, re, subprocess, sys, shutil, pathlib

root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'android')
icon = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else 'build/icon.png')
manifest = root / 'app/src/main/AndroidManifest.xml'
res = root / 'app/src/main/res'
cfg = json.loads((root.parent / 'capacitor.config.json').read_text(encoding='utf8'))
app_id = cfg['appId']

s = manifest.read_text(encoding='utf8')

def add_feature(s, name):
    if name in s:
        return s
    tag = f'    <uses-feature android:name="{name}" android:required="false" />\n'
    return re.sub(r'(\n\s*)<application', '\n' + tag.rstrip('\n') + r'\1<application', s, count=1)

s = add_feature(s, 'android.software.leanback')
s = add_feature(s, 'android.hardware.touchscreen')

# Android 11+: zonder <queries> ziet de app de geïnstalleerde spelers niet ("niet geïnstalleerd"-melding)
if '<queries>' not in s:
    pk = ['is.xyz.mpv', 'app.mpvnova.player', 'org.videolan.vlc', 'com.mxtech.videoplayer.ad', 'com.mxtech.videoplayer.pro', 'com.brouken.player',
          'org.xbmc.kodi', 'dev.anilbeesetti.nextplayer', 'com.kmplayer', 'org.courville.nova', 'com.nitroxenon.terrarium']
    q = '    <queries>\n' + ''.join(f'        <package android:name="{x}" />\n' for x in pk) + \
        '        <intent><action android:name="android.intent.action.VIEW" /><data android:mimeType="video/*" /></intent>\n' + \
        '        <intent><action android:name="android.intent.action.VIEW" /><data android:scheme="http" /><data android:mimeType="video/*" /></intent>\n    </queries>\n'
    s = re.sub(r'(\n\s*)<application', '\n' + q.rstrip('\n') + r'\1<application', s, count=1)

if 'LEANBACK_LAUNCHER' not in s:
    s, n = re.subn(r'(<category android:name="android.intent.category.LAUNCHER"\s*/>)',
                   r'\1\n                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />', s, count=1)
    assert n == 1, 'LAUNCHER-categorie niet gevonden in AndroidManifest.xml'

app_attrs = []
if 'usesCleartextTraffic' not in s: app_attrs.append('android:usesCleartextTraffic="true"')
if 'android:banner' not in s: app_attrs.append('android:banner="@drawable/banner"')
if app_attrs:
    s = s.replace('<application', '<application ' + ' '.join(app_attrs), 1)
# Opnieuw openen vanaf het startscherm = echt opnieuw beginnen: alles boven de hoofdactiviteit (speler) wordt gewist
if 'clearTaskOnLaunch' not in s:
    s = re.sub(r'(<activity\b[^>]*android:name="[^"]*\.MainActivity")', r'\1 android:clearTaskOnLaunch="true"', s, count=1)
manifest.write_text(s, encoding='utf8')

# Google Cast: afhankelijkheden + OptionsProvider in het manifest
gradle = root / 'app/build.gradle'
g = gradle.read_text(encoding='utf8')
if 'play-services-cast-framework' not in g:
    g = g.replace('dependencies {', "dependencies {\n    implementation 'com.google.android.gms:play-services-cast-framework:21.5.0'\n    implementation 'androidx.mediarouter:mediarouter:1.7.0'", 1)
    gradle.write_text(g, encoding='utf8')
s = manifest.read_text(encoding='utf8')
if 'OPTIONS_PROVIDER_CLASS_NAME' not in s:
    meta = '        <meta-data android:name="com.google.android.gms.cast.framework.OPTIONS_PROVIDER_CLASS_NAME" android:value="' + app_id + '.CastOptionsProvider" />\n'
    s = s.replace('</application>', meta + '    </application>', 1)
    manifest.write_text(s, encoding='utf8')

# Ingebouwde mpv: twee varianten (Gradle-flavors), elk met de echte libmpv van de bijbehorende app:
#   tv    = MPVNova        (native/tv:    libs uit tag 2026-12-09-hotfix2)
#   phone = mpv for Android (native/phone: libs uit release 2026-09-17)
# De libs hebben in beide apps dezelfde bestandsnamen (libmpv.so, libavcodec.so, ...) maar zijn niet uitwisselbaar,
# dus ze kunnen niet samen in één APK: er komen twee APK's (app-tv-*.apk en app-phone-*.apk). Eerst native/fetch-libs.sh draaien.
NATIVE = (pathlib.Path(__file__).resolve().parent.parent / 'native')
for variant in ('tv', 'phone'):
    if not any((NATIVE / variant / 'jniLibs').glob('*/libmpv.so')):
        sys.exit(f'native/{variant}/jniLibs ontbreekt: draai eerst native/fetch-libs.sh')
g = gradle.read_text(encoding='utf8')
g = g.replace("    implementation 'dev.jdtech.mpv:libmpv:0.5.1'\n", '')   # oude, externe libmpv-AAR (vervangen door de eigen libs)
if 'abiFilters' not in g:   # alleen echte toestellen (ARM) + emulator; scheelt flink per weggelaten architectuur
    g = re.sub(r'(defaultConfig\s*\{)', r"\1\n        ndk { abiFilters 'armeabi-v7a', 'arm64-v8a', 'x86_64' }", g, count=1)
if "flavorDimensions 'device'" not in g:
    nt = NATIVE.as_posix()
    nova = pathlib.Path(__file__).resolve().parent.parent / 'native/nova/mpvnova.apk'
    if nova.exists():   # alleen in de tv-variant
        (NATIVE / 'tv/assets').mkdir(parents=True, exist_ok=True)
        shutil.copy(nova, NATIVE / 'tv/assets/mpvnova.apk')
    g += f"""

// --- KinoX: ingebouwde mpv per apparaatsoort (gegenereerd door scripts/patch-android.py) ---
android {{
    flavorDimensions 'device'
    productFlavors {{
        tv {{ dimension 'device' }}
        phone {{ dimension 'device' }}
    }}
    sourceSets {{
        tv {{
            java.srcDirs += ['{nt}/tv/java']
            jniLibs.srcDirs = ['{nt}/tv/jniLibs']
            assets.srcDirs += ['{nt}/tv/assets']
        }}
        phone {{
            java.srcDirs += ['{nt}/phone/java']
            jniLibs.srcDirs = ['{nt}/phone/jniLibs']
            assets.srcDirs += ['{nt}/phone/assets']
        }}
    }}
}}
"""
gradle.write_text(g, encoding='utf8')
pro = root / 'app/proguard-rules.pro'
pt = pro.read_text(encoding='utf8') if pro.exists() else ''
if 'app.mpvnova.player' not in pt:   # libmpv roept vanuit native code Java-methodes aan: niet laten wegoptimaliseren
    pro.write_text(pt + '\n-keep class app.mpvnova.player.MPVLib { *; }\n-keep class app.mpvnova.player.MPVLib$* { *; }\n-keep class is.xyz.mpv.MPVLib { *; }\n-keep class is.xyz.mpv.MPVLib$* { *; }\n', encoding='utf8')
s = manifest.read_text(encoding='utf8')
if 'xmlns:tools' not in s:
    s = s.replace('xmlns:android="http://schemas.android.com/apk/res/android"',
                  'xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools"', 1)
if 'MpvActivity' not in s:
    act = ('        <activity android:name="' + app_id + '.MpvActivity" android:exported="false" '
           'android:theme="@android:style/Theme.Black.NoTitleBar.Fullscreen" android:screenOrientation="sensorLandscape" '
           'android:noHistory="true" android:excludeFromRecents="true" '
           'android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboard|keyboardHidden|navigation|uiMode|density" />\n')
    s = s.replace('</application>', act + '    </application>', 1)
manifest.write_text(s, encoding='utf8')

# Opnemen van live tv (ook op de achtergrond): rechten, voorgrond-service, wekker-ontvanger en herstart-ontvanger
s = manifest.read_text(encoding='utf8')
def add_perm(s, name, extra=''):
    if f'android:name="{name}"' in s:
        return s
    tag = f'    <uses-permission android:name="{name}"{extra} />\n'
    return re.sub(r'(\n\s*)<application', '\n' + tag.rstrip('\n') + r'\1<application', s, count=1)
for perm in ('android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_DATA_SYNC', 'android.permission.POST_NOTIFICATIONS',
             'android.permission.WAKE_LOCK', 'android.permission.RECEIVE_BOOT_COMPLETED', 'android.permission.USE_EXACT_ALARM'):
    s = add_perm(s, perm)
s = add_perm(s, 'android.permission.SCHEDULE_EXACT_ALARM', ' android:maxSdkVersion="32"')
if 'RecordService' not in s:
    rec = ('        <service android:name="' + app_id + '.RecordService" android:exported="false" android:foregroundServiceType="dataSync" />\n'
           '        <receiver android:name="' + app_id + '.RecordReceiver" android:exported="false" />\n'
           '        <receiver android:name="' + app_id + '.RecordBootReceiver" android:exported="true">\n'
           '            <intent-filter>\n'
           '                <action android:name="android.intent.action.BOOT_COMPLETED" />\n'
           '                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />\n'
           '                <action android:name="android.intent.action.TIME_SET" />\n'
           '                <action android:name="android.intent.action.TIMEZONE_CHANGED" />\n'
           '                <action android:name="android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" />\n'
           '            </intent-filter>\n'
           '        </receiver>\n')
    s = s.replace('</application>', rec + '    </application>', 1)
manifest.write_text(s, encoding='utf8')

# Gedownloade bestanden (app-map op de opslag) delen met externe spelers via de FileProvider van Capacitor
xml = res / 'xml'; xml.mkdir(parents=True, exist_ok=True)
(xml / 'file_paths.xml').write_text('''<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="kd_external" path="." />
    <external-files-path name="kd_files" path="." />
    <files-path name="kd_internal" path="." />
    <cache-path name="kd_cache" path="." />
</paths>
''', encoding='utf8')
s = manifest.read_text(encoding='utf8')
if 'fileprovider' not in s:
    prov = ('        <provider android:name="androidx.core.content.FileProvider" android:authorities="${applicationId}.fileprovider" '
            'android:exported="false" android:grantUriPermissions="true">\n'
            '            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" />\n        </provider>\n')
    s = s.replace('</application>', prov + '    </application>', 1)
    manifest.write_text(s, encoding='utf8')

# iconen
shutil.rmtree(res / 'mipmap-anydpi-v26', ignore_errors=True)
for d, size in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
    out = res / f'mipmap-{d}'; out.mkdir(parents=True, exist_ok=True)
    for name in ('ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground'):
        subprocess.run(['convert', str(icon), '-resize', f'{size}x{size}', str(out / f'{name}.png')], check=True)

# TV-banner: KinoX-banner (build/banner.png), anders donkere achtergrond met het icoon in het midden
dr = res / 'drawable'; dr.mkdir(parents=True, exist_ok=True)
# spelericonen van MPVNova voor de tv-bediening
_nova = pathlib.Path(__file__).resolve().parent.parent / 'native/src/mpvnova/app/src/main/res/drawable'
for kx, nova in (('play', 'play_arrow_black'), ('pause', 'pause_black'), ('prev', 'skip_previous_black'), ('next', 'skip_next_black'),
                 ('subs', 'subtitles_black'), ('audio', 'audiotrack_black'), ('aspect', 'height'), ('settings', 'settings_black')):
    shutil.copy(_nova / f'ic_{nova}_24dp.xml', dr / f'kx_{kx}.xml')
banner = icon.parent / 'banner.png'
if banner.exists():
    shutil.copy(banner, dr / 'banner.png')
else:
    subprocess.run(['convert', '-size', '320x180', 'xc:#07080f', '(', str(icon), '-resize', '128x128', ')',
                    '-gravity', 'center', '-composite', str(dr / 'banner.png')], check=True)

# KinoX-stijl: opstartscherm (alle splash.png-varianten), donkere statusbalk/navigatiebalk en achtergrond
splash_src = icon.parent / 'splash.png'
if splash_src.exists():
    for sp in res.glob('drawable*/splash.png'):
        ident = subprocess.run(['identify', '-format', '%wx%h', str(sp)], capture_output=True, text=True, check=True).stdout.strip()
        subprocess.run(['convert', str(splash_src), '-resize', ident + '^', '-gravity', 'center', '-extent', ident, str(sp)], check=True)
DARK = '#07080F'
styles = res / 'values/styles.xml'
if styles.exists():
    st = styles.read_text(encoding='utf8')
    if 'kinox-stijl' not in st:
        st = st.replace('<resources>', '<resources>\n    <!-- kinox-stijl -->', 1)
        extra = ('        <item name="android:statusBarColor">' + DARK + '</item>\n'
                 '        <item name="android:navigationBarColor">' + DARK + '</item>\n'
                 '        <item name="android:windowBackground">' + DARK + '</item>\n')
        st = re.sub(r'(<style name="AppTheme.NoActionBar"[^>]*>\n)', lambda m: m.group(1) + extra, st, count=1)
        st = re.sub(r'(<style name="AppTheme.NoActionBarLaunch"[^>]*>\n)',
                    lambda m: m.group(1) + '        <item name="windowSplashScreenBackground">' + DARK + '</item>\n', st, count=1)
        styles.write_text(st, encoding='utf8')
bgx = res / 'values/ic_launcher_background.xml'
if bgx.exists():
    bgx.write_text(re.sub(r'(<color name="ic_launcher_background">)[^<]*(</color>)', r'\g<1>' + DARK + r'\2', bgx.read_text(encoding='utf8')), encoding='utf8')
# Externe-speler-plugin (Java) in het pakket van de app zetten
src = pathlib.Path(__file__).parent / 'android'
jdir = root / 'app/src/main/java' / pathlib.Path(*app_id.split('.'))
jdir.mkdir(parents=True, exist_ok=True)
for name in ('ExternalPlayerPlugin.java', 'MpvActivity.java', 'CastPlugin.java', 'CastOptionsProvider.java', 'MainActivity.java', 'SubServer.java', 'PairServer.java',
             'RecordManager.java', 'RecordService.java', 'RecordReceiver.java', 'RecordBootReceiver.java', 'RecordPlugin.java'):
    (jdir / name).write_text((src / name).read_text(encoding='utf8').replace('__PKG__', app_id), encoding='utf8')
print('Android TV-patch + externe-speler-plugin + ingebouwde mpv toegepast')

# de meegeleverde MPVNova mogen installeren (Android vraagt de gebruiker zelf om bevestiging)
_m = manifest.read_text(encoding='utf8')
if 'REQUEST_INSTALL_PACKAGES' not in _m:
    manifest.write_text(_m.replace('<application', '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n    <application', 1), encoding='utf8')
