import { initializeApp } from "firebase-admin/app";
import { onRequest } from "firebase-functions/v2/https";

initializeApp();

export { sendCustomerOtp, verifyCustomerOtp } from "./auth/otpAuth.js";
export { syncAdminRoleClaims, upsertStaffMember } from "./auth/staffRoles.js";
export { saveApiIntegration } from "./shared/integrationsVault.js";
export { dailyCollectionsSweep } from "./jobs/collectionsAutomation.js";
export {
  createPaymentOrder,
  paymentWebhook,
  verifyGatewayPayment,
} from "./payments/paymentGateway.js";
export { requestAadhaarOtp, verifyAadhaarOtp } from "./kyc/kycAdapter.js";
export {
  onEventCreatedNotify,
  onTicketRepliedNotify,
} from "./notifications/fcmNotifier.js";
export { whatsappWebhook } from "./notifications/whatsappNotifier.js";

/**
 * Smoke/health endpoint for local Functions Emulator and deployment checks.
 */
export const health = onRequest((_req, res) => {
  res.status(200).json({
    service: "kgnbalajifinance-functions",
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});
