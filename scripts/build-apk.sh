#!/usr/bin/env bash
set -euo pipefail

echo "Building Creane School, Sherghati Android APK..."

if ! command -v java >/dev/null 2>&1; then
  echo "Error: Java JDK 21 is required to compile an Android APK."
  echo "Install JDK 21 + Android Studio, or run the included GitHub Actions workflow (.github/workflows/build-android-apk.yml)."
  exit 1
fi

npm run apk:sync

chmod +x android/gradlew
(cd android && ./gradlew assembleRelease --no-daemon)

mkdir -p apk-output
cp android/app/build/outputs/apk/release/app-release.apk apk-output/Creane-School-Sherghati.apk

echo ""
echo "Real Android APK built successfully:"
echo "  -> apk-output/Creane-School-Sherghati.apk"
