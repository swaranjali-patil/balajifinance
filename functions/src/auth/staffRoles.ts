import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/v2/https";
import { onDocumentWritten } from "firebase-functions/v2/firestore";

export const VALID_STAFF_ROLES = [
  "super_admin",
  "manager",
  "collector",
  "support",
] as const;

export type StaffRole = (typeof VALID_STAFF_ROLES)[number];

export function isValidStaffRole(value: string): value is StaffRole {
  return (VALID_STAFF_ROLES as readonly string[]).includes(value);
}

/**
 * Keeps Firebase Auth custom claims (`staff`, `role`) synchronized whenever
 * `admins/{uid}` is created or updated.
 */
export const syncAdminRoleClaims = onDocumentWritten(
  "admins/{uid}",
  async (event) => {
    const uid = event.params.uid;
    const after = event.data?.after.data() as
      | { active?: boolean; role?: string }
      | undefined;

    const active = after?.active === true;
    const role = !after?.role
      ? "super_admin"
      : isValidStaffRole(after.role)
        ? after.role
        : "support";

    try {
      await getAuth().setCustomUserClaims(uid, {
        staff: active,
        role: active ? role : null,
      });
    } catch (err) {
      console.warn(`[syncAdminRoleClaims] skipped for ${uid}:`, err);
    }
  },
);

/**
 * Super-admin authenticated endpoint to provision or update a partner/employee
 * account (`admins/{uid}`) with Email/Password + RBAC role.
 */
export const upsertStaffMember = onRequest(async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const authHeader = String(req.headers.authorization ?? "");
  if (!authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing staff authorization token" });
    return;
  }

  const adminAuth = getAuth();
  const db = getFirestore();

  let callerUid: string;
  try {
    const decoded = await adminAuth.verifyIdToken(authHeader.slice(7));
    callerUid = decoded.uid;
    const callerDoc = await db.collection("admins").doc(callerUid).get();
    const callerData = callerDoc.data() as
      | { active?: boolean; role?: string }
      | undefined;
    if (
      callerData?.active !== true ||
      (callerData.role && callerData.role !== "super_admin")
    ) {
      res.status(403).json({ error: "Super admin access required" });
      return;
    }
  } catch {
    res.status(401).json({ error: "Invalid authorization token" });
    return;
  }

  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const name = String(req.body?.name ?? "").trim();
  const role = String(req.body?.role ?? "manager").trim();
  const active = req.body?.active !== false;
  const password = req.body?.password ? String(req.body.password) : undefined;

  if (!email.includes("@") || name.length < 2 || !isValidStaffRole(role)) {
    res.status(400).json({ error: "Valid email, name, and role are required" });
    return;
  }

  let targetUid: string;
  try {
    const existing = await adminAuth.getUserByEmail(email);
    targetUid = existing.uid;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== "auth/user-not-found") {
      res.status(500).json({ error: "Failed to lookup staff user" });
      return;
    }
    if (!password || password.length < 6) {
      res
        .status(400)
        .json({ error: "Initial password (min 6 chars) required for new staff" });
      return;
    }
    const created = await adminAuth.createUser({
      email,
      password,
      displayName: name,
    });
    targetUid = created.uid;
  }

  await db.collection("admins").doc(targetUid).set(
    {
      name,
      email,
      role,
      active,
      updated: FieldValue.serverTimestamp(),
      updatedBy: callerUid,
    },
    { merge: true },
  );

  await adminAuth.setCustomUserClaims(targetUid, {
    staff: active,
    role: active ? role : null,
  });

  res.status(200).json({ ok: true, uid: targetUid, email, role, active });
});
