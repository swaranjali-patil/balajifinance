# Firestore & Storage Data Contract

All monetary values are stored in **integer paise** (`₹1 = 100 paise`). Never store floating-point rupees.  
All schedule due dates use ISO calendar dates (`YYYY-MM-DD`) evaluated in **Asia/Kolkata (IST)**.

---

## Collections

### `admins/{uid}`
* `active`: `boolean` — Must be `true` for staff email/password sessions. Managed via trusted Firebase Console / Admin SDK only.

### `customers/{uid}`
Keyed by Firebase Auth UID (`phone` or Dove SMS `custom` token).
* `name`: `string` (2–80 chars), `phone`: `string` (matches `auth.token.phone_number`), `created`: `Timestamp`
* KYC fields (customer updates while `kycStatus` is `"pending" | "submitted"`):
  * `address`, `village`, `aadhaarMasked` (`XXXX-XXXX-1234`), `pan`
  * `kycDocs`: `{ aadhaarFront?, aadhaarBack?, pan?, selfie? }` (Firebase Storage URLs under `/kyc/{uid}/`)
  * `references`: `Array<{ name, phone, relation }>` (1 family + 2 friends)
* Staff-only review fields:
  * `kycStatus`: `"pending" | "submitted" | "verified" | "rejected"`
  * `kycRemarks`, `cibilScore`, `redZoneFlagged`, `reviewedBy`, `reviewedAt`

### `customers/{uid}/telemetry/app`
* Consented app activity heartbeat (`lastActiveAt`, `platform`, `appVersion`, `consentAccepted`, `installStatus`).

### `loans/{loanId}`
* `uid`, `principal` (integer paise), `rows: Array<{ paid, date, amount }>`, `created`, `by`
* Extended lending metadata:
  * `frequency`: `"weekly" | "every_8_days" | "monthly"`
  * `disbursedPaise`, `feePaise`, `registrationFeePaise`, `interestRateAnnual`
  * `graceDays`, `dailyPenaltyPaise`
  * `consentText`, `consentAccepted` (customer signs once), `consentAt`

### `events/{loanId}_{index}_{kind}`
Immutable payment/bounce ledger (`kind`: `"paid" | "bounce"`):
* `loan`, `uid`, `index`, `kind`, `amount`, `hours`, `by`, `created`
* Optional: `mode` (`"cash" | "upi" | "autopay" | "cheque" | "gateway"`), `reference`, `penaltyPaise`

### `expenses/{expenseId}` *(Staff-only)*
* `title`, `category`, `amountPaise` (int > 0), `date` (`YYYY-MM-DD`), `notes?`, `by`, `created`

### `settings/collections`, `settings/riskZones`, `settings/company`
* `settings/collections`: `hours`, `graceDays`, `dailyPenaltyPaise`, `capitalPoolPaise`, `defaultFeePaise`, `registrationFeePaise`, `statutoryRatePercent`
* `settings/riskZones`: `areas: string[]` (restricted Red-Zone villages/localities)
* `settings/company`: `name`, `phone`, `licenseNumber`, `address`, `consentTemplate`

### `collectionAlerts/{loanId}` *(Server-written by `dailyCollectionsSweep`)*
* Daily automated snapshot of `graceCount`, `overdueCount`, `totalPenaltyPaise`, `rows`, `asOfDate`.

### `tickets/{ticketId}`
* `uid`, `message`, `created`, optional single staff `reply`, `answered`.

### `otpChallenges/{phone}` *(Server-only; client access denied)*
* `otpHash` (HMAC-SHA256), `expiresAt`, `attempts`, `lastSentAt`.
