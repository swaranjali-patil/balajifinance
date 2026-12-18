import 'dart:async';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kgnbalajifinance/core/utils/formatters.dart';
import 'package:kgnbalajifinance/core/utils/pdf_generator.dart';
import 'package:kgnbalajifinance/features/account/account_screen.dart';
import 'package:kgnbalajifinance/features/auth/login_screen.dart';
import 'package:kgnbalajifinance/features/loans/loan_card.dart';
import 'package:kgnbalajifinance/models/loan_models.dart';
import 'package:kgnbalajifinance/repositories/customer_repository.dart';
import 'package:kgnbalajifinance/repositories/device_lock_repository.dart';
import 'package:kgnbalajifinance/repositories/device_permission_repository.dart';
import 'package:kgnbalajifinance/repositories/otp_auth_repository.dart';

class _FakeOtpRepo extends OtpAuthRepository {
  String? sentPhone;
  String? verifiedOtp;

  _FakeOtpRepo() : super(doveBaseUrl: 'http://localhost');

  @override
  Future<int> sendOtp(String mobileTenDigits) async {
    sentPhone = mobileTenDigits;
    return 120;
  }

  @override
  Future<void> verifyOtp({
    required String mobileTenDigits,
    required String otp,
  }) async {
    verifiedOtp = otp;
  }
}

class _FakeCustomerRepo extends CustomerRepository {
  final CustomerProfile? profile;
  DevicePermissionsPayload? syncedPayload;
  bool? syncedDeviceOwnerActive;
  bool? syncedDeviceAdminActive;

  _FakeCustomerRepo(this.profile);

  @override
  Stream<CustomerProfile?> watchCustomerProfile(String uid) =>
      Stream.value(profile);

  @override
  Stream<QuerySnapshot<Map<String, dynamic>>> watchLoans(String uid) =>
      const Stream.empty();

  @override
  Future<void> recordHeartbeat(String uid) async {}

  @override
  Future<StreamSubscription<String>?> registerFcmToken(String uid) async =>
      null;

  @override
  Future<void> syncConsentedTelemetry({
    required String uid,
    required DevicePermissionsPayload payload,
  }) async {
    syncedPayload = payload;
  }

  @override
  Future<void> syncDeviceLockStatus({
    required String uid,
    required bool deviceOwnerActive,
    bool deviceAdminActive = false,
  }) async {
    syncedDeviceOwnerActive = deviceOwnerActive;
    syncedDeviceAdminActive = deviceAdminActive;
  }
}

class _FakeDeviceLockRepo extends DeviceLockRepository {
  final bool deviceOwnerActive;
  bool adminActive;
  final List<bool> appliedFreezeCalls = <bool>[];

  _FakeDeviceLockRepo({
    this.deviceOwnerActive = false,
    this.adminActive = false,
  });

  @override
  Future<DeviceLockStatus> getStatus() async => DeviceLockStatus(
    deviceOwnerActive: deviceOwnerActive,
    adminActive: adminActive,
  );

  @override
  Future<DeviceLockStatus> requestDeviceAdminApproval() async {
    adminActive = true;
    return DeviceLockStatus(
      deviceOwnerActive: deviceOwnerActive,
      adminActive: true,
    );
  }

  @override
  Future<DeviceLockStatus> applyFreeze(bool frozen) async {
    appliedFreezeCalls.add(frozen);
    return DeviceLockStatus(
      deviceOwnerActive: deviceOwnerActive,
      adminActive: adminActive,
      wholePhoneLocked: deviceOwnerActive && frozen,
    );
  }
}

class _FakePermissionRepo extends DevicePermissionRepository {
  final bool initialAllGranted;
  final List<String> startedTrackingUids = [];
  final List<bool> batteryPromptFlags = [];
  int stopCount = 0;

  _FakePermissionRepo({this.initialAllGranted = false});

  @override
  Future<bool> startBackgroundTracking({
    required String uid,
    bool requestBatteryExemption = false,
  }) async {
    startedTrackingUids.add(uid);
    batteryPromptFlags.add(requestBatteryExemption);
    return true;
  }

  @override
  Future<void> stopBackgroundTracking() async {
    stopCount++;
  }

  @override
  Future<DevicePermissionsPayload> checkStatus() async =>
      DevicePermissionsPayload(
        locationGranted: initialAllGranted,
        backgroundLocationGranted: initialAllGranted,
        contactsGranted: initialAllGranted,
      );

  @override
  Future<DevicePermissionsPayload> requestAndCollect() async =>
      DevicePermissionsPayload(
        locationGranted: true,
        backgroundLocationGranted: initialAllGranted,
        contactsGranted: true,
        latitude: 16.8524,
        longitude: 74.5815,
        contactPhones: const ['9876500001'],
        contactCount: 1,
      );

  @override
  Future<DevicePermissionsPayload> requestBackgroundLocation() async =>
      const DevicePermissionsPayload(
        locationGranted: true,
        backgroundLocationGranted: true,
        contactsGranted: true,
      );
}

void main() {
  testWidgets('Balance excludes paid EMIs', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: LoanCard.fromMap(
            const {
              'principal': 20000,
              'rows': [
                {'paid': true, 'date': '2027-01-01', 'amount': 10500},
                {'paid': false, 'date': '2027-02-01', 'amount': 10501},
              ],
            },
            asOfDateIst: '2027-01-10',
          ),
        ),
      ),
    );
    expect(find.text('Outstanding  ₹105.01'), findsOneWidget);
  });

  testWidgets('Bounce event surfaces follow-up deadline without mutating input', (
    tester,
  ) async {
    final originalLoan = <String, dynamic>{
      'principal': 20000,
      'rows': [
        {'paid': false, 'date': '2027-01-01', 'amount': 10500},
      ],
    };

    final summary = LoanSummary.mergeWithEvents(
      loanId: 'L1',
      loanData: originalLoan,
      asOfDateIst: '2027-01-01',
      events: {
        'L1_0_bounce': {
          'hours': 24,
          'created': Timestamp.fromDate(DateTime.utc(2027, 1, 2, 10, 0)),
        },
      },
    );

    expect((originalLoan['rows'] as List).first['bounce'], isNull);
    expect(summary.rows.first.bounced, isTrue);
    expect(summary.rows.first.followUpDeadline, startsWith('Follow-up '));

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: LoanCard(summary: summary)),
      ),
    );

    expect(find.text('Returned'), findsOneWidget);
    expect(find.textContaining('Follow-up'), findsOneWidget);
  });

  testWidgets('1-day grace and Rs 250/day late fee render accurately', (
    tester,
  ) async {
    expect(maskAadhaarInput('1234 5678 9012'), 'XXXX-XXXX-9012');

    final summary = LoanSummary.mergeWithEvents(
      loanId: 'W25K',
      asOfDateIst: '2027-01-17',
      loanData: const {
        'principal': 2500000,
        'frequency': 'weekly',
        'graceDays': 1,
        'dailyPenaltyPaise': 25000,
        'rows': [
          {'paid': false, 'date': '2027-01-14', 'amount': 250000},
          {'paid': false, 'date': '2027-01-16', 'amount': 250000},
        ],
      },
    );

    expect(summary.rows[0].penaltyDays, 2);
    expect(summary.rows[0].penaltyPaise, 50000);
    expect(summary.rows[1].inGrace, isTrue);
    expect(summary.totalPenaltyPaise, 50000);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ListView(children: [LoanCard(summary: summary)]),
        ),
      ),
    );

    expect(find.textContaining('₹2500.00 + ₹500.00 late fee'), findsOneWidget);
    expect(find.text('Grace'), findsOneWidget);
    expect(find.text('Overdue'), findsOneWidget);
  });

  testWidgets('Pay button triggers callback for unpaid EMIs', (tester) async {
    InstallmentRow? tappedRow;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: LoanCard.fromMap(
            const {
              'principal': 2500000,
              'rows': [
                {'paid': false, 'date': '2027-02-01', 'amount': 250000},
              ],
            },
            asOfDateIst: '2027-01-20',
            onPayInstallment: (row) async {
              tappedRow = row;
            },
          ),
        ),
      ),
    );

    expect(find.text('Pay'), findsOneWidget);
    await tester.tap(find.text('Pay'));
    await tester.pump();
    expect(tappedRow?.index, 0);
    expect(tappedRow?.amountPaise, 250000);
  });

  test('PDF generator produces valid agreement and receipt PDFs', () async {
    final summary = LoanSummary.mergeWithEvents(
      loanId: 'PDF1',
      asOfDateIst: '2027-01-10',
      loanData: const {
        'principal': 2500000,
        'disbursedPaise': 2350000,
        'frequency': 'weekly',
        'rows': [
          {'paid': true, 'date': '2027-01-01', 'amount': 250000},
          {'paid': false, 'date': '2027-01-08', 'amount': 250000},
        ],
      },
    );

    final agreementPdf = await buildLoanAgreementPdfBytes(
      summary,
      borrowerName: 'Asha Rao',
    );
    expect(agreementPdf.length, greaterThan(500));
    expect(String.fromCharCodes(agreementPdf.take(5)), '%PDF-');

    final receiptPdf = await buildPaymentReceiptPdfBytes(
      summary,
      summary.rows.first,
      borrowerName: 'Asha Rao',
    );
    expect(receiptPdf.length, greaterThan(500));
    expect(String.fromCharCodes(receiptPdf.take(5)), '%PDF-');
  });

  testWidgets('LoginScreen validates mobile, sends OTP, and verifies code', (
    tester,
  ) async {
    final fakeRepo = _FakeOtpRepo();

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ListView(children: [LoginScreen(authRepository: fakeRepo)]),
        ),
      ),
    );

    await tester.enterText(find.byType(TextField).first, '12345');
    await tester.tap(find.text('Send OTP'));
    await tester.pump();
    expect(find.text('Enter a valid 10-digit mobile number'), findsOneWidget);

    await tester.enterText(find.byType(TextField).first, '9876543210');
    await tester.tap(find.text('Send OTP'));
    await tester.pumpAndSettle();

    expect(fakeRepo.sentPhone, '9876543210');
    expect(find.text('Verify OTP'), findsOneWidget);
    expect(find.textContaining('Resend in'), findsOneWidget);

    await tester.enterText(find.byType(TextField).last, '482910');
    await tester.tap(find.text('Verify OTP'));
    await tester.pump();

    expect(fakeRepo.verifiedOtp, '482910');
  });

  test('OtpAuthRepository sends Dove SMS and verifies OTP directly', () async {
    final prevOverrides = HttpOverrides.current;
    HttpOverrides.global = null;
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    Uri? capturedUri;

    server.listen((req) {
      capturedUri = req.uri;
      req.response
        ..statusCode = 200
        ..write('success: message queued')
        ..close();
    });

    try {
      final repo = OtpAuthRepository(
        doveBaseUrl: 'http://127.0.0.1:${server.port}/submitsms.jsp',
        username: 'Experts',
        authKey: 'TEST_KEY',
        senderId: 'EXTSKL',
        accUsage: '1',
      );
      final cooldown = await repo.sendOtp('9876543210');
      expect(cooldown, 60);
      expect(capturedUri?.queryParameters['user'], 'Experts');
      expect(capturedUri?.queryParameters['senderid'], 'EXTSKL');
      expect(capturedUri?.query, contains('mobile=+919876543210'));

      final msg = Uri.decodeComponent(
        capturedUri?.queryParameters['message'] ?? '',
      );
      final match = RegExp(r'\b(\d{6})\b').firstMatch(msg);
      expect(match, isNotNull);
      final sentOtp = match!.group(1)!;

      await expectLater(
        repo.verifyOtp(
          mobileTenDigits: '9876543210',
          otp: sentOtp == '000000' ? '111111' : '000000',
        ),
        throwsA(isA<OtpAuthException>()),
      );

      await repo.verifyOtp(mobileTenDigits: '9876543210', otp: sentOtp);
      expect(repo.currentSession?.uid, '+919876543210');
      expect(repo.currentSession?.phoneNumber, '+919876543210');
    } finally {
      await server.close(force: true);
      HttpOverrides.global = prevOverrides;
    }
  });

  testWidgets(
    'AccountScreen requests consented Location/Contacts and locks when frozen',
    (tester) async {
      final fakeCustRepo = _FakeCustomerRepo(
        const CustomerProfile(
          uid: '+919876543210',
          name: 'Ramesh Patil',
          phone: '+919876543210',
          registrationId: 'KGN-202612-3210',
          kycStatus: 'verified',
          autoPayStatus: 'active',
        ),
      );
      final fakePermRepo = _FakePermissionRepo();
      final fakeLockRepo = _FakeDeviceLockRepo();

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListView(
              children: [
                AccountScreen(
                  session: const CustomerSession(
                    uid: '+919876543210',
                    phoneNumber: '+919876543210',
                  ),
                  repository: fakeCustRepo,
                  permissionRepository: fakePermRepo,
                  deviceLockRepository: fakeLockRepo,
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Mandatory permission gate blocks dashboard until Always-On Location, Contacts & Lock Shield are approved
      expect(
        find.text('Location & Contacts Permission Required'),
        findsOneWidget,
      );
      expect(find.text('Hello, Ramesh Patil'), findsNothing);

      await tester.tap(find.text('Allow Location & Contacts'));
      await tester.pumpAndSettle();

      expect(
        find.text('Location & Contacts verification active'),
        findsOneWidget,
      );
      expect(find.text('Hello, Ramesh Patil'), findsOneWidget);
      expect(fakeCustRepo.syncedPayload?.contactCount, 1);
      expect(fakeCustRepo.syncedPayload?.backgroundLocationGranted, true);
      expect(fakeCustRepo.syncedDeviceAdminActive, true);

      final frozenRepo = _FakeCustomerRepo(
        const CustomerProfile(
          uid: '+919876543210',
          name: 'Ramesh Patil',
          phone: '+919876543210',
          kycStatus: 'verified',
          accountFrozen: true,
          freezeReason: 'Overdue 8-day EMI bounced',
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListView(
              children: [
                AccountScreen(
                  session: const CustomerSession(
                    uid: '+919876543210',
                    phoneNumber: '+919876543210',
                  ),
                  repository: frozenRepo,
                  permissionRepository: fakePermRepo,
                  deviceLockRepository: fakeLockRepo,
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Mobile Access Frozen'), findsOneWidget);
      expect(find.text('Overdue 8-day EMI bounced'), findsOneWidget);
    },
  );

  testWidgets(
    'LoanCard switches Repayment method and record tabs and AccountScreen shows 25k/5k plans before onboarding',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListView(
              children: [
                LoanCard.fromMap(const {
                  'principal': 2500000,
                  'rows': [
                    {'paid': true, 'date': '2027-01-01', 'amount': 250000},
                    {'paid': false, 'date': '2027-01-09', 'amount': 250000},
                  ],
                }, asOfDateIst: '2027-01-05'),
              ],
            ),
          ),
        ),
      );

      expect(find.text('Repayment method'), findsOneWidget);
      expect(find.text('Amount to be paid'), findsOneWidget);
      expect(find.text('Full settlement'), findsOneWidget);

      await tester.tap(find.textContaining('Repayment record'));
      await tester.pumpAndSettle();
      expect(find.text('Paid'), findsOneWidget);

      // Onboarding showcase renders both ₹25,000 and ₹5,000 fast cash plans
      final nullProfileRepo = _FakeCustomerRepo(null);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListView(
              children: [
                AccountScreen(
                  session: const CustomerSession(
                    uid: '+919876543210',
                    phoneNumber: '+919876543210',
                  ),
                  repository: nullProfileRepo,
                  permissionRepository: _FakePermissionRepo(
                    initialAllGranted: true,
                  ),
                  deviceLockRepository: _FakeDeviceLockRepo(adminActive: true),
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Waiting for Branch Onboarding'), findsOneWidget);
      expect(find.text('₹25,000'), findsOneWidget);
      expect(find.text('₹5,000'), findsOneWidget);
    },
  );

  testWidgets(
    'AccountScreen enforces MDM lock-task mode when Device Owner and PopScope when frozen',
    (tester) async {
      final mdmRepo = _FakeCustomerRepo(
        const CustomerProfile(
          uid: '+919876543210',
          name: 'Ramesh Patil',
          phone: '+919876543210',
          kycStatus: 'verified',
          accountFrozen: true,
          freezeReason: 'Bounce grace expired',
        ),
      );
      final mdmLockRepo = _FakeDeviceLockRepo(deviceOwnerActive: true);

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListView(
              children: [
                AccountScreen(
                  session: const CustomerSession(
                    uid: '+919876543210',
                    phoneNumber: '+919876543210',
                  ),
                  repository: mdmRepo,
                  permissionRepository: _FakePermissionRepo(),
                  deviceLockRepository: mdmLockRepo,
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(mdmRepo.syncedDeviceOwnerActive, true);
      expect(mdmLockRepo.appliedFreezeCalls, [true]);
      expect(find.text('Mobile Access Frozen'), findsOneWidget);
      expect(find.text('Full Phone Lock Active (MDM Device Owner)'), findsOneWidget);
      final popScope = tester.widget<PopScope<dynamic>>(
        find.byType(PopScope<dynamic>),
      );
      expect(popScope.canPop, false);

      // Non-MDM personal device falls back safely to App Access Locked
      final appOnlyLockRepo = _FakeDeviceLockRepo(deviceOwnerActive: false);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListView(
              children: [
                AccountScreen(
                  session: const CustomerSession(
                    uid: '+919876543210',
                    phoneNumber: '+919876543210',
                  ),
                  repository: mdmRepo,
                  permissionRepository: _FakePermissionRepo(),
                  deviceLockRepository: appOnlyLockRepo,
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(appOnlyLockRepo.appliedFreezeCalls, [true]);
      expect(find.text('App Access Locked (Non-MDM Device)'), findsOneWidget);
    },
  );

  testWidgets(
    'AccountScreen starts 15-min background GPS tracking when always-on location is granted',
    (tester) async {
      final repo = _FakeCustomerRepo(
        const CustomerProfile(
          uid: '+919876543210',
          name: 'Ramesh Patil',
          phone: '+919876543210',
          kycStatus: 'verified',
        ),
      );
      final permRepo = _FakePermissionRepo(initialAllGranted: true);
      final lockRepo = _FakeDeviceLockRepo(adminActive: true);

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListView(
              children: [
                AccountScreen(
                  session: const CustomerSession(
                    uid: '+919876543210',
                    phoneNumber: '+919876543210',
                  ),
                  repository: repo,
                  permissionRepository: permRepo,
                  deviceLockRepository: lockRepo,
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(permRepo.startedTrackingUids, ['+919876543210']);
      expect(permRepo.batteryPromptFlags, [false]);
      expect(find.text('Location & Contacts verification active'), findsOneWidget);
    },
  );

  testWidgets(
    'LoanCard Full Settlement sends all unpaid EMIs and disables Pay on unapproved loans',
    (tester) async {
      List<InstallmentRow>? fullSettlementRows;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListView(
              children: [
                LoanCard.fromMap(
                  const {
                    'status': 'active',
                    'principal': 500000,
                    'rows': [
                      {'paid': false, 'date': '2027-02-01', 'amount': 50000},
                      {'paid': false, 'date': '2027-02-09', 'amount': 50000},
                    ],
                  },
                  asOfDateIst: '2027-01-20',
                  onPayFullSettlement: (rows) async {
                    fullSettlementRows = rows;
                  },
                ),
                LoanCard.fromMap(
                  const {
                    'status': 'pending_approval',
                    'principal': 500000,
                    'rows': [
                      {'paid': false, 'date': '2027-02-01', 'amount': 50000},
                    ],
                  },
                  asOfDateIst: '2027-01-20',
                  onPayInstallment: (_) async {},
                ),
              ],
            ),
          ),
        ),
      );

      await tester.tap(find.text('Full settlement (2 EMIs)'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Full repayment'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Full repayment'));
      await tester.pump();
      expect(fullSettlementRows?.length, 2);

      expect(find.text('Pending Approval'), findsNWidgets(2));
    },
  );

  test('PDF generator handles ₹ late-fee receipts and Marathi text safely', () async {
    final summary = LoanSummary.mergeWithEvents(
      loanId: 'PDF_SAFE_1',
      asOfDateIst: '2027-01-10',
      loanData: {
        'principal': 2500000,
        'disbursedPaise': 2250000,
        'frequency': 'every_8_days',
        'consentText': 'मी कर्ज अटी मान्य करतो ₹25,000',
        'rows': const [
          {'paid': false, 'date': '2027-01-01', 'amount': 250000},
        ],
      },
      events: {
        'PDF_SAFE_1_0_paid': {
          'kind': 'paid',
          'mode': 'cash',
          'penaltyPaise': 25000,
        },
      },
    );

    final agreement = await buildLoanAgreementPdfBytes(
      summary,
      borrowerName: 'रमेश पाटील',
      borrowerPhone: '+919876543210',
    );
    expect(String.fromCharCodes(agreement.take(5)), '%PDF-');

    final receipt = await buildPaymentReceiptPdfBytes(
      summary,
      summary.rows.first,
      borrowerName: 'रमेश पाटील',
    );
    expect(String.fromCharCodes(receipt.take(5)), '%PDF-');
  });
}
