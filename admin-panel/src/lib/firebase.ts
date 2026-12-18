import { deleteApp, initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signOut,
} from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDMpE7FyNU6L-1e_PSFXQxuPXTBWJtCkWE",
  projectId: "balaji-finance-fbf9a",
  authDomain: "balaji-finance-fbf9a.firebaseapp.com",
  appId: "1:835307256362:web:2efe5779c9d4fc73dde153",
  messagingSenderId: "835307256362",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

const useEmulator = import.meta.env.VITE_USE_EMULATOR === "true";

export const quickEkycBaseUrl = (
  import.meta.env.VITE_QUICKEKYC_PROXY_URL || "/api/quickekyc"
).replace(/\/$/, "");

if (useEmulator) {
  const authUrl =
    import.meta.env.VITE_AUTH_EMULATOR_URL || "http://127.0.0.1:9099";
  const firestoreHost =
    import.meta.env.VITE_FIRESTORE_EMULATOR_HOST || "127.0.0.1";
  const firestorePort = Number(
    import.meta.env.VITE_FIRESTORE_EMULATOR_PORT || "8182",
  );
  connectAuthEmulator(auth, authUrl, { disableWarnings: true });
  connectFirestoreEmulator(db, firestoreHost, firestorePort);
}

/** Creates a staff Firebase Auth user on Spark plan without signing out the active Super Admin. */
export async function createSecondaryStaffAuthUser(
  email: string,
  password: string,
): Promise<string> {
  const secondary = initializeApp(
    firebaseConfig,
    `staff-provision-${Date.now()}`,
  );
  try {
    const secondaryAuth = getAuth(secondary);
    if (useEmulator) {
      const authUrl =
        import.meta.env.VITE_AUTH_EMULATOR_URL || "http://127.0.0.1:9099";
      connectAuthEmulator(secondaryAuth, authUrl, { disableWarnings: true });
    }
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      email.trim(),
      password,
    );
    await signOut(secondaryAuth);
    return cred.user.uid;
  } finally {
    await deleteApp(secondary);
  }
}
