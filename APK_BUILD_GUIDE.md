# Creane School, Sherghati — Real Android APK Guide

The native Capacitor Android project (`android/`) is configured with the official **Creane School, Sherghati** launcher icon and splash screen, native status bar colors, Android hardware back-button handling, persistent auto-login across app restarts, and Android 11–15 intents for **UPI Fee Payments**, **WhatsApp**, and **PDF Report Cards**.

---

## Build & Download the Real APK via GitHub Actions

1. Push/export this project to your GitHub repository.
2. Open **Actions** → **Build Creane School Android APK**.
3. Once the run turns green, scroll down to **Artifacts** and download **`Creane-School-Sherghati-APK`**.
4. Unzip and install **`Creane-School-Sherghati.apk`** on Android. *(Note: Uninstall any earlier debug-signed test copy first before installing the newly release-signed APK.)*

---

## About Google Play Protect & Permanent Release Signing

- **Removed Debug Certificate Flag:** The APK is now compiled with `debuggable false` and signed with a proper RSA-2048 release certificate (`CN=Creane School, O=Creane School Sherghati, L=Sherghati, ST=Bihar, C=IN`, v1/v2/v3 signatures) instead of Android’s `CN=Android Debug` key.
- **Keep One Permanent Keystore (Recommended):** To let future APK updates install cleanly over older versions AND build long-term trust with Google Play Protect, generate one permanent keystore once on your computer:
  ```bash
  keytool -genkeypair -v -keystore creane-release.jks -storetype PKCS12 \
    -alias creane-school-release -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Creane School, OU=Administration, O=Creane School Sherghati, L=Sherghati, ST=Bihar, C=IN"
  base64 -w 0 creane-release.jks
  ```
  Add these 4 GitHub Repository Secrets (`Settings → Secrets and variables → Actions`):
  - `CREANE_KEYSTORE_BASE64` (base64 output of `creane-release.jks`)
  - `CREANE_KEYSTORE_PASSWORD`
  - `CREANE_KEY_ALIAS` (`creane-school-release`)
  - `CREANE_KEY_PASSWORD`
- **Eliminating the Play Protect Prompt Completely:** Google Play Protect automatically displays a one-time *"Scan app"* check for any APK sideloaded outside the Google Play Store. To remove that prompt across all parents’ phones permanently, publish the signed `.aab` / `.apk` on Google Play Console (or submit the release-signed APK to Google Play Protect Developer Appeal).
