import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useAdminData } from "../hooks/useAdminData";
import { auth, db } from "../lib/firebase";
import { I18nProvider } from "../lib/i18n";
import { LoginPage } from "../features/auth/LoginPage";
import { CollectionsPage } from "../features/collections/CollectionsPage";
import { CustomersPage } from "../features/customers/CustomersPage";
import { NewCustomerPage } from "../features/customers/NewCustomerPage";
import { OverviewPage } from "../features/dashboard/OverviewPage";
import { LoanDetailModal } from "../features/loans/LoanDetailModal";
import { LoansPage } from "../features/loans/LoansPage";
import { NewLoanModal } from "../features/loans/NewLoanModal";
import { MonitoringPage } from "../features/monitoring/MonitoringPage";
import { ReportsPage } from "../features/reports/ReportsPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import type { Loan, StaffRole } from "../types/domain";
import { Shell } from "./Shell";
import { useNavRoute } from "./routes";

function AdminWorkspace({
  currentUserId,
  currentRole,
  onLeave,
}: {
  currentUserId: string;
  currentRole: StaffRole;
  onLeave: () => void;
}) {
  const [route, navigate] = useNavRoute();
  const [modal, setModal] = useState<
    { kind: "new" } | { kind: "loan"; id: string } | null
  >(null);

  const data = useAdminData(currentRole);

  const activeLoan: Loan | undefined =
    modal?.kind === "loan"
      ? data.loans.find((l) => l.id === modal.id)
      : undefined;

  function openLoan(loan: Loan) {
    data.clearError();
    setModal({ kind: "loan", id: loan.id });
  }

  return (
    <Shell
      route={route}
      currentRole={currentRole}
      canCreateLoan={data.customers.length > 0}
      collectionsBadge={
        data.pendingBounces.length + data.overdueInstallments.length
      }
      error={modal ? "" : data.error}
      pendingFreezeApprovals={data.pendingFreezeApprovals}
      customerMap={data.customerMap}
      freezeBusy={data.busy}
      onDecideFreeze={data.decideFreezeRequest}
      onNavigate={navigate}
      onNewLoan={() => {
        data.clearError();
        setModal({ kind: "new" });
      }}
      onLeave={onLeave}
    >
      {route === "overview" && (
        <OverviewPage
          customerCount={data.customers.length}
          activeLoansCount={data.metrics.activeLoansCount}
          totalLoansCount={data.loans.length}
          outstandingPaise={data.metrics.outstandingPaise}
          collectedPaise={data.metrics.collectedPaise}
          capitalPoolPaise={data.collectionSettings.capitalPoolPaise}
          availableCapitalPaise={data.metrics.availableCapitalPaise}
          totalDisbursedPaise={data.metrics.totalDisbursedPaise}
          totalExpensesPaise={data.metrics.totalExpensesPaise}
          netProfitPaise={data.metrics.netProfitPaise}
          overdueCount={data.overdueInstallments.length}
          openBouncesCount={data.pendingBounces.length}
          pendingKycCount={data.metrics.pendingKycCount}
          recentEvents={data.history}
          customerMap={data.customerMap}
          onNavigate={navigate}
        />
      )}

      {route === "customers" && (
        <CustomersPage
          customers={data.customers}
          loans={data.loans}
          telemetryMap={data.telemetryMap}
          companySettings={data.companySettings}
          riskZones={data.riskZones}
          busy={data.busy}
          onOpenNewCustomer={() => {
            data.clearError();
            navigate("customer-new");
          }}
          onReviewKyc={data.reviewCustomerKyc}
          onEditCustomer={data.editCustomer}
          onToggleFreeze={data.updateCustomerFreeze}
          onInspectLoan={openLoan}
        />
      )}

      {route === "customer-new" && (
        <NewCustomerPage
          currentRole={currentRole}
          integrations={data.integrations}
          riskZones={data.riskZones}
          busy={data.busy}
          onBack={() => navigate("customers")}
          onSaved={() => navigate("customers")}
          onSaveApiIntegration={data.saveApiIntegration}
          onRequestAadhaarOtp={data.requestWalkInAadhaarOtp}
          onVerifyAadhaarOtp={data.verifyWalkInAadhaarOtp}
          onRegisterWalkIn={data.registerWalkInCustomer}
        />
      )}

      {route === "loans" && (
        <LoansPage
          customers={data.customers}
          customerMap={data.customerMap}
          loans={data.loans}
          onInspectLoan={openLoan}
        />
      )}

      {route === "collections" && (
        <CollectionsPage
          pendingBounces={data.pendingBounces}
          overdueInstallments={data.overdueInstallments}
          upcomingReminders={data.upcomingReminders}
          reminderLogs={data.reminderLogs}
          events={data.events}
          clockMs={data.clockMs}
          customerMap={data.customerMap}
          loans={data.loans}
          defaultDailyPenaltyPaise={data.collectionSettings.dailyPenaltyPaise}
          companyPhone={data.companySettings.phone}
          busy={data.busy}
          onMarkReminderSent={data.markReminderSent}
          onToggleFreeze={data.updateCustomerFreeze}
          onInspectLoan={openLoan}
        />
      )}

      {route === "monitoring" && (
        <MonitoringPage
          customerMap={data.customerMap}
          records={data.telemetryRecords}
        />
      )}

      {route === "reports" && (
        <ReportsPage
          collectedPaise={data.metrics.collectedPaise}
          totalDisbursedPaise={data.metrics.totalDisbursedPaise}
          totalFeesPaise={data.metrics.totalFeesPaise}
          totalExpensesPaise={data.metrics.totalExpensesPaise}
          availableCapitalPaise={data.metrics.availableCapitalPaise}
          dailyPnl={data.metrics.dailyPnl}
          weeklyPnl={data.metrics.weeklyPnl}
          monthlyPnl={data.metrics.monthlyPnl}
          history={data.history}
          expenses={data.expenses}
          events={data.events}
          clockMs={data.clockMs}
          customerMap={data.customerMap}
          loans={data.loans}
          busy={data.busy}
          onAddExpense={data.addExpense}
          onRemoveExpense={data.removeExpense}
          onInspectLoan={openLoan}
        />
      )}

      {route === "settings" && (
        <SettingsPage
          currentUserId={currentUserId}
          currentRole={currentRole}
          collectionSettings={data.collectionSettings}
          riskZones={data.riskZones}
          companySettings={data.companySettings}
          staffMembers={data.staffMembers}
          integrations={data.integrations}
          busy={data.busy}
          onSaveCollectionSettings={data.updateCollectionSettings}
          onSaveRiskZones={data.updateRiskZones}
          onSaveCompanySettings={data.updateCompanySettings}
          onUpdateStaffAccess={data.updateStaffAccess}
          onProvisionStaffMember={data.provisionStaffMember}
          onSaveApiIntegration={data.saveApiIntegration}
        />
      )}

      {modal?.kind === "new" ? (
        <NewLoanModal
          customers={data.customers}
          collectionSettings={data.collectionSettings}
          companySettings={data.companySettings}
          riskZones={data.riskZones}
          busy={data.busy}
          error={data.error}
          onCreate={data.createLoan}
          onClose={() => {
            data.clearError();
            setModal(null);
          }}
        />
      ) : null}

      {activeLoan ? (
        <LoanDetailModal
          loan={activeLoan}
          customer={data.customerMap.get(activeLoan.uid)}
          customerName={
            data.customerMap.get(activeLoan.uid)?.name ?? activeLoan.uid
          }
          companySettings={data.companySettings}
          defaultGraceDays={data.collectionSettings.graceDays}
          defaultDailyPenaltyPaise={data.collectionSettings.dailyPenaltyPaise}
          events={data.events}
          busy={data.busy}
          error={data.error}
          onUpdateLoanStatus={data.updateLoanStatus}
          onRecordEvent={data.recordEvent}
          onClose={() => {
            data.clearError();
            setModal(null);
          }}
        />
      ) : null}
    </Shell>
  );
}

function AppContent() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [allowed, setAllowed] = useState(false);
  const [role, setRole] = useState<StaffRole>("super_admin");

  useEffect(
    () =>
      onAuthStateChanged(auth, (nextUser) => {
        setAllowed(false);
        setRole("super_admin");
        setUser(nextUser);
      }),
    [],
  );

  useEffect(() => {
    if (!user) return;
    return onSnapshot(
      doc(db, "admins", user.uid),
      (snap) => {
        const data = snap.data();
        setAllowed(data?.active === true);
        setRole((data?.role as StaffRole) ?? "super_admin");
      },
      () => setAllowed(false),
    );
  }, [user]);

  if (user && allowed) {
    return (
      <AdminWorkspace
        key={user.uid}
        currentUserId={user.uid}
        currentRole={role}
        onLeave={() => void signOut(auth)}
      />
    );
  }

  return <LoginPage user={user} />;
}

export function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  );
}
