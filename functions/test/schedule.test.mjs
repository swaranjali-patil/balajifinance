import assert from "node:assert/strict";
import {
  buildEmiSchedule,
  calculateFlatTotalPaise,
  classifyInstallmentReminder,
  computeInstallmentPenalty,
  findMatchingRedZones,
} from "../lib/shared/schedule.js";
import {
  evaluateLoanDelinquency,
  evaluateLoanReminders,
} from "../lib/jobs/collectionsAutomation.js";

const rows = buildEmiSchedule(10001, 3, "2028-01-31");
assert.equal(
  rows.reduce((sum, row) => sum + row.amount, 0),
  10001,
);
assert.equal(rows[1].date, "2028-02-29");
assert.equal(rows[2].date, "2028-03-31");
assert.throws(() => buildEmiSchedule(3, 0, ""));

const weekly = buildEmiSchedule(2500000, 10, "2027-01-02", "weekly");
assert.equal(weekly.length, 10);
assert.equal(weekly[0].amount, 250000);
assert.equal(weekly[1].date, "2027-01-09");

assert.equal(calculateFlatTotalPaise(1000000, 12, 6), 1060000);

const penalty = computeInstallmentPenalty("2027-01-14", false, "2027-01-17", 1, 25000);
assert.equal(penalty.penaltyPaise, 50000);

assert.deepEqual(
  findMatchingRedZones("Near Ahilya Nagar road", ["Sanjay Nagar", "Ahilya Nagar"]),
  ["Ahilya Nagar"],
);

const delinquency = evaluateLoanDelinquency(
  "L100",
  {
    uid: "u1",
    graceDays: 1,
    dailyPenaltyPaise: 25000,
    rows: [
      { paid: false, date: "2027-01-01", amount: 250000 },
      { paid: false, date: "2027-01-08", amount: 250000 },
      { paid: false, date: "2027-01-09", amount: 250000 },
    ],
  },
  new Set(["L100_0_paid"]),
  "2027-01-10",
);
assert.equal(delinquency.graceCount, 1);
assert.equal(delinquency.overdueCount, 1);
assert.equal(delinquency.totalPenaltyPaise, 25000);

// 2-days-before daily reminder vs 24h overdue + penalty classification
assert.equal(classifyInstallmentReminder("2027-01-20", false, "2027-01-17")?.stage, undefined);
assert.equal(classifyInstallmentReminder("2027-01-19", false, "2027-01-17")?.stage, "pre_due");
assert.equal(classifyInstallmentReminder("2027-01-18", false, "2027-01-17")?.daysUntilDue, 1);
assert.equal(classifyInstallmentReminder("2027-01-17", false, "2027-01-17")?.stage, "pre_due");
assert.equal(classifyInstallmentReminder("2027-01-17", true, "2027-01-17"), null);
const overdue24h = classifyInstallmentReminder("2027-01-15", false, "2027-01-17", 1, 25000);
assert.equal(overdue24h?.stage, "overdue_penalty");
assert.equal(overdue24h?.penalty.penaltyPaise, 25000);

const reminderEval = evaluateLoanReminders(
  "L200",
  {
    status: "active",
    graceDays: 1,
    dailyPenaltyPaise: 5000,
    rows: [
      { paid: false, date: "2027-01-15", amount: 50000 },
      { paid: false, date: "2027-01-19", amount: 50000 },
      { paid: true, date: "2027-01-18", amount: 50000 },
    ],
  },
  new Set(),
  "2027-01-17",
);
assert.equal(reminderEval.preDueRows.length, 1);
assert.equal(reminderEval.preDueRows[0].daysUntilDue, 2);
assert.equal(reminderEval.overdueRows.length, 1);
assert.equal(reminderEval.overdueRows[0].penaltyPaise, 5000);

console.log("Cloud Functions schedule tests passed");
