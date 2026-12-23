#!/usr/bin/env bash
# Haalt de native bibliotheken (libmpv + FFmpeg + JNI-laag) voor de twee KinoX-varianten op:
#
#   tv/jniLibs/<abi>/     = de libs van MPVNova         (tag 2026-12-09-hotfix2, vastgepind op commit)
#   phone/jniLibs/<abi>/  = de libs van mpv for Android (release 2026-09-17, vastgepind op SHA-256)
#
# Dit zijn dezelfde bestanden die de officiële apps zelf meeleveren. De bijbehorende broncode staat in
# native/src/ (zie native/README.md); native/build-libmpv.sh bouwt ze desgewenst zelf uit die bron.
#
# Gebruik:   native/fetch-libs.sh                 (alle varianten, ABI's armeabi-v7a arm64-v8a x86_64)
#            ABIS="arm64-v8a" native/fetch-libs.sh
#            VARIANTS="tv" native/fetch-libs.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

ABIS=${ABIS:-"armeabi-v7a arm64-v8a x86_64"}
VARIANTS=${VARIANTS:-"tv phone"}

TV_REPO=https://github.com/Laskco/mpvNova
TV_TAG=2026-12-09-hotfix2
TV_COMMIT=e37a94d477616e8a7d6cc9e6ee54c753ae8401ba

PHONE_URL=https://github.com/mpv-android/mpv-android/releases/download/2026-09-17
declare -A PHONE_SHA=(
  [armeabi-v7a]=30c63f5528530f56cdece5d6466c749976f01bdcd8c8e67ae76e70a54b7243aa
  [arm64-v8a]=0b0e0a534dd6b8d2b117f06952e0600064ad97702e48bff02543e3e32107803d
  [x86]=9e3f5c01e66d9d30600e02b5b5298944f16a03658114873aff8bf66d8103773b
  [x86_64]=347cef5d0c2fe76ec95e19685597ad5d208e5309cc0642d51ae656b125ce1d07
)

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

fetch_tv() {
  echo ">> tv: MPVNova $TV_TAG"
  # LFS niet ophalen (de libs staan gewoon in git); alleen de jniLibs-map uitchecken
  GIT_LFS_SKIP_SMUDGE=1 git -c advice.detachedHead=false clone --quiet --depth 1 --filter=blob:none --sparse --branch "$TV_TAG" "$TV_REPO" "$tmp/mpvnova"
  git -C "$tmp/mpvnova" sparse-checkout set app/src/main/jniLibs
  got=$(git -C "$tmp/mpvnova" rev-parse HEAD)
  if [ "$got" != "$TV_COMMIT" ]; then
    echo "FOUT: tag $TV_TAG wijst naar $got, verwacht $TV_COMMIT" >&2
    exit 1
  fi
  for abi in $ABIS; do
    src="$tmp/mpvnova/app/src/main/jniLibs/$abi"
    [ -d "$src" ] || { echo "FOUT: MPVNova heeft geen libs voor $abi" >&2; exit 1; }
    rm -rf "tv/jniLibs/$abi"; mkdir -p "tv/jniLibs/$abi"
    # libmpvnova_anitomy.so hoort bij de aflevering-herkenning van de MPVNova-app zelf; KinoX gebruikt hem niet
    for f in "$src"/*.so; do
      [ "$(basename "$f")" = "libmpvnova_anitomy.so" ] && continue
      cp "$f" "tv/jniLibs/$abi/"
    done
    for need in libmpv libplayer libavcodec libavformat libavutil libswscale libswresample libavfilter libssl libcrypto libc++_shared; do
      test -s "tv/jniLibs/$abi/$need.so" || { echo "FOUT: $abi/$need.so ontbreekt" >&2; exit 1; }
    done
    echo "   $abi ok ($(ls tv/jniLibs/$abi | wc -l) libs)"
  done
}

fetch_phone() {
  echo ">> phone: mpv for Android 2026-09-17"
  for abi in $ABIS; do
    sha=${PHONE_SHA[$abi]:-}
    [ -n "$sha" ] || { echo "FOUT: geen checksum voor $abi" >&2; exit 1; }
    apk="$tmp/mpv-android-$abi.apk"
    curl -fsSL --retry 3 -o "$apk" "$PHONE_URL/app-default-$abi-release.apk"
    echo "$sha  $apk" | sha256sum -c --quiet - || { echo "FOUT: checksum van $abi-APK klopt niet" >&2; exit 1; }
    rm -rf "phone/jniLibs/$abi"; mkdir -p "phone/jniLibs/$abi"
    unzip -q -j -o "$apk" "lib/$abi/*.so" -d "phone/jniLibs/$abi"
    for need in libmpv libplayer libavcodec libavformat libavutil libswscale libswresample libavfilter c++_shared; do
      lib=$need; [ "$need" = c++_shared ] && lib=libc++_shared
      test -s "phone/jniLibs/$abi/$lib.so" || { echo "FOUT: $abi/$lib.so ontbreekt" >&2; exit 1; }
    done
    echo "   $abi ok ($(ls phone/jniLibs/$abi | wc -l) libs)"
  done
}

for v in $VARIANTS; do
  case "$v" in
    tv) fetch_tv ;;
    phone) fetch_phone ;;
    *) echo "onbekende variant: $v" >&2; exit 1 ;;
  esac
done
echo "Klaar."
