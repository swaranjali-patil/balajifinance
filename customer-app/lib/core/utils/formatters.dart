String formatInr(int paise) => '₹${(paise / 100).toStringAsFixed(2)}';

String formatDateTimeShort(DateTime dateTime) {
  final local = dateTime.toLocal();
  String two(int value) => value.toString().padLeft(2, '0');
  return '${local.year}-${two(local.month)}-${two(local.day)} '
      '${two(local.hour)}:${two(local.minute)}';
}

String todayIstIso([DateTime? now]) {
  final ist = (now ?? DateTime.now()).toUtc().add(
    const Duration(hours: 5, minutes: 30),
  );
  String two(int v) => v.toString().padLeft(2, '0');
  return '${ist.year}-${two(ist.month)}-${two(ist.day)}';
}

String maskAadhaarInput(String raw) {
  final digits = raw.replaceAll(RegExp(r'\D'), '');
  if (digits.length < 4) return '';
  final last4 = digits.substring(digits.length - 4);
  return 'XXXX-XXXX-$last4';
}

class InstallmentPenalty {
  final int daysPastDue;
  final bool inGrace;
  final int penaltyDays;
  final int penaltyPaise;

  const InstallmentPenalty({
    required this.daysPastDue,
    required this.inGrace,
    required this.penaltyDays,
    required this.penaltyPaise,
  });
}

InstallmentPenalty computeInstallmentPenalty({
  required String dueDate,
  required bool paid,
  required String asOfDateIst,
  int graceDays = 1,
  int dailyPenaltyPaise = 25000,
}) {
  if (paid || dueDate.isEmpty) {
    return const InstallmentPenalty(
      daysPastDue: 0,
      inGrace: false,
      penaltyDays: 0,
      penaltyPaise: 0,
    );
  }
  final due = DateTime.tryParse('${dueDate}T00:00:00Z');
  final asOf = DateTime.tryParse('${asOfDateIst}T00:00:00Z');
  if (due == null || asOf == null) {
    return const InstallmentPenalty(
      daysPastDue: 0,
      inGrace: false,
      penaltyDays: 0,
      penaltyPaise: 0,
    );
  }

  final daysPastDue = asOf.difference(due).inDays;
  if (daysPastDue <= 0) {
    return const InstallmentPenalty(
      daysPastDue: 0,
      inGrace: false,
      penaltyDays: 0,
      penaltyPaise: 0,
    );
  }
  if (daysPastDue <= graceDays) {
    return InstallmentPenalty(
      daysPastDue: daysPastDue,
      inGrace: true,
      penaltyDays: 0,
      penaltyPaise: 0,
    );
  }
  final penaltyDays = daysPastDue - graceDays;
  return InstallmentPenalty(
    daysPastDue: daysPastDue,
    inGrace: false,
    penaltyDays: penaltyDays,
    penaltyPaise: penaltyDays * (dailyPenaltyPaise > 0 ? dailyPenaltyPaise : 0),
  );
}
