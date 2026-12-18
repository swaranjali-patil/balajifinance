import type { CollectionSettings, CompanySettings } from "../types/domain";

export const DEFAULT_COLLECTION_SETTINGS: CollectionSettings = {
  hours: 24,
  graceDays: 1,
  dailyPenaltyPaise: 25000,
  capitalPoolPaise: 0,
  defaultFeePaise: 0,
  registrationFeePaise: 0,
  statutoryRatePercent: 18,
};

export const DEFAULT_RISK_ZONES: string[] = [];

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  name: "KGN & Balaji Finance",
  phone: "",
  licenseNumber: "",
  address: "",
  consentTemplate:
    "I hereby confirm that I am voluntarily availing this personal loan on agreed repayment terms, accept the grace period and daily late fee policy, and verify that my submitted KYC and reference contacts are genuine.",
};
