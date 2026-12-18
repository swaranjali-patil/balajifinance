import 'package:flutter/material.dart';
import 'package:printing/printing.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/utils/pdf_generator.dart';
import '../../models/loan_models.dart';

class LoanCard extends StatefulWidget {
  final LoanSummary summary;
  final String borrowerName;
  final String borrowerPhone;
  final Future<void> Function()? onAcceptConsent;
  final Future<void> Function(InstallmentRow row)? onPayInstallment;
  final Future<void> Function(List<InstallmentRow> unpaidRows)?
      onPayFullSettlement;

  const LoanCard({
    super.key,
    required this.summary,
    this.borrowerName = 'Customer',
    this.borrowerPhone = '',
    this.onAcceptConsent,
    this.onPayInstallment,
    this.onPayFullSettlement,
  });

  /// Convenience constructor from raw map data for tests and previews.
  factory LoanCard.fromMap(
    Map<String, dynamic> loan, {
    Key? key,
    String loanId = 'preview',
    String? asOfDateIst,
    Future<void> Function(InstallmentRow row)? onPayInstallment,
    Future<void> Function(List<InstallmentRow> unpaidRows)?
        onPayFullSettlement,
  }) {
    return LoanCard(
      key: key,
      summary: LoanSummary.mergeWithEvents(
        loanId: loanId,
        loanData: loan,
        asOfDateIst: asOfDateIst,
      ),
      onPayInstallment: onPayInstallment,
      onPayFullSettlement: onPayFullSettlement,
    );
  }

  @override
  State<LoanCard> createState() => _LoanCardState();
}

class _LoanCardState extends State<LoanCard> {
  int _tabIndex = 0; // 0 = Repayment method, 1 = Repayment record
  bool _selectFullSettlement = false;

  LoanSummary get summary => widget.summary;

  String _shortDate(String isoDate) {
    final parts = isoDate.split('-');
    if (parts.length != 3) return isoDate;
    return '${parts[2]}/${parts[1]}';
  }

  void _showConsentDialog(BuildContext context) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Loan Consent & Terms'),
        content: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'Sanctioned: ${formatInr(summary.principalPaise)}\n'
                'Net Disbursed: ${formatInr(summary.disbursedPaise)}\n'
                'Schedule: ${summary.frequency.replaceAll("_", " ")} (${summary.rows.length} EMIs)\n'
                'Statutory Interest: ${summary.interestRateAnnual.toStringAsFixed(1)}% p.a.\n'
                'Grace Period: ${summary.graceDays} day(s) · Late Fee: ${formatInr(summary.dailyPenaltyPaise)}/day',
                style: const TextStyle(fontSize: 13, height: 1.4),
              ),
              const SizedBox(height: 12),
              Text(
                summary.consentText ??
                    'I confirm that I am voluntarily availing this loan on the agreed schedule and accept the late payment terms.',
                style: const TextStyle(fontSize: 13),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () async {
              try {
                final bytes = await buildLoanAgreementPdfBytes(
                  summary,
                  borrowerName: widget.borrowerName,
                  borrowerPhone: widget.borrowerPhone,
                );
                await Printing.sharePdf(
                  bytes: bytes,
                  filename: 'loan-agreement-${summary.id}.pdf',
                );
              } catch (_) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Unable to generate PDF on this device.'),
                    ),
                  );
                }
              }
            },
            child: const Text('Download PDF'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
          if (!summary.consentAccepted && widget.onAcceptConsent != null)
            FilledButton(
              onPressed: () async {
                Navigator.pop(ctx);
                await widget.onAcceptConsent!();
              },
              child: const Text('I Agree & Sign'),
            ),
        ],
      ),
    );
  }

  void _showReceiptDialog(BuildContext context, InstallmentRow row) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Payment record'),
        content: SelectableText(
          '${formatInr(row.amountPaise)}\nDue ${row.dueDate}\n${row.receiptDetails ?? "Paid"}',
        ),
        actions: [
          TextButton(
            onPressed: () async {
              try {
                final bytes = await buildPaymentReceiptPdfBytes(
                  summary,
                  row,
                  borrowerName: widget.borrowerName,
                  borrowerPhone: widget.borrowerPhone,
                );
                await Printing.sharePdf(
                  bytes: bytes,
                  filename: 'receipt-${summary.id}-emi-${row.index + 1}.pdf',
                );
              } catch (_) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Unable to generate PDF receipt.'),
                    ),
                  );
                }
              }
            },
            child: const Text('Download PDF'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Widget _buildInstallmentTile(BuildContext context, InstallmentRow row) {
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
      title: Text(
        row.penaltyPaise > 0
            ? '${formatInr(row.amountPaise)} + ${formatInr(row.penaltyPaise)} late fee'
            : formatInr(row.amountPaise),
        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
      ),
      subtitle: Text(
        row.followUpDeadline != null
            ? 'Due ${row.dueDate} • ${row.followUpDeadline}'
            : row.inGrace
            ? 'Due ${row.dueDate} • Grace day (pay today to avoid ${formatInr(summary.dailyPenaltyPaise)}/day fee)'
            : row.penaltyDays > 0
            ? 'Due ${row.dueDate} • Overdue by ${row.penaltyDays} day(s) after grace'
            : row.paid
            ? 'Due ${row.dueDate} • Tap for receipt'
            : 'Due ${row.dueDate}',
        style: const TextStyle(fontSize: 12),
      ),
      trailing: row.paid
          ? const Text(
              'Paid',
              style: TextStyle(fontWeight: FontWeight.w700, color: Colors.teal),
            )
          : Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  row.bounced
                      ? 'Returned'
                      : row.inGrace
                      ? 'Grace'
                      : row.penaltyDays > 0
                      ? 'Overdue'
                      : 'Pending',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 12,
                    color: row.penaltyDays > 0
                        ? Colors.red
                        : (row.bounced || row.inGrace)
                        ? AppTheme.accentOrangeDark
                        : Colors.blueGrey,
                  ),
                ),
                if (_isPayableLoan && widget.onPayInstallment != null) ...[
                  const SizedBox(width: 8),
                  FilledButton(
                    onPressed: () => widget.onPayInstallment!(row),
                    style: FilledButton.styleFrom(
                      backgroundColor: AppTheme.accentOrange,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 6,
                      ),
                      minimumSize: Size.zero,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    child: const Text('Pay'),
                  ),
                ],
              ],
            ),
      onTap: row.paid ? () => _showReceiptDialog(context, row) : null,
    );
  }

  Widget _buildTipRow(String numText, String body) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 20,
          height: 20,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: const Color(0xFFE88D82)),
            color: Colors.white,
          ),
          child: Text(
            numText,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.bold,
              color: Color(0xFFD65B4A),
            ),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            body,
            style: const TextStyle(
              fontSize: 12,
              height: 1.35,
              color: Color(0xFF475569),
            ),
          ),
        ),
      ],
    );
  }

  bool get _isPayableLoan =>
      summary.status == 'active' || summary.status == 'disbursed';

  @override
  Widget build(BuildContext context) {
    final unpaidRows = [
      for (final row in summary.rows)
        if (!row.paid) row,
    ];
    final nextRow = unpaidRows.isNotEmpty ? unpaidRows.first : null;
    final nextPayablePaise = nextRow == null
        ? 0
        : nextRow.amountPaise + nextRow.penaltyPaise;
    final totalPayablePaise = summary.outstandingPaise + summary.totalPenaltyPaise;
    final effectivePayPaise = _selectFullSettlement
        ? totalPayablePaise
        : nextPayablePaise;

    String statusPill = 'All EMIs Settled';
    Color statusColor = Colors.teal;
    if (summary.status == 'pending_approval') {
      statusPill = 'Pending Approval';
      statusColor = Colors.amber.shade800;
    } else if (summary.status == 'approved') {
      statusPill = 'Approved · Awaiting Disbursal';
      statusColor = Colors.blueGrey;
    } else if (summary.status == 'closed') {
      statusPill = 'Loan Closed · Settled';
      statusColor = Colors.teal;
    } else if (nextRow != null) {
      if (nextRow.penaltyDays > 0) {
        statusPill = '${nextRow.penaltyDays} days past due';
        statusColor = AppTheme.accentOrange;
      } else if (nextRow.bounced) {
        statusPill = 'EMI returned · retry';
        statusColor = Colors.deepOrange;
      } else if (nextRow.inGrace) {
        statusPill = 'Grace day · pay today';
        statusColor = Colors.amber.shade800;
      } else {
        statusPill = 'Active · On track';
        statusColor = const Color(0xFF0D9488);
      }
    }

    return Card(
      clipBehavior: Clip.antiAlias,
      margin: const EdgeInsets.only(bottom: 16),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: Color(0xFFDCE3EE)),
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Navy-Emerald Wealth Fintech Hero Card
            Container(
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    AppTheme.navyDark,
                    Color(0xFF0D334D),
                    Color(0xFF064E3B),
                  ],
                ),
              ),
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Flexible(
                      child: Text(
                        nextRow != null ? 'Due amount' : 'Loan completed',
                        style: const TextStyle(
                          color: Colors.white70,
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withAlpha(30),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Text(
                          'Outstanding  ${formatInr(summary.outstandingPaise)}',
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Expanded(
                      child: Row(
                        children: [
                          Flexible(
                            child: Text(
                              formatInr(
                                totalPayablePaise > 0
                                    ? nextPayablePaise
                                    : summary.principalPaise,
                              ),
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 28,
                                fontWeight: FontWeight.w800,
                                letterSpacing: -0.5,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Container(
                            padding: const EdgeInsets.all(4),
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(
                                color: Colors.white70,
                                width: 1.5,
                              ),
                            ),
                            child: const Icon(
                              Icons.arrow_forward,
                              size: 16,
                              color: Colors.white,
                            ),
                          ),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.white.withAlpha(24),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: const Icon(
                        Icons.payments_rounded,
                        color: Color(0xFF6EE7B7),
                        size: 32,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 10,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      nextRow != null
                          ? 'Repayment date: ${_shortDate(nextRow.dueDate)}'
                          : 'Principal: ${formatInr(summary.principalPaise)}',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: statusColor,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(
                        statusPill,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
                if (summary.disbursedAtIso != null &&
                    summary.disbursedAtIso!.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(
                    'Disbursed: ${summary.disbursedAtIso} · ${summary.frequency.replaceAll("_", " ")}',
                    style: const TextStyle(color: Colors.white70, fontSize: 11),
                  ),
                ],
              ],
            ),
          ),

          // Tab Switcher: Repayment method | Repayment record
          Container(
            color: Colors.white,
            child: Row(
              children: [
                Expanded(
                  child: InkWell(
                    onTap: () => setState(() => _tabIndex = 0),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        border: Border(
                          bottom: BorderSide(
                            color: _tabIndex == 0
                                ? AppTheme.navyDark
                                : const Color(0xFFE2E8F0),
                            width: _tabIndex == 0 ? 2.5 : 1,
                          ),
                        ),
                      ),
                      child: Text(
                        'Repayment method',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: _tabIndex == 0
                              ? FontWeight.w700
                              : FontWeight.w500,
                          color: _tabIndex == 0
                              ? AppTheme.navyDark
                              : const Color(0xFF64748B),
                        ),
                      ),
                    ),
                  ),
                ),
                Expanded(
                  child: InkWell(
                    onTap: () => setState(() => _tabIndex = 1),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        border: Border(
                          bottom: BorderSide(
                            color: _tabIndex == 1
                                ? AppTheme.navyDark
                                : const Color(0xFFE2E8F0),
                            width: _tabIndex == 1 ? 2.5 : 1,
                          ),
                        ),
                      ),
                      child: Text(
                        'Repayment record (${summary.rows.where((r) => r.paid).length}/${summary.rows.length})',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: _tabIndex == 1
                              ? FontWeight.w700
                              : FontWeight.w500,
                          color: _tabIndex == 1
                              ? AppTheme.navyDark
                              : const Color(0xFF64748B),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),

          if (_tabIndex == 0) ...[
            if (nextRow != null) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
                child: Column(
                  children: [
                    // Primary Featured Orange Settlement/EMI Banner
                    InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: () =>
                          setState(() => _selectFullSettlement = false),
                      child: Row(
                        children: [
                          Icon(
                            !_selectFullSettlement
                                ? Icons.radio_button_checked
                                : Icons.radio_button_off,
                            color: AppTheme.navyDark,
                            size: 22,
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 10,
                              ),
                              decoration: BoxDecoration(
                                gradient: LinearGradient(
                                  colors: !_selectFullSettlement
                                      ? const [
                                          AppTheme.accentOrange,
                                          Color(0xFFFF8533),
                                        ]
                                      : const [
                                          Color(0xFF64748B),
                                          Color(0xFF475569),
                                        ],
                                ),
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: Column(
                                children: [
                                  Text(
                                    unpaidRows.length == 1
                                        ? 'Full settlement'
                                        : 'Next EMI #${nextRow.index + 1}',
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 13,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    formatInr(nextPayablePaise),
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 21,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (unpaidRows.length > 1) ...[
                      const SizedBox(height: 8),
                      InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () =>
                            setState(() => _selectFullSettlement = true),
                        child: Row(
                          children: [
                            Icon(
                              _selectFullSettlement
                                  ? Icons.radio_button_checked
                                  : Icons.radio_button_off,
                              color: AppTheme.navyDark,
                              size: 22,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 10,
                                ),
                                decoration: BoxDecoration(
                                  color: _selectFullSettlement
                                      ? AppTheme.accentOrange
                                      : const Color(0xFFF8FAFC),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(
                                    color: _selectFullSettlement
                                        ? AppTheme.accentOrange
                                        : const Color(0xFFE2E8F0),
                                  ),
                                ),
                                child: Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceBetween,
                                  children: [
                                    Expanded(
                                      child: Text(
                                        'Full settlement (${unpaidRows.length} EMIs)',
                                        style: TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w600,
                                          color: _selectFullSettlement
                                              ? Colors.white
                                              : AppTheme.navyDark,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Text(
                                      formatInr(totalPayablePaise),
                                      style: TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w800,
                                        color: _selectFullSettlement
                                            ? Colors.white
                                            : AppTheme.navyDark,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),

              // Active / Overdue Installments Summary (for instant actions & visibility)
              const Divider(height: 8),
              for (final row in unpaidRows.take(3))
                _buildInstallmentTile(context, row),

              // Consent + Agreement bar
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      summary.consentAccepted
                          ? 'Consent signed'
                          : 'Consent pending signature',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: summary.consentAccepted
                            ? Colors.teal
                            : Colors.deepOrange,
                      ),
                    ),
                    TextButton(
                      style: TextButton.styleFrom(
                        visualDensity: VisualDensity.compact,
                      ),
                      onPressed: () => _showConsentDialog(context),
                      child: Text(
                        summary.consentAccepted
                            ? 'View Agreement'
                            : 'Review & Sign Consent',
                      ),
                    ),
                  ],
                ),
              ),

              // Numbered Customer Guidance Box (warm peach tint like reference)
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 2, 14, 10),
                child: Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppTheme.warmTipBg,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Column(
                    children: [
                      _buildTipRow(
                        '1',
                        'If not repaid: Pay on or before due date to avoid ${formatInr(summary.dailyPenaltyPaise)}/day late fee.',
                      ),
                      const SizedBox(height: 8),
                      _buildTipRow(
                        '2',
                        'Updates automatically after UPI/Branch payment. If paid & still pending, contact KGN & Balaji Finance.',
                      ),
                    ],
                  ),
                ),
              ),

              // Sticky Bottom Payment Action Strip
              Container(
                decoration: const BoxDecoration(
                  color: Colors.white,
                  border: Border(top: BorderSide(color: Color(0xFFE2E8F0))),
                ),
                child: IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 10,
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Text(
                                'Amount to be paid',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: AppTheme.accentOrangeDark,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              Text(
                                formatInr(effectivePayPaise),
                                style: const TextStyle(
                                  fontSize: 20,
                                  fontWeight: FontWeight.w800,
                                  color: AppTheme.accentOrange,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      InkWell(
                        onTap: !_isPayableLoan
                            ? null
                            : _selectFullSettlement &&
                                  unpaidRows.length > 1 &&
                                  widget.onPayFullSettlement != null
                            ? () => widget.onPayFullSettlement!(unpaidRows)
                            : widget.onPayInstallment != null
                            ? () => widget.onPayInstallment!(nextRow)
                            : null,
                        child: Container(
                          color: _isPayableLoan
                              ? AppTheme.accentOrange
                              : Colors.blueGrey.shade300,
                          padding: const EdgeInsets.symmetric(horizontal: 22),
                          alignment: Alignment.center,
                          child: Text(
                            !_isPayableLoan
                                ? (summary.status == 'pending_approval'
                                      ? 'Pending Approval'
                                      : 'Awaiting Disbursal')
                                : _selectFullSettlement ||
                                      unpaidRows.length == 1
                                ? 'Full repayment'
                                : 'Pay Next EMI',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ] else ...[
              const Padding(
                padding: EdgeInsets.all(20),
                child: Row(
                  children: [
                    Icon(Icons.check_circle, color: Colors.teal, size: 22),
                    SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'All EMIs on this loan are paid. Thank you for timely repayment!',
                        style: TextStyle(
                          fontWeight: FontWeight.w600,
                          color: Colors.teal,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ] else ...[
            // Tab 1: Complete 10-EMI Passbook & Receipts
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    summary.consentAccepted
                        ? 'Consent signed'
                        : 'Consent pending signature',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: summary.consentAccepted
                          ? Colors.teal
                          : Colors.deepOrange,
                    ),
                  ),
                  TextButton(
                    onPressed: () => _showConsentDialog(context),
                    child: Text(
                      summary.consentAccepted
                          ? 'View Agreement'
                          : 'Review & Sign Consent',
                    ),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            for (final row in summary.rows) _buildInstallmentTile(context, row),
          ],
          ],
        ),
      ),
    );
  }
}
