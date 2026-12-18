import assert from "node:assert/strict";
import {
  buildSandboxAadhaarProfile,
  validateAadhaar12,
  validatePanNumber,
} from "../lib/kyc/kycUtils.js";
import { findMatchingRedZones } from "../lib/shared/schedule.js";
import {
  buildMaskedSummary,
  maskSecretTail,
  mergeVaultFields,
  pickConfiguredValue,
} from "../lib/shared/integrationsVaultUtils.js";

const parsed = validateAadhaar12("1234 5678 9012");
assert.equal(parsed.aadhaar12, "123456789012");
assert.equal(parsed.masked, "XXXX-XXXX-9012");
assert.throws(() => validateAadhaar12("12345"));

assert.equal(validatePanNumber("abcde1234f"), "ABCDE1234F");
assert.throws(() => validatePanNumber("INVALID"));

const riskProfile = buildSandboxAadhaarProfile("111122229999");
assert.deepEqual(
  findMatchingRedZones(`${riskProfile.address} ${riskProfile.village}`, [
    "Sanjay Nagar",
    "Ahilya Nagar",
  ]),
  ["Sanjay Nagar"],
);

console.log("KYC utility tests passed");

assert.equal(maskSecretTail("cf_secret_9876"), "••••9876");
assert.equal(maskSecretTail("123"), "••••");
assert.equal(pickConfiguredValue("REPLACE_WITH_KEY", "live_env"), "live_env");
assert.equal(pickConfiguredValue("vault_val", "live_env"), "vault_val");

const mergedVault = mergeVaultFields(
  { clientId: "id_old", clientSecret: "sec_old" },
  { clientId: "id_new", clientSecret: "" },
  ["clientId", "clientSecret"],
);
assert.deepEqual(mergedVault, { clientId: "id_new", clientSecret: "sec_old" });
const summary = buildMaskedSummary("aadhaar_kyc", "live", mergedVault, "2027-01-01");
assert.equal(summary.configured, true);
assert.equal(summary.primaryPreview, "••••_new");
assert.equal(summary.secretPreview, "••••_old");

console.log("Integrations Vault utility tests passed");
