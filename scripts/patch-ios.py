#!/usr/bin/env python3
"""Maakt de door `npx cap add ios` gegenereerde app klaar voor KinoX.

- http-streams toestaan (IPTV-servers zijn vaak http): App Transport Security uit
- VLC/Infuse-URL-schema's declareren (knop ↗ voor films die de ingebouwde speler niet kan, bijv. MKV)
- video blijft doorspelen met audio als je het scherm vergrendelt (UIBackgroundModes: audio)
- app-icoon (1024x1024, zonder transparantie)
Idempotent.   Gebruik: python3 scripts/patch-ios.py [ios-map] [icoon-1024.png]
"""
import pathlib, plistlib, shutil, sys

root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'ios')
icon = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else 'build/icon-ios.png')
plist_path = root / 'App/App/Info.plist'
with open(plist_path, 'rb') as f:
    pl = plistlib.load(f)

pl['NSAppTransportSecurity'] = {'NSAllowsArbitraryLoads': True, 'NSAllowsArbitraryLoadsInWebContent': True, 'NSAllowsLocalNetworking': True}
pl['LSApplicationQueriesSchemes'] = sorted(set(pl.get('LSApplicationQueriesSchemes', [])) | {'vlc-x-callback', 'vlc', 'infuse'})
pl['UIBackgroundModes'] = sorted(set(pl.get('UIBackgroundModes', [])) | {'audio'})
pl['CFBundleDisplayName'] = 'KinoX'
pl['UIUserInterfaceStyle'] = 'Dark'          # KinoX is donker: lichte statusbalktekst, donkere systeemkleuren
pl['NSLocalNetworkUsageDescription'] = 'KinoX verbindt met je IPTV-server en apparaten in je netwerk.'
with open(plist_path, 'wb') as f:
    plistlib.dump(pl, f)

appicon = root / 'App/App/Assets.xcassets/AppIcon.appiconset'
if appicon.exists() and icon.exists():
    for old in appicon.glob('*.png'):
        old.unlink()
    shutil.copy(icon, appicon / 'AppIcon-1024.png')
    (appicon / 'Contents.json').write_text('''{
  "images" : [ { "filename" : "AppIcon-1024.png", "idiom" : "universal", "platform" : "ios", "size" : "1024x1024" } ],
  "info" : { "author" : "xcode", "version" : 1 }
}
''', encoding='utf8')
# opstartscherm: donker met het KinoX-logo
splash_src = icon.parent / 'splash.png'
sdir = root / 'App/App/Assets.xcassets/Splash.imageset'
if sdir.exists() and splash_src.exists():
    for f in sdir.glob('*.png'):
        shutil.copy(splash_src, f)
sb = root / 'App/App/Base.lproj/LaunchScreen.storyboard'
if sb.exists():
    t = sb.read_text(encoding='utf8')
    t = t.replace('<color key="backgroundColor" systemColor="systemBackgroundColor"/>',
                  '<color key="backgroundColor" red="0.027" green="0.031" blue="0.059" alpha="1" colorSpace="custom" customColorSpace="sRGB"/>')
    t = t.replace('appearance="light"', 'appearance="dark"')
    sb.write_text(t, encoding='utf8')
print('iOS-patch toegepast')
