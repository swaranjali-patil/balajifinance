# KGN & Balaji Finance

Modular personal loan management platform built with a React/TypeScript admin web app, a Flutter Android customer app, and Firebase (`balaji-finance-fbf9a`).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/SCHEMA.md](docs/SCHEMA.md), and [documentation/HANDOVER.md](documentation/HANDOVER.md) for data contracts, security rules, and production checklist.

## 1. Admin Panel (`admin-panel/`)

From `admin-panel/` with Node 24:
```bash
npm ci
npm test
npm run build
npm run dev
```
Copy `.env.example` to `.env.local` and set `VITE_USE_EMULATOR=true` to test against local Firebase emulators instead of live Firestore. Or use **Explore demo data** on the sign-in screen for in-memory sample records.

## 2. Customer App (`customer-app/`)

Package: `com.itpl.kgnbalajifinance` (Indian `+91` mobile numbers).  
Ensure `customer-app/android/app/google-services.json` is present locally (never commit credentials).

```bash
cd customer-app
flutter pub get
flutter analyze
flutter test
flutter build apk --debug
```
To point a debug build to local Firebase emulators (`10.0.2.2` on Android emulator):
```bash
flutter run --dart-define=USE_EMULATOR=true
```

## 3. Cloud Functions (`functions/`)

Copy `functions/.env.example` to `functions/.env` and set your Dove SMS credentials (`DOVE_SMS_USER`, `DOVE_SMS_KEY`, `DOVE_SMS_SENDER_ID`, `OTP_HMAC_SECRET`) before deploying or testing live SMS OTP.

From `functions/`:
```bash
npm install
npm run build
npm test
```

## 4. Emulator Verification

From the repository root with Firebase CLI and Java installed:
```bash
firebase emulators:exec --only firestore --project demo-balaji "node backend/check.mjs && node admin-panel/integration.mjs"
```
