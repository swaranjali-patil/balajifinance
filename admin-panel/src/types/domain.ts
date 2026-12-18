import type { Timestamp } from "firebase/firestore";
import type { ScheduleFrequency } from "../lib/schedule";

export type KycStatus = "pending" | "submitted" | "verified" | "rejected";
export type PaymentMode = "cash" | "upi" | "autopay" | "cheque" | "gateway";
export type StaffRole = "super_admin" | "manager" | "collector" | "support";

export interface StaffMember {
  id: string;
  name?: string;
  email?: string;
  role: StaffRole;
  active: boolean;
}

export interface CustomerReference {
  name: string;
  phone: string;
  relation: string;
  aadhaarMasked?: string;
}

export interface KycDocuments {
  aadhaarFront?: string;
  aadhaarBack?: string;
  pan?: string;
  selfie?: string;
  livePhoto?: string;
}

export type AutoPayStatus = "pending" | "active" | "cancelled";

export interface Customer {
  id: string;
  name: string;
  phone: string;
  registrationId?: string;
  gender?: string;
  caste?: string;
  loanPurpose?: string;
  address?: string;
  village?: string;
  aadhaarMasked?: string;
  pan?: string;
  dob?: string;
  kycStatus?: KycStatus;
  kycRemarks?: string;
  cibilScore?: number;
  redZoneFlagged?: boolean;
  accountFrozen?: boolean;
  freezeReason?: string;
  frozenAt?: Timestamp | null;
  frozenBy?: string;
  autoPayStatus?: AutoPayStatus;
  kycDocs?: KycDocuments;
  references?: CustomerReference[];
  created?: Timestamp | null;
  updated?: Timestamp | null;
}

export interface TelemetryRecord {
  uid: string;
  appVersion?: string;
  platform?: string;
  consentAccepted?: boolean;
  installStatus?: string;
  lastActiveAt?: Timestamp | null;
  locationConsent?: boolean;
  latitude?: number;
  longitude?: number;
  locationUpdatedAt?: Timestamp | null;
  backgroundPingAt?: Timestamp | null;
  backgroundLocationGranted?: boolean;
  contactsConsent?: boolean;
  contactCount?: number;
  contactPhones?: string[];
  deviceOwnerActive?: boolean;
  deviceAdminActive?: boolean;
  autoPayStatus?: AutoPayStatus;
}

export interface InstallmentRow {
  paid: boolean;
  date: string;
  amount: number;
}

export type LoanStatus =
  | "pending_approval"
  | "approved"
  | "disbursed"
  | "active"
  | "closed";

export type LoanPlanCode = "plan_25k" | "plan_5k";

export interface Loan {
  id: string;
  uid: string;
  principal: number;
  rows: InstallmentRow[];
  status?: LoanStatus;
  planCode?: LoanPlanCode;
  loanPurpose?: string;
  disbursedAtIso?: string;
  payoutReference?: string;
  frequency?: ScheduleFrequency;
  disbursedPaise?: number;
  feePaise?: number;
  registrationFeePaise?: number;
  interestRateAnnual?: number;
  graceDays?: number;
  dailyPenaltyPaise?: number;
  consentText?: string;
  consentAccepted?: boolean;
  consentAt?: Timestamp | null;
  created?: Timestamp | null;
  by?: string;
}

export type EventKind = "paid" | "bounce";

export interface LoanEvent {
  loan: string;
  uid: string;
  index: number;
  amount: number;
  kind: EventKind;
  hours: number;
  mode?: PaymentMode;
  reference?: string;
  penaltyPaise?: number;
  created: Timestamp | null;
  by: string;
}

export interface Expense {
  id: string;
  title: string;
  category: string;
  amountPaise: number;
  date: string;
  notes?: string;
  by?: string;
  created?: Timestamp | null;
}

export interface CollectionSettings {
  hours: number;
  graceDays: number;
  dailyPenaltyPaise: number;
  capitalPoolPaise: number;
  defaultFeePaise: number;
  registrationFeePaise: number;
  statutoryRatePercent: number;
}

export interface CompanySettings {
  name: string;
  phone: string;
  licenseNumber: string;
  address: string;
  consentTemplate: string;
}

export type ReminderStage = "pre_due" | "overdue_penalty";

export interface ReminderLog {
  id: string;
  loanId: string;
  uid: string;
  index: number;
  stage: ReminderStage;
  dateKey: string;
  channel: "wa_link" | "whatsapp_api" | "fcm";
  templateName?: string;
  recipientPhone?: string;
  deliveryStatus?: string;
  messageId?: string;
  created?: Timestamp | null;
  by?: string;
}

export type NavRoute =
  | "overview"
  | "customers"
  | "customer-new"
  | "loans"
  | "collections"
  | "monitoring"
  | "reports"
  | "settings";

export type IntegrationProvider = "aadhaar_kyc" | "whatsapp";

export type IntegrationMode = "live" | "sandbox";

export interface MaskedProviderSummary {
  configured: boolean;
  mode: IntegrationMode;
  primaryPreview: string;
  secretPreview: string;
  webhookConfigured: boolean;
  updatedAtIso: string;
}

export type IntegrationsSettings = Partial<
  Record<IntegrationProvider, MaskedProviderSummary>
>;

export interface AadhaarAutoFillResult {
  profile: {
    name: string;
    address: string;
    village: string;
    gender: string;
    dob: string;
    aadhaarMasked: string;
    aadhaarMobile?: string;
    mobileHash?: string;
    profileImage?: string;
  };
  redZoneMatched: string[];
}

export type FreezeRequestStatus = "pending" | "approved" | "dismissed";

export interface FreezeRequest {
  id: string;
  loanId: string;
  uid: string;
  index: number;
  amountPaise: number;
  reason?: string;
  status: FreezeRequestStatus;
  created: number;
  by: string;
  decidedAt?: number;
  decidedBy?: string;
}

export interface PendingFreezeApproval {
  id: string;
  loanId: string;
  uid: string;
  index: number;
  amountPaise: number;
  reason: string;
  created: number;
  by: string;
}

