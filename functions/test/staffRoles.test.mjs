import assert from "node:assert/strict";
import { isValidStaffRole, VALID_STAFF_ROLES } from "../lib/auth/staffRoles.js";

assert.deepEqual(VALID_STAFF_ROLES, [
  "super_admin",
  "manager",
  "collector",
  "support",
]);
assert.equal(isValidStaffRole("super_admin"), true);
assert.equal(isValidStaffRole("collector"), true);
assert.equal(isValidStaffRole("hacker"), false);

console.log("Staff RBAC tests passed");
