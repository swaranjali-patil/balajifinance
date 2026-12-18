import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/utils/formatters.dart';
import '../../models/loan_models.dart';
import '../../repositories/customer_repository.dart';
import 'loan_card.dart';

class LoanStatementSection extends StatefulWidget {
  final QueryDocumentSnapshot<Map<String, dynamic>> loanDoc;
  final String uid;
  final String borrowerName;
  final String borrowerPhone;
  final CustomerRepository repository;

  const LoanStatementSection({
    super.key,
    required this.loanDoc,
    required this.uid,
    this.borrowerName = 'Customer',
    this.borrowerPhone = '',
    required this.repository,
  });

  @override
  State<LoanStatementSection> createState() => _LoanStatementSectionState();
}

class _LoanStatementSectionState extends State<LoanStatementSection> {
  late Stream<QuerySnapshot<Map<String, dynamic>>> _eventsStream;

  @override
  void initState() {
    super.initState();
    _eventsStream = widget.repository.watchLoanEvents(
      uid: widget.uid,
      loanId: widget.loanDoc.id,
    );
  }

  @override
  void didUpdateWidget(covariant LoanStatementSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.uid != widget.uid ||
        oldWidget.loanDoc.id != widget.loanDoc.id) {
      _eventsStream = widget.repository.watchLoanEvents(
        uid: widget.uid,
        loanId: widget.loanDoc.id,
      );
    }
  }

  Future<void> _showDirectPaySheet({
    required List<InstallmentRow> rows,
    required bool fullSettlement,
  }) async {
    if (rows.isEmpty) return;
    final installmentSum = rows.fold<int>(0, (acc, r) => acc + r.amountPaise);
    final penaltySum = rows.fold<int>(0, (acc, r) => acc + r.penaltyPaise);
    final totalPaise = installmentSum + penaltySum;
    final refText = fullSettlement && rows.length > 1
        ? '${widget.loanDoc.id}-FULL'
        : '${widget.loanDoc.id}-EMI${rows.first.index + 1}';
    final title = fullSettlement && rows.length > 1
        ? 'Full Loan Settlement (${rows.length} EMIs)'
        : 'Pay EMI #${rows.first.index + 1}';

    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              fullSettlement && rows.length > 1
                  ? 'Remaining EMIs (${rows.length}): ${formatInr(installmentSum)}'
                  : 'Installment: ${formatInr(installmentSum)}',
            ),
            if (penaltySum > 0) Text('Late fee: ${formatInr(penaltySum)}'),
            const Divider(),
            Text(
              'Total Payable: ${formatInr(totalPaise)}',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
            const SizedBox(height: 10),
            Text(
              'Ref ID: $refText',
              style: const TextStyle(fontSize: 12, color: Colors.blueGrey),
            ),
            const SizedBox(height: 8),
            const Text(
              'Pay via UPI / Cash at KGN & Balaji Finance using the Ref ID above. Your dashboard updates automatically once verified by staff.',
              style: TextStyle(fontSize: 12),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: refText));
              if (ctx.mounted) {
                ScaffoldMessenger.of(ctx).showSnackBar(
                  const SnackBar(content: Text('Loan Ref copied')),
                );
              }
            },
            child: const Text('Copy Ref'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Done'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _eventsStream,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const Text('Unable to sync payment history.');
        }
        if (!snapshot.hasData) return const LinearProgressIndicator();

        final events = {
          for (final doc in snapshot.data!.docs) doc.id: doc.data(),
        };
        final summary = LoanSummary.mergeWithEvents(
          loanId: widget.loanDoc.id,
          loanData: widget.loanDoc.data(),
          events: events,
        );
        return LoanCard(
          summary: summary,
          borrowerName: widget.borrowerName,
          borrowerPhone: widget.borrowerPhone,
          onPayInstallment: (row) =>
              _showDirectPaySheet(rows: [row], fullSettlement: false),
          onPayFullSettlement: (rows) =>
              _showDirectPaySheet(rows: rows, fullSettlement: true),
          onAcceptConsent: () async {
            try {
              await widget.repository.acceptLoanConsent(widget.loanDoc.id);
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Loan consent signed')),
                );
              }
            } catch (_) {
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Could not record consent')),
                );
              }
            }
          },
        );
      },
    );
  }
}
