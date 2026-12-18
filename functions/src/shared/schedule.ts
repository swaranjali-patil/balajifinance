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
  return Math.floor(
    (Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86400000,
  );
}

export type ReminderStage = "pre_due" | "overdue_penalty";

export interface InstallmentReminderMatch {
  stage: ReminderStage;
  daysUntilDue: number;
  penalty: PenaltyStatus;
}

/**
 * Classifies an unpaid installment into:
 * - "pre_due": 2 days before, 1 day before, or on the due date (daily reminder)
 * - "overdue_penalty": 24+ hours past due date (grace ending / late penalty active)
 */
export function classifyInstallmentReminder(
  dueDate: string,
  paid: boolean,
  asOfDate: string,
  graceDays = 1,
  dailyPenaltyPaise = 25000,
): InstallmentReminderMatch | null {
  if (paid || !/^20\d\d-\d\d-\d\d$/.test(dueDate)) return null;
  const daysUntilDue = diffDaysUtc(dueDate, asOfDate);
  const penalty = computeInstallmentPenalty(
    dueDate,
    paid,
    asOfDate,
    graceDays,
    dailyPenaltyPaise,
  );

  if (daysUntilDue >= 0 && daysUntilDue <= 2) {
    return { stage: "pre_due", daysUntilDue, penalty };
  }
  if (penalty.daysPastDue >= 1) {
    return { stage: "overdue_penalty", daysUntilDue, penalty };
  }
  return null;
}

export function buildEmiSchedule(
  totalPaise: number,
  count: number,
  startDate: string,
  frequency: ScheduleFrequency = "monthly",
): ScheduledRow[] {
  if (
    !Number.isSafeInteger(totalPaise) ||
    totalPaise < count ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 60 ||
    !/^20\d\d-\d\d-\d\d$/.test(startDate)
  ) {
    throw new Error("Check amount, term and date");
  }

  const [year, month, day] = startDate.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    let date: string;
    if (frequency === "weekly") {
      date = addDaysUtc(startDate, i * 7);
    } else if (frequency === "every_8_days") {
      date = addDaysUtc(startDate, i * 8);
    } else {
      const lastDay = new Date(Date.UTC(year, month + i, 0)).getUTCDate();
      date = new Date(Date.UTC(year, month - 1 + i, Math.min(day, lastDay)))
        .toISOString()
        .slice(0, 10);
    }
    return {
      paid: false,
      date,
      amount: Math.floor(totalPaise / count) + (i < totalPaise % count ? 1 : 0),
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
    return { daysPastDue, inGrace: true, penaltyDays: 0, penaltyPaise: 0 };
  }
  const penaltyDays = daysPastDue - graceDays;
  return {
    daysPastDue,
    inGrace: false,
    penaltyDays,
    penaltyPaise: penaltyDays * Math.max(0, dailyPenaltyPaise),
  };
}

export function findMatchingRedZones(
  addressText: string,
  restrictedAreas: string[],
): string[] {
  const normalizedAddress = addressText.trim().toLowerCase();
  if (!normalizedAddress) return [];
  return restrictedAreas
    .map((area) => area.trim())
    .filter(
      (area) => area.length >= 2 && normalizedAddress.includes(area.toLowerCase()),
    );
}
