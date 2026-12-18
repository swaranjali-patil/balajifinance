import { useEffect, useMemo, useRef, useState } from "react";
import {
  Timestamp,
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  auth,
  createSecondaryStaffAuthUser,
  db,
  quickEkycBaseUrl,
} from "../lib/firebase";
import {
  DEFAULT_COLLECTION_SETTINGS,
  DEFAULT_COMPANY_SETTINGS,
  DEFAULT_RISK_ZONES,
} from "../lib/defaults";
import { eventKey, loanBalancePaise, todayIst } from "../lib/formatters";
import {
  buildQuickEkycGeneratePayload,
  buildQuickEkycSubmitPayload,
  buildSandboxAadhaarResult,
  buildVaultSummary,
  mergeVaultFields,
  parseQuickEkycGenerateResponse,
  parseQuickEkycSubmitResponse,
  validateAadhaar12,
} from "../lib/quickekyc";
import {
  computeInstallmentPenalty,
  daysUntilDue,
  schedule,
  type ScheduleFrequency,
} from "../lib/schedule";
import type {
  AadhaarAutoFillResult,
  AutoPayStatus,
  CollectionSettings,
  CompanySettings,
  Customer,
  CustomerReference,
  EventKind,
  Expense,
  FreezeRequest,
  IntegrationMode,
  IntegrationProvider,
  IntegrationsSettings,
  KycDocuments,
  KycStatus,
  Loan,
  LoanEvent,
  LoanPlanCode,
  LoanStatus,
  PaymentMode,
  PendingFreezeApproval,
  ReminderLog,
  ReminderStage,
  StaffMember,
  StaffRole,
  TelemetryRecord,
} from "../types/domain";

const COLLECTION_QUERY_LIMIT = 2500;

export interface CreateLoanInput {
  customerId: string;
  principalPaise: number;
  totalPaise: number;
  disbursedPaise: number;
  feePaise: number;
  registrationFeePaise: number;
  interestRateAnnual: number;
  termCount: number;
  frequency: ScheduleFrequency;
  firstDueDate: string;
  graceDays: number;
  dailyPenaltyPaise: number;
  consentText: string;
  initialStatus?: LoanStatus;
  planCode?: LoanPlanCode;
  loanPurpose?: string;
  disbursedAtIso?: string;
  payoutReference?: string;
}

export interface OverdueInstallment {
  loan: Loan;
  index: number;
  date: string;
  amount: number;
  inGrace: boolean;
  penaltyDays: number;
  penaltyPaise: number;
}

export interface UpcomingReminderItem {
  loan: Loan;
  index: number;
  date: string;
  daysUntilDue: number;
  amount: number;
}

export function useAdminData(currentRole: StaffRole = "super_admin") {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [rawLoans, setRawLoans] = useState<Loan[]>([]);
  const [events, setEvents] = useState<Record<string, LoanEvent>>({});
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [reminderLogs, setReminderLogs] = useState<Record<string, ReminderLog>>(
    {},
  );
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationsSettings>({});
  const [freezeRequests, setFreezeRequests] = useState<FreezeRequest[]>([]);
  const [telemetryRecords, setTelemetryRecords] = useState<TelemetryRecord[]>([]);
  const [collectionSettings, setCollectionSettings] =
    useState<CollectionSettings>(DEFAULT_COLLECTION_SETTINGS);
  const [riskZones, setRiskZones] = useState<string[]>(DEFAULT_RISK_ZONES);
  const [companySettings, setCompanySettings] = useState<CompanySettings>(
    DEFAULT_COMPANY_SETTINGS,
  );
  const [clockMs, setClockMs] = useState<number>(() => Date.now());
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const walkInSessionsRef = useRef(
    new Map<
      string,
      { aadhaar12: string; aadhaarMasked: string; sandbox: boolean }
    >(),
  );

  useEffect(() => {
    const timer = setInterval(() => setClockMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onError = () =>
      setError("Unable to sync. Check access and network.");

    const unsubCustomers = onSnapshot(
      query(collection(db, "customers"), limit(COLLECTION_QUERY_LIMIT)),
      (snap) =>
        setCustomers(
          snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Customer),
        ),
      onError,
    );
    const unsubLoans = onSnapshot(
      query(collection(db, "loans"), limit(COLLECTION_QUERY_LIMIT)),
      (snap) =>
        setRawLoans(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Loan)),
      onError,
    );
    const unsubEvents = onSnapshot(
      query(collection(db, "events"), limit(COLLECTION_QUERY_LIMIT)),
      (snap) =>
        setEvents(
          Object.fromEntries(
            snap.docs.map((d) => [d.id, d.data() as LoanEvent]),
          ),
        ),
      onError,
    );
    const unsubExpenses = onSnapshot(
      query(collection(db, "expenses"), limit(COLLECTION_QUERY_LIMIT)),
      (snap) =>
        setExpenses(
          snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Expense),
        ),
      onError,
    );
    const unsubReminderLogs = onSnapshot(
      query(collection(db, "reminderLogs"), limit(COLLECTION_QUERY_LIMIT)),
      (snap) =>
        setReminderLogs(
          Object.fromEntries(
            snap.docs.map((d) => [
              d.id,
              { ...(d.data() as Omit<ReminderLog, "id">), id: d.id },
            ]),
          ),
        ),
      () => {},
    );
    const unsubSettings = onSnapshot(
      doc(db, "settings", "collections"),
      (snap) =>
        setCollectionSettings({
          ...DEFAULT_COLLECTION_SETTINGS,
          ...(snap.data() as Partial<CollectionSettings> | undefined),
        }),
      onError,
    );
    const unsubRiskZones = onSnapshot(
      doc(db, "settings", "riskZones"),
      (snap) => {
        const areas = snap.data()?.areas;
        if (Array.isArray(areas)) setRiskZones(areas.map(String));
      },
      onError,
    );
    const unsubCompany = onSnapshot(
      doc(db, "settings", "company"),
      (snap) => {
        if (snap.exists()) {
          setCompanySettings({
            ...DEFAULT_COMPANY_SETTINGS,
            ...(snap.data() as Partial<CompanySettings>),
          });
        }
      },
      onError,
    );
    const unsubTelemetry = onSnapshot(
      collectionGroup(db, "telemetry"),
      (snap) =>
        setTelemetryRecords(
          snap.docs.map((d) => ({
            uid: d.ref.parent.parent?.id ?? d.id,
            ...(d.data() as Omit<TelemetryRecord, "uid">),
          })),
        ),
      () => {},
    );
    const unsubAdmins =
      currentRole === "super_admin"
        ? onSnapshot(
            query(collection(db, "admins"), limit(100)),
            (snap) =>
              setStaffMembers(
                snap.docs.map((d) => ({
                  id: d.id,
                  name: d.data().name,
                  email: d.data().email,
                  role: (d.data().role as StaffRole) ?? "super_admin",
                  active: d.data().active === true,
                })),
              ),
            () => {},
          )
        : () => {};
    const unsubIntegrations =
      currentRole === "super_admin"
        ? onSnapshot(
            doc(db, "settings", "integrations"),
            (snap) => {
              if (snap.exists()) {
                setIntegrations(snap.data() as IntegrationsSettings);
              } else {
                setIntegrations({});
              }
            },
            () => {},
          )
        : onSnapshot(
            doc(db, "privateIntegrations", "aadhaar_kyc"),
            (snap) => {
              if (!snap.exists()) {
                setIntegrations({});
                return;
              }
              const raw = snap.data() as {
                mode?: IntegrationMode;
                apiKey?: string;
                clientId?: string;
                updatedAtIso?: string;
              };
              const mode: IntegrationMode =
                raw.mode === "sandbox" ? "sandbox" : "live";
              const configured =
                mode === "sandbox" ||
                Boolean((raw.apiKey ?? raw.clientId ?? "").trim());
              setIntegrations({
                aadhaar_kyc: {
                  configured,
                  mode,
                  primaryPreview: "",
                  secretPreview: "",
                  webhookConfigured: false,
                  updatedAtIso: String(raw.updatedAtIso ?? ""),
                },
              });
            },
            () => {},
          );

    const unsubFreezeRequests = onSnapshot(
      query(collection(db, "freezeRequests"), limit(COLLECTION_QUERY_LIMIT)),
      (snap) =>
        setFreezeRequests(
          snap.docs.map((d) => {
            const raw = d.data();
            const createdMs =
              typeof raw.created === "number"
                ? raw.created
                : typeof (raw.created as { toMillis?: () => number } | undefined)
                      ?.toMillis === "function"
                  ? (raw.created as { toMillis: () => number }).toMillis()
                  : 0;
            const decidedAtMs =
              typeof raw.decidedAt === "number"
                ? raw.decidedAt
                : typeof (
                      raw.decidedAt as { toMillis?: () => number } | undefined
                    )?.toMillis === "function"
                  ? (raw.decidedAt as { toMillis: () => number }).toMillis()
                  : undefined;
            return {
              id: d.id,
              loanId: String(raw.loanId ?? ""),
              uid: String(raw.uid ?? ""),
              index: Number(raw.index ?? 0),
              amountPaise: Number(raw.amountPaise ?? 0),
              reason: raw.reason ? String(raw.reason) : undefined,
              status:
                (raw.status as FreezeRequest["status"]) ?? "pending",
              created: Number.isFinite(createdMs) ? createdMs : 0,
              by: String(raw.by ?? ""),
              decidedAt: decidedAtMs,
              decidedBy: raw.decidedBy ? String(raw.decidedBy) : undefined,
            };
          }),
        ),
      () => {},
    );

    return () => {
      unsubCustomers();
      unsubLoans();
      unsubEvents();
      unsubExpenses();
      unsubReminderLogs();
      unsubSettings();
      unsubRiskZones();
      unsubCompany();
      unsubTelemetry();
      unsubAdmins();
      unsubIntegrations();
      unsubFreezeRequests();
    };
  }, [currentRole]);

  const loans = useMemo<Loan[]>(
    () =>
      rawLoans.map((loan) => ({
        ...loan,
        rows: loan.rows.map((row, index) => ({
          ...row,
          paid: row.paid || Boolean(events[eventKey(loan.id, index, "paid")]),
        })),
      })),
    [rawLoans, events],
  );

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers],
  );

  const telemetryMap = useMemo(
    () => new Map(telemetryRecords.map((t) => [t.uid, t])),
    [telemetryRecords],
  );

  const history = useMemo(
    () =>
      Object.entries(events).sort(
        (a, b) =>
          (b[1].created?.toMillis() ?? 0) - (a[1].created?.toMillis() ?? 0),
      ),
    [events],
  );

  const pendingBounces = useMemo(
    () =>
      history.filter(
        ([, ev]) =>
          ev.kind === "bounce" && !events[eventKey(ev.loan, ev.index, "paid")],
      ),
    [history, events],
  );

  const todayKey = useMemo(
    () =>
      new Date(clockMs).toLocaleDateString("sv-SE", {
        timeZone: "Asia/Kolkata",
      }),
    [clockMs],
  );

  const overdueInstallments = useMemo<OverdueInstallment[]>(() => {
    const today = todayKey;
    const result: OverdueInstallment[] = [];
    for (const loan of loans) {
      if (
        loan.status === "pending_approval" ||
        loan.status === "approved" ||
        loan.status === "closed"
      ) {
        continue;
      }
      const graceDays = loan.graceDays ?? collectionSettings.graceDays;
      const dailyPenaltyPaise =
        loan.dailyPenaltyPaise ?? collectionSettings.dailyPenaltyPaise;

      loan.rows.forEach((row, index) => {
        const status = computeInstallmentPenalty(
          row.date,
          row.paid,
          today,
          graceDays,
          dailyPenaltyPaise,
        );
        if (status.daysPastDue > 0) {
          result.push({
            loan,
            index,
            date: row.date,
            amount: row.amount,
            inGrace: status.inGrace,
            penaltyDays: status.penaltyDays,
            penaltyPaise: status.penaltyPaise,
          });
        }
      });
    }
    return result.sort((a, b) => a.date.localeCompare(b.date));
  }, [loans, collectionSettings, todayKey]);

  const upcomingReminders = useMemo<UpcomingReminderItem[]>(() => {
    const today = todayKey;
    const result: UpcomingReminderItem[] = [];
    for (const loan of loans) {
      if (
        loan.status === "pending_approval" ||
        loan.status === "approved" ||
        loan.status === "closed"
      ) {
        continue;
      }
      loan.rows.forEach((row, index) => {
        if (row.paid) return;
        const delta = daysUntilDue(row.date, today);
        if (delta >= 0 && delta <= 2) {
          result.push({
            loan,
            index,
            date: row.date,
            daysUntilDue: delta,
            amount: row.amount,
          });
        }
      });
    }
    return result.sort((a, b) => a.date.localeCompare(b.date));
  }, [loans, todayKey]);

  const pendingFreezeApprovals = useMemo<PendingFreezeApproval[]>(() => {
    const loanById = new Map(loans.map((l) => [l.id, l]));
    const requestById = new Map(freezeRequests.map((r) => [r.id, r]));
    const items: PendingFreezeApproval[] = [];

    for (const req of freezeRequests) {
      if (req.status !== "pending") continue;
      const loan = loanById.get(req.loanId);
      if (loan?.rows[req.index]?.paid) continue;
      const customer = customerMap.get(req.uid);
      if (customer?.accountFrozen) continue;
      items.push({
        id: req.id,
        loanId: req.loanId,
        uid: req.uid,
        index: req.index,
        amountPaise: req.amountPaise,
        reason:
          req.reason?.trim() || `EMI #${req.index + 1} bounced / overdue`,
        created: req.created,
        by: req.by,
      });
    }

    for (const [, ev] of pendingBounces) {
      const reqId = `${ev.loan}_${ev.index}`;
      if (requestById.has(reqId)) continue;
      const loan = loanById.get(ev.loan);
      if (loan?.rows[ev.index]?.paid) continue;
      const customer = customerMap.get(ev.uid);
      if (customer?.accountFrozen) continue;
      items.push({
        id: reqId,
        loanId: ev.loan,
        uid: ev.uid,
        index: ev.index,
        amountPaise: ev.amount,
        reason: `EMI #${ev.index + 1} bounced — awaiting freeze permission`,
        created: ev.created ? ev.created.toMillis() : 0,
        by: ev.by,
      });
    }

    return items.sort((a, b) => b.created - a.created);
  }, [freezeRequests, pendingBounces, loans, customerMap]);

  const metrics = useMemo(() => {
    const disbursedLoans = loans.filter(
      (loan) =>
        loan.status !== "pending_approval" && loan.status !== "approved",
    );
    const outstandingPaise = disbursedLoans.reduce(
      (sum, loan) => sum + loanBalancePaise(loan),
      0,
    );
    const activeLoansCount = disbursedLoans.filter(
      (loan) => loanBalancePaise(loan) > 0 && loan.status !== "closed",
    ).length;
    const collectedPaise = history.reduce(
      (sum, [, ev]) =>
        sum + (ev.kind === "paid" ? ev.amount + (ev.penaltyPaise ?? 0) : 0),
      0,
    );
    const totalDisbursedPaise = disbursedLoans.reduce(
      (sum, loan) => sum + (loan.disbursedPaise ?? loan.principal),
      0,
    );
    const totalFeesPaise = disbursedLoans.reduce(
      (sum, loan) =>
        sum + (loan.feePaise ?? 0) + (loan.registrationFeePaise ?? 0),
      0,
    );
    const totalExpensesPaise = expenses.reduce(
      (sum, exp) => sum + exp.amountPaise,
      0,
    );
    const accruedPenaltyPaise = overdueInstallments.reduce(
      (sum, item) => sum + item.penaltyPaise,
      0,
    );
    // disbursedPaise is already net of upfront fees; adding totalFeesPaise again would double-count fees.
    const availableCapitalPaise =
      collectionSettings.capitalPoolPaise -
      totalDisbursedPaise +
      collectedPaise -
      totalExpensesPaise;
    const netProfitPaise =
      collectedPaise - totalDisbursedPaise - totalExpensesPaise;

    const today = todayKey;
    const weekAgo = new Date(clockMs - 6 * 86400000).toLocaleDateString(
      "sv-SE",
      { timeZone: "Asia/Kolkata" },
    );
    const monthPrefix = today.slice(0, 7);

    const sumWindow = (predicate: (isoDate: string) => boolean) => {
      const inflow = history.reduce((sum, [, ev]) => {
        if (ev.kind !== "paid" || !ev.created) return sum;
        const d = ev.created
          .toDate()
          .toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
        return predicate(d)
          ? sum + ev.amount + (ev.penaltyPaise ?? 0)
          : sum;
      }, 0);
      const outflow = expenses.reduce(
        (sum, exp) => (predicate(exp.date) ? sum + exp.amountPaise : sum),
        0,
      );
      return { inflow, outflow, net: inflow - outflow };
    };

    const dailyPnl = sumWindow((d) => d === today);
    const weeklyPnl = sumWindow((d) => d >= weekAgo && d <= today);
    const monthlyPnl = sumWindow((d) => d.startsWith(monthPrefix));

    const pendingKycCount = customers.filter(
      (c) => c.kycStatus === "submitted" || c.kycStatus === "pending",
    ).length;

    return {
      outstandingPaise,
      activeLoansCount,
      collectedPaise,
      totalDisbursedPaise,
      totalFeesPaise,
      totalExpensesPaise,
      accruedPenaltyPaise,
      availableCapitalPaise,
      netProfitPaise,
      dailyPnl,
      weeklyPnl,
      monthlyPnl,
      pendingKycCount,
    };
  }, [
    loans,
    history,
    expenses,
    overdueInstallments,
    collectionSettings.capitalPoolPaise,
    customers,
    todayKey,
    clockMs,
  ]);

  async function runAction(task: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      await task();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function createLoan(input: CreateLoanInput): Promise<boolean> {
    return runAction(async () => {
      if (input.totalPaise < input.principalPaise) {
        throw new Error("Total repayment must cover principal");
      }
      const rows = schedule(
        input.totalPaise,
        input.termCount,
        input.firstDueDate,
        input.frequency,
      );
      await addDoc(collection(db, "loans"), {
        uid: input.customerId,
        principal: input.principalPaise,
        disbursedPaise: input.disbursedPaise,
        feePaise: input.feePaise,
        registrationFeePaise: input.registrationFeePaise,
        interestRateAnnual: input.interestRateAnnual,
        frequency: input.frequency,
        graceDays: input.graceDays,
        dailyPenaltyPaise: input.dailyPenaltyPaise,
        consentText: input.consentText,
        status: input.initialStatus ?? "active",
        ...(input.planCode ? { planCode: input.planCode } : {}),
        ...(input.loanPurpose?.trim()
          ? { loanPurpose: input.loanPurpose.trim() }
          : {}),
        ...(input.disbursedAtIso
          ? { disbursedAtIso: input.disbursedAtIso }
          : {}),
        ...(input.payoutReference?.trim()
          ? { payoutReference: input.payoutReference.trim() }
          : {}),
        rows,
        created: serverTimestamp(),
        by: auth.currentUser!.uid,
      });
    });
  }

  function updateLoanStatus(
    loanId: string,
    status: LoanStatus,
  ): Promise<boolean> {
    return runAction(async () => {
      await updateDoc(doc(db, "loans", loanId), {
        status,
        ...(status === "approved"
          ? {
              approvedBy: auth.currentUser!.uid,
              approvedAt: serverTimestamp(),
            }
          : {}),
        ...(status === "active" || status === "disbursed"
          ? { disbursedAt: serverTimestamp() }
          : {}),
      });
    });
  }

  function recordEvent(
    loan: Loan,
    index: number,
    kind: EventKind,
    options?: {
      mode?: PaymentMode;
      reference?: string;
      penaltyPaise?: number;
    },
  ): Promise<boolean> {
    return runAction(async () => {
      const amount = loan.rows[index].amount;
      const key = eventKey(loan.id, index, kind);
      await setDoc(doc(db, "events", key), {
        loan: loan.id,
        uid: loan.uid,
        index,
        kind,
        amount,
        hours: collectionSettings.hours,
        by: auth.currentUser!.uid,
        created: serverTimestamp(),
        ...(options?.mode ? { mode: options.mode } : {}),
        ...(options?.reference?.trim()
          ? { reference: options.reference.trim() }
          : {}),
        ...(options?.penaltyPaise && options.penaltyPaise > 0
          ? { penaltyPaise: options.penaltyPaise }
          : {}),
      });
      if (kind === "paid") {
        const allSettled = loan.rows.every(
          (r, idx) =>
            idx === index ||
            r.paid ||
            Boolean(events[eventKey(loan.id, idx, "paid")]),
        );
        if (allSettled && loan.status !== "closed") {
          await updateDoc(doc(db, "loans", loan.id), { status: "closed" });
        }
      }
      if (kind === "bounce") {
        const reqId = `${loan.id}_${index}`;
        const reqRef = doc(db, "freezeRequests", reqId);
        const alreadyInMemory = freezeRequests.some((r) => r.id === reqId);
        if (!alreadyInMemory && !(await getDoc(reqRef)).exists()) {
          await setDoc(reqRef, {
            loanId: loan.id,
            uid: loan.uid,
            index,
            amountPaise: amount,
            status: "pending",
            created: serverTimestamp(),
            by: auth.currentUser!.uid,
          });
        }
      }
      setClockMs(Date.now());
    });
  }

  function reviewCustomerKyc(
    customerId: string,
    review: {
      kycStatus: KycStatus;
      kycRemarks: string;
      cibilScore?: number;
      redZoneFlagged: boolean;
    },
  ): Promise<boolean> {
    return runAction(async () => {
      await updateDoc(doc(db, "customers", customerId), {
        kycStatus: review.kycStatus,
        kycRemarks: review.kycRemarks.trim(),
        ...(typeof review.cibilScore === "number"
          ? { cibilScore: review.cibilScore }
          : {}),
        redZoneFlagged: review.redZoneFlagged,
        reviewedBy: auth.currentUser!.uid,
        reviewedAt: serverTimestamp(),
      });
    });
  }

  function editCustomer(
    customerId: string,
    updates: {
      name?: string;
      phone?: string;
      address?: string;
      village?: string;
      caste?: string;
      pan?: string;
      loanPurpose?: string;
      cibilScore?: number;
      livePhoto?: string;
    },
  ): Promise<boolean> {
    return runAction(async () => {
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (updates.name !== undefined) payload.name = updates.name.trim();
      if (updates.phone !== undefined) payload.phone = updates.phone.trim();
      if (updates.address !== undefined) payload.address = updates.address.trim();
      if (updates.village !== undefined) payload.village = updates.village.trim();
      if (updates.caste !== undefined) payload.caste = updates.caste.trim();
      if (updates.pan !== undefined) payload.pan = updates.pan.trim().toUpperCase();
      if (updates.loanPurpose !== undefined) payload.loanPurpose = updates.loanPurpose.trim();
      if (typeof updates.cibilScore === "number") payload.cibilScore = updates.cibilScore;
      if (updates.livePhoto !== undefined) payload["kycDocs.livePhoto"] = updates.livePhoto;
      await updateDoc(doc(db, "customers", customerId), payload);
    });
  }

  function registerWalkInCustomer(input: {
    phoneTenDigits: string;
    name: string;
    address: string;
    village?: string;
    aadhaarMasked: string;
    pan?: string;
    dob?: string;
    gender: string;
    caste?: string;
    loanPurpose: string;
    cibilScore?: number;
    redZoneFlagged: boolean;
    kycStatus: KycStatus;
    kycRemarks: string;
    kycDocs?: KycDocuments;
    references: CustomerReference[];
  }): Promise<boolean> {
    return runAction(async () => {
      const digits = input.phoneTenDigits.replace(/\D/g, "").slice(-10);
      if (!/^[6-9]\d{9}$/.test(digits)) {
        throw new Error("Enter a valid 10-digit Indian mobile number");
      }
      const phone = `+91${digits}`;
      const existing =
        customerMap.get(phone) ?? customers.find((c) => c.phone === phone);
      const docId = existing?.id ?? phone;
      const yyyymm = todayIst().replace(/-/g, "").slice(0, 6);
      const registrationId =
        existing?.registrationId ?? `KGN-${yyyymm}-${digits.slice(-4)}`;
      const cleanPan = (input.pan ?? "").trim().toUpperCase();
      const cleanDob = (input.dob ?? "").trim();
      const cleanCaste = (input.caste ?? "").trim();
      const cleanVillage =
        (input.village ?? "").trim() ||
        input.address
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(-2, -1)[0] ||
        input.address.trim();

      const customerPayload = {
        name: input.name.trim(),
        address: input.address.trim(),
        village: cleanVillage,
        aadhaarMasked: input.aadhaarMasked,
        ...(cleanPan ? { pan: cleanPan } : {}),
        ...(cleanDob ? { dob: cleanDob } : {}),
        gender: input.gender,
        ...(cleanCaste ? { caste: cleanCaste } : {}),
        loanPurpose: input.loanPurpose,
        ...(typeof input.cibilScore === "number"
          ? { cibilScore: input.cibilScore }
          : {}),
        redZoneFlagged: input.redZoneFlagged,
        kycStatus: input.kycStatus,
        kycRemarks: input.kycRemarks.trim(),
        ...(input.kycDocs ? { kycDocs: input.kycDocs } : {}),
        references: input.references,
        reviewedBy: auth.currentUser!.uid,
        reviewedAt: serverTimestamp(),
      };

      if (existing) {
        await updateDoc(doc(db, "customers", docId), customerPayload);
      } else {
        await setDoc(doc(db, "customers", docId), {
          ...customerPayload,
          phone,
          registrationId,
          autoPayStatus: "pending",
          created: serverTimestamp(),
        });
      }
    });
  }

  function updateCustomerFreeze(
    customerId: string,
    options: {
      accountFrozen: boolean;
      freezeReason?: string;
      autoPayStatus?: AutoPayStatus;
    },
  ): Promise<boolean> {
    return runAction(async () => {
      const current = customerMap.get(customerId);
      const resolvedAutoPay: AutoPayStatus | undefined =
        options.autoPayStatus ??
        (options.accountFrozen
          ? "cancelled"
          : (current?.autoPayStatus as string | undefined) === "cancelled" ||
              (current?.autoPayStatus as string | undefined) === "failed"
            ? "active"
            : undefined);
      await updateDoc(doc(db, "customers", customerId), {
        accountFrozen: options.accountFrozen,
        freezeReason: options.accountFrozen
          ? (options.freezeReason?.trim() || "Overdue EMI / Admin freeze")
          : "",
        ...(options.accountFrozen
          ? {
              frozenAt: serverTimestamp(),
              frozenBy: auth.currentUser!.uid,
            }
          : {}),
        ...(resolvedAutoPay ? { autoPayStatus: resolvedAutoPay } : {}),
      });
      const matchingPending = freezeRequests.filter(
        (r) => r.uid === customerId && r.status === "pending",
      );
      await Promise.all(
        matchingPending.map((r) =>
          updateDoc(doc(db, "freezeRequests", r.id), {
            status: options.accountFrozen ? "approved" : "dismissed",
            decidedAt: serverTimestamp(),
            decidedBy: auth.currentUser!.uid,
          }),
        ),
      );
    });
  }

  function decideFreezeRequest(input: {
    id: string;
    loanId: string;
    uid: string;
    index: number;
    amountPaise: number;
    approve: boolean;
    reason?: string;
  }): Promise<boolean> {
    return runAction(async () => {
      const staffUid = auth.currentUser?.uid ?? "staff";
      const exists = freezeRequests.some((r) => r.id === input.id);
      const reqRef = doc(db, "freezeRequests", input.id);
      const nextStatus = input.approve ? "approved" : "dismissed";
      if (exists) {
        await updateDoc(reqRef, {
          status: nextStatus,
          decidedAt: serverTimestamp(),
          decidedBy: staffUid,
        });
      } else {
        await setDoc(reqRef, {
          loanId: input.loanId,
          uid: input.uid,
          index: input.index,
          amountPaise: input.amountPaise,
          ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
          status: nextStatus,
          created: serverTimestamp(),
          by: staffUid,
        });
      }
      if (input.approve) {
        await updateDoc(doc(db, "customers", input.uid), {
          accountFrozen: true,
          freezeReason:
            input.reason?.trim() ||
            `EMI #${input.index + 1} bounced / overdue — mobile frozen by admin`,
          frozenAt: serverTimestamp(),
          frozenBy: staffUid,
          autoPayStatus: "cancelled",
        });
      }
    });
  }

  function addExpense(input: {
    title: string;
    category: string;
    amountPaise: number;
    date: string;
    notes?: string;
  }): Promise<boolean> {
    return runAction(async () => {
      if (input.amountPaise <= 0) {
        throw new Error("Expense amount must be positive");
      }
      await addDoc(collection(db, "expenses"), {
        title: input.title.trim(),
        category: input.category,
        amountPaise: input.amountPaise,
        date: input.date,
        ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
        by: auth.currentUser!.uid,
        created: serverTimestamp(),
      });
    });
  }

  function removeExpense(expenseId: string): Promise<boolean> {
    return runAction(async () => {
      await deleteDoc(doc(db, "expenses", expenseId));
    });
  }

  function markReminderSent(input: {
    loanId: string;
    uid: string;
    index: number;
    stage: ReminderStage;
    templateName: string;
    recipientPhone: string;
  }): Promise<boolean> {
    const dateKey = todayIst();
    const logId = `${input.loanId}_${input.index}_${input.stage}_${dateKey}`;
    if (reminderLogs[logId]) {
      return Promise.resolve(true);
    }
    return runAction(async () => {
      const logRef = doc(db, "reminderLogs", logId);
      if ((await getDoc(logRef)).exists()) return;
      await setDoc(logRef, {
        loanId: input.loanId,
        uid: input.uid,
        index: input.index,
        stage: input.stage,
        dateKey,
        channel: "wa_link",
        templateName: input.templateName,
        recipientPhone: input.recipientPhone,
        deliveryStatus: "sent_via_wa_link",
        created: serverTimestamp(),
        by: auth.currentUser!.uid,
      });
    });
  }

  function updateCollectionSettings(
    next: CollectionSettings,
  ): Promise<boolean> {
    return runAction(async () => {
      if (next.hours < 1 || next.hours > 168) {
        throw new Error("Bounce grace hours must be between 1 and 168");
      }
      await setDoc(doc(db, "settings", "collections"), next);
    });
  }

  function updateRiskZones(areas: string[]): Promise<boolean> {
    return runAction(async () => {
      const cleaned = Array.from(
        new Set(areas.map((a) => a.trim()).filter((a) => a.length >= 2)),
      );
      await setDoc(doc(db, "settings", "riskZones"), { areas: cleaned });
    });
  }

  function updateCompanySettings(next: CompanySettings): Promise<boolean> {
    return runAction(async () => {
      await setDoc(doc(db, "settings", "company"), next);
    });
  }

  function updateStaffAccess(
    memberId: string,
    role: StaffRole,
    active: boolean,
  ): Promise<boolean> {
    return runAction(async () => {
      await updateDoc(doc(db, "admins", memberId), {
        role,
        active,
        updated: serverTimestamp(),
      });
    });
  }

  function provisionStaffMember(input: {
    name: string;
    email: string;
    password: string;
    role: StaffRole;
  }): Promise<boolean> {
    return runAction(async () => {
      if (!auth.currentUser) throw new Error("Staff session expired");
      const newUid = await createSecondaryStaffAuthUser(
        input.email,
        input.password,
      );
      await setDoc(doc(db, "admins", newUid), {
        active: true,
        role: input.role,
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        updated: serverTimestamp(),
      });
    });
  }

  function saveApiIntegration(input: {
    provider: IntegrationProvider;
    mode: IntegrationMode;
    fields: Record<string, string>;
    clear?: boolean;
  }): Promise<boolean> {
    return runAction(async () => {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error("Staff session expired");

      const allowedByProvider: Record<IntegrationProvider, string[]> = {
        aadhaar_kyc: ["apiKey", "clientId", "clientSecret"],
        whatsapp: ["accessToken", "phoneNumberId", "verifyToken", "appSecret"],
      };
      const allowed = allowedByProvider[input.provider];
      const nowIso = new Date().toISOString();
      const privateRef = doc(db, "privateIntegrations", input.provider);
      const prevSnap = await getDoc(privateRef);
      const prevData = prevSnap.exists()
        ? (prevSnap.data() as Record<string, unknown>)
        : {};
      const mergedFields = input.clear
        ? {}
        : mergeVaultFields(prevData, input.fields ?? {}, allowed);

      await setDoc(privateRef, {
        provider: input.provider,
        mode: input.mode,
        ...mergedFields,
        updatedAtIso: nowIso,
        updatedBy: uid,
      });

      const summary = buildVaultSummary(
        input.provider,
        input.mode,
        mergedFields,
        nowIso,
      );
      await setDoc(
        doc(db, "settings", "integrations"),
        { [input.provider]: summary },
        { merge: true },
      );
    });
  }

  async function requestWalkInAadhaarOtp(aadhaarNumber: string): Promise<{
    refId: string;
    aadhaarMasked: string;
    sandbox: boolean;
    message: string;
    preLinkedMobile?: string;
  }> {
    if (!auth.currentUser) throw new Error("Staff session expired");
    const { aadhaar12, masked } = validateAadhaar12(aadhaarNumber);

    let cfg: {
      mode?: IntegrationMode;
      apiKey?: string;
      clientId?: string;
    } = {};
    try {
      const cfgSnap = await getDoc(doc(db, "privateIntegrations", "aadhaar_kyc"));
      if (cfgSnap.exists()) {
        cfg = cfgSnap.data() as {
          mode?: IntegrationMode;
          apiKey?: string;
          clientId?: string;
        };
      }
    } catch {
      throw new Error(
        "Unable to read QuickEKYC settings from Firestore. Update Firestore rules or configure QuickEKYC key below.",
      );
    }
    const mode: IntegrationMode = cfg.mode === "sandbox" ? "sandbox" : "live";

    if (mode === "sandbox") {
      const refId = `sbx_okyc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      walkInSessionsRef.current.set(refId, {
        aadhaar12,
        aadhaarMasked: masked,
        sandbox: true,
      });
      return {
        refId,
        aadhaarMasked: masked,
        sandbox: true,
        message: "Sandbox Aadhaar OTP generated (enter 123456 to auto-fill)",
      };
    }

    const apiKey = String(cfg.apiKey ?? cfg.clientId ?? "").trim();
    const payload = buildQuickEkycGeneratePayload(apiKey, aadhaar12);
    const res = await fetch(`${quickEkycBaseUrl}/api/v1/aadhaar-v2/generate-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        String((json as { message?: string; error?: string }).message ??
          (json as { error?: string }).error ??
          `QuickEKYC request failed (${res.status})`),
      );
    }
    const parsed = parseQuickEkycGenerateResponse(json);
    walkInSessionsRef.current.set(parsed.requestId, {
      aadhaar12,
      aadhaarMasked: masked,
      sandbox: false,
    });
    return {
      refId: parsed.requestId,
      aadhaarMasked: masked,
      sandbox: false,
      message: parsed.message,
      ...(parsed.preLinkedMobile
        ? { preLinkedMobile: parsed.preLinkedMobile }
        : {}),
    };
  }

  async function verifyWalkInAadhaarOtp(
    refId: string,
    otp: string,
  ): Promise<AadhaarAutoFillResult> {
    if (!auth.currentUser) throw new Error("Staff session expired");
    const session = walkInSessionsRef.current.get(refId);
    if (!session) {
      throw new Error("Aadhaar OTP session expired — request a new OTP");
    }

    if (session.sandbox) {
      if (otp.trim() !== "123456") {
        throw new Error("Invalid Sandbox OTP (use 123456)");
      }
      walkInSessionsRef.current.delete(refId);
      return buildSandboxAadhaarResult(session.aadhaar12, riskZones);
    }

    const cfgSnap = await getDoc(doc(db, "privateIntegrations", "aadhaar_kyc"));
    const cfg = cfgSnap.exists()
      ? (cfgSnap.data() as { apiKey?: string; clientId?: string })
      : {};
    const apiKey = String(cfg.apiKey ?? cfg.clientId ?? "").trim();
    const payload = buildQuickEkycSubmitPayload(apiKey, refId, otp);

    const res = await fetch(`${quickEkycBaseUrl}/api/v1/aadhaar-v2/submit-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        String((json as { message?: string; error?: string }).message ??
          (json as { error?: string }).error ??
          `QuickEKYC verify failed (${res.status})`),
      );
    }
    const result = parseQuickEkycSubmitResponse(
      json,
      session.aadhaarMasked,
      riskZones,
    );
    walkInSessionsRef.current.delete(refId);
    return result;
  }

  return {
    customers,
    customerMap,
    telemetryRecords,
    telemetryMap,
    loans,
    events,
    expenses,
    reminderLogs,
    staffMembers,
    integrations,
    freezeRequests,
    pendingFreezeApprovals,
    history,
    pendingBounces,
    overdueInstallments,
    upcomingReminders,
    collectionSettings,
    riskZones,
    companySettings,
    clockMs,
    metrics,
    busy,
    error,
    clearError: () => setError(""),
    createLoan,
    updateLoanStatus,
    recordEvent,
    reviewCustomerKyc,
    editCustomer,
    registerWalkInCustomer,
    updateCustomerFreeze,
    decideFreezeRequest,
    addExpense,
    removeExpense,
    markReminderSent,
    updateCollectionSettings,
    updateRiskZones,
    updateCompanySettings,
    updateStaffAccess,
    provisionStaffMember,
    saveApiIntegration,
    requestWalkInAadhaarOtp,
    verifyWalkInAadhaarOtp,
  };
}
