export type ScheduleFrequency = "weekly" | "every_8_days" | "monthly";

export interface ScheduledRow {
  paid: boolean;
  date: string;
  amount: number;
}

export interface PenaltyStatus {
  daysPastDue: number;
  inGrace: boolean;
  penaltyDays: number;
  penaltyPaise: number;
}

function addDaysUtc(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

function diffDaysUtc(laterIso: string, earlierIso: string): number {
  const [y1, m1, d1] = laterIso.split("-").map(Number);
  const [y2, m2, d2] = earlierIso.split("-").map(Number);
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((ms1 - ms2) / 86400000);
}

/**
 * Returns calendar days remaining until dueDate relative to asOfDate (e.g., 2, 1, 0, or negative when overdue).
 */
export function daysUntilDue(dueDate: string, asOfDate: string): number {
  if (!/^20\d\d-\d\d-\d\d$/.test(dueDate)) return Number.POSITIVE_INFINITY;
  return diffDaysUtc(dueDate, asOfDate);
}

/**
 * Generates an EMI schedule in integer paise.
 * Supports monthly (with month-end clamping), weekly (7 days), and 8-day cycles.
 */
export function schedule(
  total: number,
  count: number,
  start: string,
  frequency: ScheduleFrequency = "monthly",
): ScheduledRow[] {
  if (
    !Number.isSafeInteger(total) ||
    total < count ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 60 ||
    !/^20\d\d-\d\d-\d\d$/.test(start)
  ) {
    throw new Error("Check amount, term and date");
  }

  const [year, month, day] = start.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    let date: string;
    if (frequency === "weekly") {
      date = addDaysUtc(start, i * 7);
    } else if (frequency === "every_8_days") {
      date = addDaysUtc(start, i * 8);
    } else {
      const last = new Date(Date.UTC(year, month + i, 0)).getUTCDate();
      date = new Date(Date.UTC(year, month - 1 + i, Math.min(day, last)))
        .toISOString()
        .slice(0, 10);
    }
    return {
      paid: false,
      date,
      amount: Math.floor(total / count) + (i < total % count ? 1 : 0),
    };
  });
}

export function calculateFlatTotalPaise(
  principalPaise: number,
  annualInterestPercent: number,
  installmentCount: number,
  frequency: ScheduleFrequency = "monthly",
): number {
  if (
    !Number.isSafeInteger(principalPaise) ||
    principalPaise <= 0 ||
    annualInterestPercent < 0 ||
    installmentCount < 1
  ) {
    throw new Error("Invalid principal, rate, or tenure");
  }
  const years =
    frequency === "weekly"
      ? (installmentCount * 7) / 365
      : frequency === "every_8_days"
        ? (installmentCount * 8) / 365
        : installmentCount / 12;
  const interest = Math.round(
    principalPaise * (annualInterestPercent / 100) * years,
  );
  return principalPaise + interest;
}

/**
 * Computes 1-day (configurable) retry grace and daily late penalty in paise.
 */
export function computeInstallmentPenalty(
  dueDate: string,
  paid: boolean,
  asOfDate: string,
  graceDays = 1,
  dailyPenaltyPaise = 25000,
): PenaltyStatus {
  if (paid) {
    return { daysPastDue: 0, inGrace: false, penaltyDays: 0, penaltyPaise: 0 };
  }
  const daysPastDue = diffDaysUtc(asOfDate, dueDate);
  if (daysPastDue <= 0) {
    return { daysPastDue: 0, inGrace: false, penaltyDays: 0, penaltyPaise: 0 };
  }
  if (daysPastDue <= graceDays) {
    return {
      daysPastDue,
      inGrace: true,
      penaltyDays: 0,
      penaltyPaise: 0,
    };
  }
  const penaltyDays = daysPastDue - graceDays;
  return {
    daysPastDue,
    inGrace: false,
    penaltyDays,
    penaltyPaise: penaltyDays * Math.max(0, dailyPenaltyPaise),
  };
}

/**
 * Checks whether a borrower's address or village matches any restricted Red-Zone area.
 */
export function findMatchingRedZones(
  addressText: string,
  restrictedAreas: string[],
): string[] {
  const normalizedAddress = addressText.trim().toLowerCase();
  if (!normalizedAddress) return [];
  return restrictedAreas
    .map((area) => area.trim())
    .filter((area) => area.length >= 2 && normalizedAddress.includes(area.toLowerCase()));
}
