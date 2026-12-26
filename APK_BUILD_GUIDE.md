# Accessly Android APK Build Guide

Accessly is configured for Android packaging with **Capacitor** (`capacitor.config.ts`) and supports connecting the mobile APK to a live/LAN backend API via `VITE_API_BASE_URL`.

## 1. Prerequisites
- **Node.js 22+** (installed)
- **Java JDK 17+** (`java -version`)
- **Android Studio** + **Android SDK** (`ANDROID_HOME` configured)

## 2. Configure the Backend URL for Mobile
When running inside an Android APK, relative `/api` paths do not hit your local Vite proxy. Create a `.env.production` file before building:

- **Android Emulator** pointing to your host machine's Node server (`npm run server`):
  ```env
  VITE_API_BASE_URL=http://10.0.2.2:3001/api
  ```
- **Physical Android Device** on the same Wi-Fi network (replace with your computer's LAN IP) or a deployed HTTPS backend:
  ```env
  VITE_API_BASE_URL=https://your-accessly-api.example.com/api
  ```

## 3. Install Capacitor & Generate the Android Project
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npm run build
npx cap add android
npx cap sync android
```

## 4. Build the APK
- **Option A — Command Line (Debug APK):**
  ```bash
  cd android
  ./gradlew assembleDebug
  ```
  Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`

- **Option B — Android Studio (Debug or Signed Release APK):**
  ```bash
  npm run cap:open
  ```
  In Android Studio, select **Build → Build Bundle(s) / APK(s) → Build APK(s)** (or **Generate Signed Bundle / APK** for Play Store distribution).
