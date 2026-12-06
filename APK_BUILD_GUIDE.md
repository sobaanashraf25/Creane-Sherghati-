# Creane School, Sherghati — Real Android APK Guide

The native Capacitor Android project (`android/`) is already configured, synced with the production web bundle, styled with the official **Creane School, Sherghati** launcher icon & splash screen, and hardened with Android 11–15 intents for **UPI Fee Payments**, **WhatsApp**, **PDF Report Cards**, native Status Bar colors, and Android Back Button handling.

Because the AI Studio preview environment does not include Java JDK or the Android SDK, you can compile the real installable `.apk` binary using either method below (no fake or wrapper APK):

---

## Option 1: Build the Real APK in 2 Minutes via GitHub (No Android Studio Needed)

1. Export/push this project to a GitHub repository (using AI Studio's **Export to GitHub** button or `git push`).
2. Open your repository on GitHub and click the **Actions** tab.
3. Click **Build Creane School Android APK** → **Run workflow** (it also runs automatically on every push to `main`).
4. Wait ~2 minutes for the build to turn green, then scroll down to **Artifacts** and download **`Creane-School-Sherghati-APK`**.
5. Unzip and transfer **`Creane-School-Sherghati.apk`** to any Android phone and tap to install!

*(Optional for Play Store / long-term signing: add GitHub Repository Secrets `CREANE_KEYSTORE_BASE64`, `CREANE_KEYSTORE_PASSWORD`, `CREANE_KEY_ALIAS`, and `CREANE_KEY_PASSWORD` — otherwise the workflow automatically signs a directly installable APK.)*

---

## Option 2: Build Locally on Your Laptop / Android Studio

1. Install **Node.js 22**, **Java JDK 21**, and **Android Studio** (Android SDK 35).
2. Run:
   ```bash
   npm install
   bash scripts/build-apk.sh
   ```
3. Your installable APK is output at:
   `apk-output/Creane-School-Sherghati.apk`

---

## Preview APK Behavior Right Now in Browser

Append `?mode=apk` to your preview URL to test APK-only protections (including strict `/admin` blocking inside the Android app).
