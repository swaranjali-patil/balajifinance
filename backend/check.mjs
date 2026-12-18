import assert from "node:assert/strict";
const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host?.startsWith("127.0.0.1:")) throw Error("Use local emulator");
const url =
  "http://" + host + "/v1/projects/demo-balaji/databases/(default)/documents/";
async function check(path, id, expected, body) {
  const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const token =
    id === "owner"
      ? id
      : encode({ alg: "none" }) +
        "." +
        encode({
          sub: id,
          user_id: id,
          aud: "demo-balaji",
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
          firebase: {
            sign_in_provider: id.startsWith("staff")
              ? "password"
              : id.startsWith("custom")
                ? "custom"
                : "phone",
          },
        }) +
        ".";
  const r = await fetch(url + path, {
    method: body ? "PATCH" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body && JSON.stringify({ fields: body }),
  });
  assert.equal(r.status, expected, id + " " + path + " " + (await r.text()));
}
await check("admins/staff", "owner", 200, { active: { booleanValue: true } });
await check("loans/test", "owner", 200, { uid: { stringValue: "alice" } });
await check("loans/test", "alice", 200);
await check("loans/test", "bob", 403);
await check("loans/test", "staff", 200);
await check("loans/test", "staff2", 403);
await check("admins/alice", "alice", 403, { active: { booleanValue: true } });
await check("loans/test", "alice", 403, { uid: { stringValue: "alice" } });
await check("otpChallenges/+919000000000", "alice", 403);
await check("otpChallenges/+919000000000", "staff", 403);
await check("loans/custom_loan", "owner", 200, { uid: { stringValue: "custom_user" } });
await check("loans/custom_loan", "custom_user", 200);
await check("loans/custom_loan", "bob", 403);
await check("expenses/exp1", "alice", 403);
await check("expenses/exp1", "staff", 404);
console.log("Access checks passed");
