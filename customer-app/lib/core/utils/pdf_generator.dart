import 'dart:typed_data';
import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import '../../models/loan_models.dart';
import 'formatters.dart';

String _pdfSafeInr(int paise) => 'Rs. ${(paise / 100).toStringAsFixed(2)}';

/// Normalizes strings for PDF Helvetica Type1 encoding so Unicode symbols like
/// `₹` or Devanagari scripts never throw `PdfException`.
String _pdfSafeText(String input) {
  final replaced = input
      .replaceAll('₹', 'Rs. ')
      .replaceAll('—', '-')
      .replaceAll('–', '-')
      .replaceAll('’', "'")
      .replaceAll('‘', "'")
      .replaceAll('“', '"')
      .replaceAll('”', '"');
  final buf = StringBuffer();
  for (final code in replaced.runes) {
    if (code == 0x0A || code == 0x0D || (code >= 0x20 && code <= 0xFF)) {
      buf.writeCharCode(code);
    } else {
      buf.write('?');
    }
  }
  return buf.toString();
}

Future<pw.MemoryImage?> _loadProfileCrest() async {
  try {
    final data = await rootBundle.load('assets/images/profile_logo.png');
    return pw.MemoryImage(data.buffer.asUint8List());
  } catch (_) {
    return null;
  }
}

Future<Uint8List> buildLoanAgreementPdfBytes(
  LoanSummary loan, {
  String borrowerName = 'Customer',
  String borrowerPhone = '',
}) async {
  final doc = pw.Document();
  final crest = await _loadProfileCrest();
  final annualInterest = ((loan.principalPaise * loan.interestRateAnnual) / 100)
      .round();

  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.all(28),
      build: (context) => [
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.center,
          children: [
            if (crest != null)
              pw.Container(
                width: 48,
                height: 48,
                margin: const pw.EdgeInsets.only(right: 12),
                child: pw.Image(crest, fit: pw.BoxFit.contain),
              ),
            pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text(
                  'KGN & BALAJI FINANCE',
                  style: pw.TextStyle(
                    fontSize: 18,
                    fontWeight: pw.FontWeight.bold,
                  ),
                ),
                pw.Text(
                  'Loan Consent Agreement & Repayment Schedule',
                  style: const pw.TextStyle(fontSize: 11),
                ),
              ],
            ),
          ],
        ),
        pw.Divider(height: 20),
        pw.Text(
          _pdfSafeText('Borrower: $borrowerName  $borrowerPhone'),
        ),
        pw.Text(_pdfSafeText('Loan ID: ${loan.id}')),
        pw.Text(
          _pdfSafeText('Status: ${loan.status.replaceAll("_", " ").toUpperCase()}'),
        ),
        pw.SizedBox(height: 8),
        pw.Text('Sanctioned Principal: ${_pdfSafeInr(loan.principalPaise)}'),
        pw.Text('Net Disbursed: ${_pdfSafeInr(loan.disbursedPaise)}'),
        pw.Text(
          'Schedule: ${loan.frequency.replaceAll("_", " ")} (${loan.rows.length} installments)',
        ),
        pw.Text(
          'Statutory Rate: ${loan.interestRateAnnual.toStringAsFixed(1)}% p.a. (${_pdfSafeInr(annualInterest)}/yr)',
        ),
        pw.Text(
          'Grace Period: ${loan.graceDays} day(s) | Late Fee: ${_pdfSafeInr(loan.dailyPenaltyPaise)}/day',
        ),
        pw.SizedBox(height: 12),
        pw.Container(
          padding: const pw.EdgeInsets.all(10),
          decoration: pw.BoxDecoration(
            border: pw.Border.all(color: PdfColors.grey400),
          ),
          child: pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Text(
                'Consent & Terms',
                style: pw.TextStyle(fontWeight: pw.FontWeight.bold),
              ),
              pw.SizedBox(height: 4),
              pw.Text(
                _pdfSafeText(
                  loan.consentText ??
                      'I confirm that I am voluntarily availing this loan on the agreed schedule and accept the grace period and late fee policy.',
                ),
                style: const pw.TextStyle(fontSize: 10),
              ),
              pw.SizedBox(height: 6),
              pw.Text(
                loan.consentAccepted
                    ? 'Digital Consent Status: ACCEPTED & SIGNED IN APP'
                    : 'Digital Consent Status: PENDING SIGNATURE',
                style: pw.TextStyle(
                  fontSize: 10,
                  fontWeight: pw.FontWeight.bold,
                ),
              ),
            ],
          ),
        ),
        pw.SizedBox(height: 14),
        pw.TableHelper.fromTextArray(
          headers: const ['EMI #', 'Due Date', 'Amount', 'Status'],
          data: [
            for (final r in loan.rows)
              [
                '#${r.index + 1}',
                r.dueDate,
                _pdfSafeInr(r.amountPaise),
                r.paid ? 'Paid' : 'Pending',
              ],
          ],
        ),
      ],
    ),
  );

  return doc.save();
}

Future<Uint8List> buildPaymentReceiptPdfBytes(
  LoanSummary loan,
  InstallmentRow row, {
  String borrowerName = 'Customer',
  String borrowerPhone = '',
}) async {
  final doc = pw.Document();
  final crest = await _loadProfileCrest();

  doc.addPage(
    pw.Page(
      pageFormat: PdfPageFormat.a5,
      margin: const pw.EdgeInsets.all(24),
      build: (context) => pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Row(
            children: [
              if (crest != null)
                pw.Container(
                  width: 40,
                  height: 40,
                  margin: const pw.EdgeInsets.only(right: 10),
                  child: pw.Image(crest, fit: pw.BoxFit.contain),
                ),
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'KGN & BALAJI FINANCE',
                    style: pw.TextStyle(
                      fontSize: 15,
                      fontWeight: pw.FontWeight.bold,
                    ),
                  ),
                  pw.Text(
                    'EMI Payment Receipt',
                    style: const pw.TextStyle(fontSize: 10),
                  ),
                ],
              ),
            ],
          ),
          pw.Divider(height: 18),
          pw.Text(_pdfSafeText('Borrower: $borrowerName  $borrowerPhone')),
          pw.Text(_pdfSafeText('Loan ID: ${loan.id}')),
          pw.Text('Installment: #${row.index + 1} (Due ${row.dueDate})'),
          pw.SizedBox(height: 8),
          pw.Text(
            'Amount Paid: ${_pdfSafeInr(row.amountPaise)}',
            style: pw.TextStyle(fontSize: 14, fontWeight: pw.FontWeight.bold),
          ),
          if (row.paymentMode != null)
            pw.Text(_pdfSafeText('Mode: ${row.paymentMode!.toUpperCase()}')),
          if (row.receiptDetails != null)
            pw.Text(_pdfSafeText(row.receiptDetails!)),
          pw.SizedBox(height: 12),
          pw.Text(
            'Remaining Loan Balance: ${_pdfSafeInr(loan.outstandingPaise)}',
          ),
          pw.Spacer(),
          pw.Text(
            'Generated on ${todayIstIso()} (IST)',
            style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700),
          ),
        ],
      ),
    ),
  );

  return doc.save();
}
