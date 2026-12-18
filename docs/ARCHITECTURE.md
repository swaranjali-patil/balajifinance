# KGN & Balaji Finance — Architecture Guide

## Core Principles

1. **Feature-Sliced Modules:** Keep each business domain isolated (`auth`, `customers`, `loans`, `collections`, `monitoring`, `reports`, `support`, `settings`). Avoid giant single-file components.
2. **Backend Authority (`functions/`):** Clients should not perform complex financial state transitions or duplicate cross-collection validation rules. New features (KYC verification, payment gateway webhooks, role assignment, notifications, scheduled reminders) belong in `functions/src/`.
3. **Immutable Audit Ledger:** `events/{loanId}_{index}_{kind}` is append-only so every payment and bounce has a clear audit trail for financial reporting.
4. **Integer Paise & IST Calendar:** Store money strictly in integer paise and compute overdue dates in `Asia/Kolkata`.

---

## Repository Layout

```text
Balaji Finance/
├── admin-panel/          # React 19 + TypeScript + Vite + Tailwind v4
│   └── src/
│       ├── app/          # Shell, hash router, auth gate
│       ├── components/   # Reusable Tailwind UI primitives
│       ├── features/     # Domain modules (1 folder per sidebar section)
│       ├── hooks/        # Firestore data & mutation hooks
│       ├── lib/          # Firebase init, formatters, EMI schedule math, demo data
│       └── types/        # Shared TypeScript interfaces
├── customer-app/         # Flutter / Dart Android application
│   └── lib/
│       ├── core/         # Emulator config, theme, formatters
│       ├── features/     # auth, account, loans, support
│       ├── models/       # Immutable loan/event/ticket domain models
│       └── repositories/ # Firestore access layer
├── functions/            # Node.js 24 + TypeScript Cloud Functions
│   ├── src/shared/       # Canonical schedule math & atomic transaction helper
│   └── test/             # Schedule unit tests
├── firebase/
│   ├── firestore.rules
│   ├── firestore.indexes.json
│   └── storage.rules
├── backend/              # Standalone Firestore rule check script
└── docs/                 # SCHEMA.md, ARCHITECTURE.md, HANDOVER.md
```

---

## Phased Rollout

* **Phase 0 & 1 (Complete):** Git setup, `.gitignore`, Firestore composite indexes, Storage security rules, modularized Admin Panel (`src/features/*`) & Flutter Customer App (`lib/features/*`), immutable Dart event merging, Cloud Functions TypeScript scaffold.
* **Phase 2 (Next):** Staff RBAC Custom Claims, KYC upload & approval workflow, Payment Gateway order + HMAC webhook settlement, PDF Loan Agreements & Receipts.
* **Phase 3 (Final):** Scheduled FCM payment reminders, automatic 24h bounce escalation, consented app telemetry + FCM uninstall detection, Excel/PDF financial exports, production release signing & App Check.
