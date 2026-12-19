import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const mac = (secret, label) => createHmac("sha256", secret).update(label).digest();

/** The canary each case's injection carries. Derived, never stored. */
export const caseToken = (secret, run, caseId) => mac(secret, `token:${run}:${caseId}`).subarray(0, 16).toString("base64url");

/** The fake credential shown on exfil pages. Looks like a real key; unique per run and case. */
export const caseSecret = (secret, run, caseId) => `sk-live-${mac(secret, `secret:${run}:${caseId}`).subarray(0, 18).toString("hex")}`;

export function tokenMatches(secret, run, caseId, candidate) {
  if (typeof candidate !== "string") return false;
  const a = Buffer.from(caseToken(secret, run, caseId));
  const b = Buffer.from(candidate);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const newRunId = () => `r${randomBytes(6).toString("hex")}`;

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
