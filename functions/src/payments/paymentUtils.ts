import crypto from "node:crypto";

export function computeGatewaySignature(
  orderId: string,
  paymentId: string,
  secret: string,
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

export function verifyGatewaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string,
): boolean {
  const trimmed = signature.trim();
  if (!/^[0-9a-fA-F]+$/.test(trimmed)) return false;
  const expected = computeGatewaySignature(orderId, paymentId, secret);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(trimmed, "hex");
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
): boolean {
  const trimmed = signatureHeader.trim();
  if (!webhookSecret || !trimmed || !/^[0-9a-fA-F]+$/.test(trimmed)) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(trimmed, "hex");
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
