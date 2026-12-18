import { initializeApp } from "firebase/app";
import {
  initializeFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  getDoc,
  collection,
  getDocs,
  query,
  where,
  serverTimestamp,
  updateDoc,
  onSnapshot,
  terminate,
} from "firebase/firestore";
import assert from "node:assert/strict";
import { schedule } from "./src/lib/schedule.ts";
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8182");
function client(id) {
  const db = initializeFirestore(
    initializeApp({ projectId: "demo-balaji" }, id),
    {},
  );
  connectFirestoreEmulator(db, "127.0.0.1", 8182, {
    mockUserToken: {
      sub: id,
      phone_number: "+919000000000",
      firebase: {
        sign_in_provider:
          id.startsWith("staff") || id.startsWith("collector")
            ? "password"
            : id === "custom_user"
              ? "custom"
              : "phone",
      },
    },
  });
  return db;
}
const a = client("staff"),
  c = client("customer"),
  other = client("other");
const denied = (promise) =>
  assert.rejects(promise, { code: "permission-denied" });
const ts = serverTimestamp(),
  uid = "customer";
await setDoc(doc(c, "customers", uid), {
  phone: "+919000000000",
  name: "Sample",
  created: ts,
});
assert.equal((await getDocs(collection(a, "customers"))).size, 1);
await denied(getDoc(doc(other, "customers", uid)));
const loan = {
  uid,
  principal: 20000,
  rows: schedule(21000, 2, "2027-01-31"),
  created: ts,
  by: "staff",
};
await setDoc(doc(a, "loans/L"), loan);
await denied(updateDoc(doc(a, "loans/L"), { rows: [] }));
await updateDoc(doc(a, "loans/L"), { status: "approved", approvedBy: "staff", approvedAt: ts });
await updateDoc(doc(a, "loans/L"), { status: "active", disbursedAt: ts });
assert.equal(
  (await getDocs(query(collection(c, "loans"), where("uid", "==", uid)))).size,
  1,
);
await setDoc(doc(a, "settings/collections"), { hours: 24 });
const base = {
  uid,
  loan: "L",
  index: 0,
  amount: 10500,
  created: ts,
  by: "staff",
  hours: 24,
};
const watch = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(Error("listener timeout")), 10000);
  const off = onSnapshot(
    query(collection(c, "events"), where("uid", "==", uid)),
    (s) => {
      if (s.size === 2) {
        clearTimeout(timer);
        off();
        resolve();
      }
    },
    reject,
  );
});
for (const kind of ["bounce", "paid"]) {
  const path = "events/L_0_" + kind;
  await denied(setDoc(doc(c, path), { ...base, kind }));
  await setDoc(doc(a, path), { ...base, kind });
  await denied(setDoc(doc(a, path), { ...base, kind }));
  await denied(getDoc(doc(other, path)));
}
await watch;
await setDoc(doc(c, "tickets/T"), { uid, message: "Test", created: ts });
await updateDoc(doc(a, "tickets/T"), { reply: "Received", answered: ts });
assert.equal((await getDoc(doc(c, "tickets/T"))).data().reply, "Received");
await denied(getDoc(doc(other, "tickets/T")));
const customClient = client("custom_user");
await setDoc(doc(customClient, "customers", "custom_user"), {
  phone: "+919000000000",
  name: "Custom OTP Borrower",
  created: ts,
});
await updateDoc(doc(customClient, "customers", "custom_user"), {
  name: "Custom OTP Borrower",
  address: "Market Yard, Sangli",
  kycStatus: "submitted",
  updated: ts,
});
await denied(
  updateDoc(doc(customClient, "customers", "custom_user"), {
    name: "Custom OTP Borrower",
    kycStatus: "verified",
    updated: ts,
  }),
);
await updateDoc(doc(a, "customers", "custom_user"), {
  kycStatus: "verified",
  redZoneFlagged: false,
  reviewedBy: "staff",
  reviewedAt: ts,
});
await setDoc(doc(a, "settings", "riskZones"), {
  areas: ["Sanjay Nagar", "Ahilya Nagar", "Kavthe Piran"],
});
await setDoc(doc(a, "expenses", "E1"), {
  title: "SMS Pack",
  category: "Operations",
  amountPaise: 50000,
  date: "2027-01-01",
  by: "staff",
  created: ts,
});
await denied(
  setDoc(doc(customClient, "expenses", "E2"), {
    title: "Fake",
    category: "Operations",
    amountPaise: 100,
    date: "2027-01-01",
    by: "custom_user",
    created: ts,
  }),
);
await setDoc(doc(a, "admins", "collector1"), {
  active: true,
  role: "collector",
  name: "Field Collector",
});
const collectorClient = client("collector1");
assert.equal((await getDocs(collection(a, "admins"))).size >= 1, true);
await denied(getDocs(collection(collectorClient, "admins")));
await denied(
  setDoc(doc(collectorClient, "admins", "collector1"), {
    active: true,
    role: "super_admin",
  }),
);
await denied(getDoc(doc(other, "customers", "custom_user")));

// Staff walk-in onboarding, instant freeze, and consented telemetry sync
await setDoc(doc(a, "customers", "+918800112233"), {
  phone: "+918800112233",
  name: "WalkIn Borrower",
  registrationId: "KGN-202612-2233",
  dob: "1990-01-01",
  gender: "Male",
  caste: "Open",
  loanPurpose: "Medical",
  kycStatus: "verified",
  redZoneFlagged: false,
  autoPayStatus: "active",
  created: ts,
});
await updateDoc(doc(a, "customers", "+918800112233"), {
  accountFrozen: true,
  freezeReason: "Overdue 8-day EMI",
  autoPayStatus: "cancelled",
});
await denied(
  updateDoc(doc(c, "customers", uid), {
    name: "Sample",
    accountFrozen: false,
    updated: ts,
  }),
);
await setDoc(doc(c, "customers", uid, "telemetry", "app"), {
  locationConsent: true,
  backgroundLocationGranted: true,
  latitude: 16.8524,
  longitude: 74.5815,
  locationUpdatedAt: ts,
  backgroundPingAt: ts,
  contactsConsent: true,
  contactCount: 1,
  contactPhones: ["9876500001"],
  deviceOwnerActive: false,
  deviceAdminActive: true,
  lastActiveAt: ts,
});
assert.equal(
  (await getDoc(doc(a, "customers", uid, "telemetry", "app"))).data().contactCount,
  1,
);
assert.ok(
  (await getDoc(doc(a, "customers", uid, "telemetry", "app"))).data().backgroundPingAt != null,
);
await denied(getDoc(doc(other, "customers", uid, "telemetry", "app")));

// Reminder logs: staff can create and read daily deduplicated reminder entries; customers denied
await setDoc(doc(a, "reminderLogs", "L1_0_pre_due_2027-01-17"), {
  loanId: "L1",
  uid,
  index: 0,
  stage: "pre_due",
  dateKey: "2027-01-17",
  channel: "wa_link",
  templateName: "kgn_balaji_emi_pre_reminder",
  recipientPhone: "919876543210",
  deliveryStatus: "sent_via_wa_link",
  created: ts,
  by: "staff",
});
assert.equal(
  (await getDoc(doc(a, "reminderLogs", "L1_0_pre_due_2027-01-17"))).data().stage,
  "pre_due",
);
await denied(getDoc(doc(c, "reminderLogs", "L1_0_pre_due_2027-01-17")));
await denied(
  setDoc(doc(c, "reminderLogs", "L1_0_pre_due_2027-01-18"), {
    loanId: "L1",
    uid,
    index: 0,
    stage: "pre_due",
    dateKey: "2027-01-18",
    channel: "wa_link",
    created: ts,
    by: uid,
  }),
);

// Spark-plan API Vault isolation: super_admin writes/reads secrets directly without Functions; customers & collectors isolated
await setDoc(doc(a, "privateIntegrations", "aadhaar_kyc"), {
  provider: "aadhaar_kyc",
  mode: "live",
  apiKey: "qk_test_key_7168",
});
await setDoc(doc(a, "privateIntegrations", "whatsapp"), {
  provider: "whatsapp",
  mode: "sandbox",
  accessToken: "wa_secret_token",
});
await setDoc(doc(a, "settings", "integrations"), {
  aadhaar_kyc: { configured: true, mode: "live", primaryPreview: "••••7168" },
});
assert.equal((await getDoc(doc(a, "privateIntegrations", "aadhaar_kyc"))).data().apiKey, "qk_test_key_7168");
assert.equal((await getDoc(doc(collectorClient, "privateIntegrations", "aadhaar_kyc"))).data().mode, "live");
await denied(getDoc(doc(collectorClient, "privateIntegrations", "whatsapp")));
await denied(setDoc(doc(collectorClient, "privateIntegrations", "aadhaar_kyc"), { apiKey: "tamper" }));
await denied(getDoc(doc(c, "privateIntegrations", "aadhaar_kyc")));
await denied(setDoc(doc(c, "privateIntegrations", "aadhaar_kyc"), { apiKey: "tamper" }));
await denied(getDoc(doc(collectorClient, "settings", "integrations")));
await denied(setDoc(doc(collectorClient, "settings", "integrations"), { tampered: true }));
await denied(setDoc(doc(c, "settings", "integrations"), { tampered: true }));
// Reset Vault mode back to sandbox so subsequent emulator integration scripts start clean
await setDoc(doc(a, "privateIntegrations", "aadhaar_kyc"), {
  provider: "aadhaar_kyc",
  mode: "sandbox",
});

// Bounce freeze permission requests: staff creates & approves/dismisses; customer/other denied
await setDoc(doc(a, "freezeRequests", "L_0"), {
  loanId: "L",
  uid,
  index: 0,
  amountPaise: 10500,
  status: "pending",
  created: ts,
  by: "staff",
});
assert.equal((await getDoc(doc(a, "freezeRequests", "L_0"))).data().status, "pending");
await denied(getDoc(doc(c, "freezeRequests", "L_0")));
await denied(
  setDoc(doc(c, "freezeRequests", "L_1"), {
    loanId: "L",
    uid,
    index: 1,
    amountPaise: 10500,
    status: "pending",
    created: ts,
    by: uid,
  }),
);
await denied(
  updateDoc(doc(a, "freezeRequests", "L_0"), {
    status: "approved",
    amountPaise: 999,
  }),
);
await updateDoc(doc(a, "freezeRequests", "L_0"), {
  status: "approved",
  decidedAt: ts,
  decidedBy: "staff",
});
assert.equal((await getDoc(doc(a, "freezeRequests", "L_0"))).data().status, "approved");

await Promise.all([a, c, other, customClient, collectorClient].map((x) => terminate(x)));
console.log(
  "Registration, loan, bounce, settlement, live listener, support, walk-in, freeze, reminders, API vault and isolation passed",
);
