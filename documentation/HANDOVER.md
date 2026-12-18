# Integration notes

## Test connection
1. Confirm the target is an isolated test project. Review existing Firestore rules and merge protections before deploying. The local file denies unrelated paths. Do not overwrite rules for other applications.
2. Enable phone and email/password sign-in. Add debug SHA-1 and SHA-256 to the Firebase Android registration using android/gradlew.bat signingReport from the Android directory. Refresh google-services.json. Configure a fictional +91 test number and code. Check permitted SMS regions before live testing.
3. After review, deploy the reviewed Firestore rules to the test project. In Firebase Authentication create a staff email account. Use a trusted console to create admins/{exact Auth UID} with active set to boolean true. Setting false revokes staff database access. No role can be granted from the web client.
4. Register a fictional name by phone in Flutter. Check the Customers list on web. Create a loan, verify all due dates and record one confirmed payment. Confirm the balance changes in Android. Verify a second customer cannot read the first loan.

## Data contract
Firebase Auth UID keys customers/{uid} with name, phone and created. loans/{auto ID} stores uid, principal in integer paise, created, by and monthly rows. Each row holds amount in paise, date as YYYY-MM-DD and paid. New payments are immutable events. Never calculate current balances from rows alone. Merge events by loan ID, zero-based EMI index and kind. A paid event supersedes a bounce. Both clients subscribe to these events. The admin uses India time for overdue counts. The entered agreed total is divided across instalments with extra paise assigned earliest. Month-end dates clamp to the last day, then resume the original day.

## Before production
The backend directory contains emulator tests only. Both clients currently use Firestore directly. Clients cannot edit issued schedules or recorded payments. Issuance still trusts the staff client to construct valid rows. Move issuance and payments into trusted backend transactions with server timestamps, independent reconciliation, approval controls, immutable receipts, audit history and duplicate prevention. Replace full collection listeners with bounded queries. Add identity verification, reassigned number handling, staff MFA, recovery and monitoring. Review retention, privacy and lending requirements. Replace Flutter debug signing before distribution.
No payment gateway, KYC storage, cheque workflow, reminder automation, app removal reporting or device control is implemented.


## Collections, reports and support
Use the latest clients together. Earlier versions cannot read payment events. Use fictional test data only.
The events document ID is loanId_index_kind. Kind is paid or bounce. Each record contains uid, loan, index, amount in paise, hours, by and server created timestamp. Staff can record one return and one full settlement per instalment. No partial payments or reversals. Grace period defaults to 24 hours, editable in settings/collections for future events. The admin browser computes follow-up status while open. No scheduled task or automatic bank feed runs. CSV exports cover events only.
Customers submit tickets with uid, message and created. Staff may reply once, with a server answered timestamp. Ticket data is private to the customer and active staff.
Run both emulator suites with the command below from the project root. They simulate signed-in identities and do not test credentials, SMS delivery or real devices.
firebase emulators:exec --only firestore --project demo-balaji "node backend/check.mjs && node admin-panel/integration.mjs"
