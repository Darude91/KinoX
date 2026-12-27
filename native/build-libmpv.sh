#!/usr/bin/env bash
# Bouwt libmpv + FFmpeg + de JNI-laag (libplayer.so) zelf uit de bron in native/src/ en zet het resultaat in
# native/<variant>/jniLibs/<abi>/ — dezelfde plek waar fetch-libs.sh de kant-en-klare libs neerzet.
#
#   bash native/build-libmpv.sh tv    arm64 armv7l x86_64     # MPVNova-build (src/mpvnova)
#   bash native/build-libmpv.sh phone arm64                   # mpv-for-Android-build (src/mpv-android)
#
# Draait de officiële buildscripts van het project (download.sh -> buildall.sh --only-deps -> ndk-build), zoals hun eigen CI.
# Vereist Linux + internet (Android SDK/NDK r30, FFmpeg, mpv, libass, ... worden door die scripts opgehaald) en:
#   autoconf automake pkgconf libtool ninja-build python3-pip gperf nasm meson unzip wget JDK 17+
# LET OP (phone): mpv-android pint mpv/libass/dav1d/libplacebo niet op een revisie, dus een herbouw vandaag is niet
# bit-identiek aan release 2026-09-17. Voor de exacte release-libs: fetch-libs.sh. (tv is wél vastgepind: MPVNova pint alles.)
set -euo pipefail

variant=${1:?gebruik: build-libmpv.sh <tv|phone> [armv7l|arm64|x86|x86_64 ...]}
shift || true
archs=${*:-armv7l arm64 x86_64}
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

case "$variant" in
  tv)    src="$here/src/mpvnova";     target=mpvnova ;;
  phone) src="$here/src/mpv-android"; target=mpv-android ;;
  *) echo "onbekende variant: $variant (tv of phone)" >&2; exit 1 ;;
esac

cd "$src/buildscripts"
chmod +x include/*.sh scripts/*.sh ./*.sh
. ./include/depinfo.sh

[ -d sdk ] || ./download.sh          # SDK + NDK + alle bronnen (+ pakketten via sudo op Debian/Ubuntu/Fedora)

export PATH="$PWD/sdk/android-ndk-${v_ndk}:$PATH"

for arch in $archs; do
  case "$arch" in
    armv7l) abi=armeabi-v7a; var=PREFIX32 ;;
    arm64)  abi=arm64-v8a;   var=PREFIX64 ;;
    x86)    abi=x86;         var=PREFIX_X86 ;;
    x86_64) abi=x86_64;      var=PREFIX_X64 ;;
    *) echo "onbekende architectuur: $arch" >&2; exit 1 ;;
  esac
  echo ">> $variant/$arch: afhankelijkheden + mpv bouwen"
  ./buildall.sh --arch "$arch" --only-deps "$target"

  echo ">> $variant/$arch: libplayer.so (JNI-laag) bouwen"
  rm -rf "../app/src/main/libs/$abi" "../app/src/main/obj/local/$abi"
  ndk-build -C ../app/src/main -j"$(nproc)" "$var=$PWD/prefix/$arch" "APP_ABI=$abi"

  out="$here/$variant/jniLibs/$abi"
  rm -rf "$out"; mkdir -p "$out"
  cp "prefix/$arch/lib/"*.so "$out/"            # libmpv, FFmpeg (+ OpenSSL bij tv)
  cp "../app/src/main/libs/$abi/"*.so "$out/"   # libplayer.so, libc++_shared.so
  for need in libmpv libplayer libavcodec libavformat libavutil libswscale libswresample libavfilter libc++_shared; do
    test -s "$out/$need.so" || { echo "FOUT: $abi/$need.so ontbreekt" >&2; exit 1; }
  done
  echo "   -> $out ($(ls "$out" | wc -l) libs)"
done
