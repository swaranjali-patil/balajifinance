import 'package:cloud_firestore/cloud_firestore.dart';
import '../core/utils/formatters.dart';

class CustomerReferenceContact {
  final String name;
  final String phone;
  final String relation;

  const CustomerReferenceContact({
    required this.name,
    required this.phone,
    required this.relation,
  });

  Map<String, dynamic> toMap() => {
    'name': name.trim(),
    'phone': phone.trim(),
    'relation': relation.trim(),
  };

  factory CustomerReferenceContact.fromMap(Map<String, dynamic> map) {
    return CustomerReferenceContact(
      name: (map['name'] as String?) ?? '',
      phone: (map['phone'] as String?) ?? '',
      relation: (map['relation'] as String?) ?? '',
    );
  }
}

class CustomerProfile {
  final String uid;
  final String name;
  final String phone;
  final String registrationId;
  final String address;
  final String village;
  final String aadhaarMasked;
  final String pan;
  final String kycStatus;
  final String? kycRemarks;
  final bool accountFrozen;
  final String freezeReason;
  final String autoPayStatus;
  final Map<String, String> kycDocs;
  final List<CustomerReferenceContact> references;

  const CustomerProfile({
    required this.uid,
    required this.name,
    required this.phone,
    this.registrationId = '',
    this.address = '',
    this.village = '',
    this.aadhaarMasked = '',
    this.pan = '',
    this.kycStatus = 'pending',
    this.kycRemarks,
    this.accountFrozen = false,
    this.freezeReason = '',
    this.autoPayStatus = 'pending',
    this.kycDocs = const {},
    this.references = const [],
  });

  bool get isFrozen => accountFrozen || autoPayStatus == 'cancelled';

  factory CustomerProfile.fromMap(String uid, Map<String, dynamic> map) {
    final rawDocs = map['kycDocs'] as Map<String, dynamic>? ?? const {};
    final rawRefs = map['references'] as List<dynamic>? ?? const [];

    return CustomerProfile(
      uid: uid,
      name: (map['name'] as String?) ?? '',
      phone: (map['phone'] as String?) ?? '',
      registrationId: (map['registrationId'] as String?) ?? '',
      address: (map['address'] as String?) ?? '',
      village: (map['village'] as String?) ?? '',
      aadhaarMasked: (map['aadhaarMasked'] as String?) ?? '',
      pan: (map['pan'] as String?) ?? '',
      kycStatus: (map['kycStatus'] as String?) ?? 'pending',
      kycRemarks: map['kycRemarks'] as String?,
      accountFrozen: map['accountFrozen'] == true,
      freezeReason: (map['freezeReason'] as String?) ?? '',
      autoPayStatus: (map['autoPayStatus'] as String?) ?? 'pending',
      kycDocs: {
        for (final entry in rawDocs.entries)
          if (entry.value is String) entry.key: entry.value as String,
      },
      references: [
        for (final item in rawRefs)
          if (item is Map<String, dynamic>)
            CustomerReferenceContact.fromMap(item),
      ],
    );
  }
}

class InstallmentRow {
  final int index;
  final int amountPaise;
  final String dueDate;
  final bool paid;
  final bool bounced;
  final bool inGrace;
  final int penaltyDays;
  final int penaltyPaise;
  final String? paymentMode;
  final String? receiptDetails;
  final String? followUpDeadline;

  const InstallmentRow({
    required this.index,
    required this.amountPaise,
    required this.dueDate,
    required this.paid,
    this.bounced = false,
    this.inGrace = false,
    this.penaltyDays = 0,
    this.penaltyPaise = 0,
    this.paymentMode,
    this.receiptDetails,
    this.followUpDeadline,
  });
}

class LoanSummary {
  final String id;
  final String status;
  final int principalPaise;
  final int disbursedPaise;
  final int feePaise;
  final double interestRateAnnual;
  final String frequency;
  final int graceDays;
  final int dailyPenaltyPaise;
  final String? consentText;
  final bool consentAccepted;
  final String? disbursedAtIso;
  final String? loanPurpose;
  final List<InstallmentRow> rows;

  const LoanSummary({
    required this.id,
    this.status = 'active',
    required this.principalPaise,
    required this.disbursedPaise,
    required this.feePaise,
    required this.interestRateAnnual,
    required this.frequency,
    required this.graceDays,
    required this.dailyPenaltyPaise,
    required this.consentAccepted,
    this.consentText,
    this.disbursedAtIso,
    this.loanPurpose,
    required this.rows,
  });

  int get outstandingPaise => rows.fold<int>(
    0,
    (subtotal, row) => subtotal + (row.paid ? 0 : row.amountPaise),
  );

  int get totalPenaltyPaise =>
      rows.fold<int>(0, (subtotal, row) => subtotal + row.penaltyPaise);

  /// Purely merges raw loan schedule rows with immutable payment/bounce events
  /// and computes 1-day grace & daily late fees without mutating Firestore maps.
  factory LoanSummary.mergeWithEvents({
    required String loanId,
    required Map<String, dynamic> loanData,
    Map<String, Map<String, dynamic>> events = const {},
    String? asOfDateIst,
  }) {
    final rawRows = (loanData['rows'] as List<dynamic>? ?? const []);
    final status = (loanData['status'] as String?) ?? 'active';
    final principalPaise = (loanData['principal'] as num?)?.toInt() ?? 0;
    final disbursedPaise =
        (loanData['disbursedPaise'] as num?)?.toInt() ?? principalPaise;
    final feePaise = (loanData['feePaise'] as num?)?.toInt() ?? 0;
    final interestRateAnnual =
        (loanData['interestRateAnnual'] as num?)?.toDouble() ?? 18.0;
    final frequency = (loanData['frequency'] as String?) ?? 'monthly';
    final graceDays = (loanData['graceDays'] as num?)?.toInt() ?? 1;
    final dailyPenaltyPaise =
        (loanData['dailyPenaltyPaise'] as num?)?.toInt() ?? 25000;
    final consentText = loanData['consentText'] as String?;
    final consentAccepted = (loanData['consentAccepted'] as bool?) ?? false;
    final disbursedAtIso = loanData['disbursedAtIso'] as String?;
    final loanPurpose = loanData['loanPurpose'] as String?;
    final todayIst = asOfDateIst ?? todayIstIso();

    final mergedRows = <InstallmentRow>[];

    for (var i = 0; i < rawRows.length; i++) {
      final rawEntry = rawRows[i];
      if (rawEntry is! Map) continue;
      final raw = Map<String, dynamic>.from(rawEntry);
      final prefix = '${loanId}_${i}_';
      final payment = events['${prefix}paid'];
      final returned = events['${prefix}bounce'];

      final basePaid = (raw['paid'] as bool?) ?? false;
      final isPaid = basePaid || payment != null;
      final isBounced = !isPaid && returned != null;
      final dueDate = (raw['date'] as String?) ?? '';

      final penalty = computeInstallmentPenalty(
        dueDate: dueDate,
        paid: isPaid,
        asOfDateIst: todayIst,
        graceDays: graceDays,
        dailyPenaltyPaise: dailyPenaltyPaise,
      );

      String? receiptDetails;
      final paymentMode = payment?['mode'] as String?;
      if (isPaid) {
        final createdAt = (payment?['created'] as Timestamp?)?.toDate();
        final timeText = createdAt != null
            ? formatDateTimeShort(createdAt)
            : 'Syncing';
        final paidPenalty = (payment?['penaltyPaise'] as num?)?.toInt() ?? 0;
        final modeSuffix = paymentMode != null
            ? '\nMode: ${paymentMode.toUpperCase()}'
            : '';
        final feeSuffix = paidPenalty > 0
            ? '\nLate fee paid: ${formatInr(paidPenalty)}'
            : '';
        receiptDetails = payment != null
            ? 'Receipt ${prefix}paid\n$timeText$modeSuffix$feeSuffix'
            : (raw['receipt'] as String?) ?? 'Paid';
      }

      String? followUpDeadline;
      if (isBounced) {
        final createdAt = (returned['created'] as Timestamp?)?.toDate();
        final hours = (returned['hours'] as num?)?.toInt() ?? 24;
        if (createdAt != null) {
          followUpDeadline =
              'Follow-up ${formatDateTimeShort(createdAt.add(Duration(hours: hours)))}';
        } else {
          followUpDeadline = 'Follow-up pending';
        }
      }

      mergedRows.add(
        InstallmentRow(
          index: i,
          amountPaise: (raw['amount'] as num?)?.toInt() ?? 0,
          dueDate: dueDate,
          paid: isPaid,
          bounced: isBounced,
          inGrace: penalty.inGrace,
          penaltyDays: penalty.penaltyDays,
          penaltyPaise: penalty.penaltyPaise,
          paymentMode: paymentMode,
          receiptDetails: receiptDetails,
          followUpDeadline: followUpDeadline,
        ),
      );
    }

    return LoanSummary(
      id: loanId,
      status: status,
      principalPaise: principalPaise,
      disbursedPaise: disbursedPaise,
      feePaise: feePaise,
      interestRateAnnual: interestRateAnnual,
      frequency: frequency,
      graceDays: graceDays,
      dailyPenaltyPaise: dailyPenaltyPaise,
      consentText: consentText,
      consentAccepted: consentAccepted,
      disbursedAtIso: disbursedAtIso,
      loanPurpose: loanPurpose,
      rows: List.unmodifiable(mergedRows),
    );
  }
}
