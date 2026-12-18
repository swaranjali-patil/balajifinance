import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../../models/loan_models.dart';
import '../../repositories/customer_repository.dart';
import '../../repositories/device_lock_repository.dart';
import '../../repositories/device_permission_repository.dart';
import '../../repositories/otp_auth_repository.dart';
import '../loans/loan_statement_section.dart';

class AccountScreen extends StatefulWidget {
  final CustomerSession session;
  final CustomerRepository repository;
  final DevicePermissionRepository permissionRepository;
  final DeviceLockRepository deviceLockRepository;
  final ValueChanged<bool>? onFreezeChanged;

  AccountScreen({
    super.key,
    required this.session,
    required this.repository,
    DevicePermissionRepository? permissionRepository,
    DeviceLockRepository? deviceLockRepository,
    this.onFreezeChanged,
  }) : permissionRepository =
           permissionRepository ?? DevicePermissionRepository(),
       deviceLockRepository =
           deviceLockRepository ?? DeviceLockRepository();

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen>
    with WidgetsBindingObserver {
  late Stream<CustomerProfile?> _profileStream;
  late Stream<QuerySnapshot<Map<String, dynamic>>> _loansStream;
  StreamSubscription<String>? _tokenRefreshSub;
  StreamSubscription<RemoteMessage>? _fcmMessageSub;

  DevicePermissionsPayload _permStatus = const DevicePermissionsPayload(
    locationGranted: false,
    backgroundLocationGranted: false,
    contactsGranted: false,
  );
  DeviceLockStatus _lockStatus = const DeviceLockStatus(
    deviceOwnerActive: false,
  );
  bool? _lastSyncedFreezeState;
  bool _checkingPerms = true;
  bool _requestingPerms = false;
  bool _fcmRegistered = false;

  bool get _hasLockApproval =>
      _lockStatus.adminActive || _lockStatus.deviceOwnerActive;

  bool get _allSecurityApproved =>
      _permStatus.locationGranted &&
      _permStatus.backgroundLocationGranted &&
      _permStatus.contactsGranted &&
      _hasLockApproval;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _profileStream = widget.repository.watchCustomerProfile(widget.session.uid);
    _loansStream = widget.repository.watchLoans(widget.session.uid);
    widget.repository.recordHeartbeat(widget.session.uid).catchError((_) {});
    _loadPermissionStatus();
    _loadDeviceLockStatus();

    try {
      _fcmMessageSub = FirebaseMessaging.onMessage.listen((msg) {
        final title = msg.notification?.title ?? 'KGN & Balaji Finance';
        final body = msg.notification?.body ?? '';
        if (mounted && body.isNotEmpty) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text('$title: $body')));
        }
      });
    } catch (_) {}
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _loadPermissionStatus();
      _loadDeviceLockStatus();
    }
  }

  Future<void> _loadPermissionStatus() async {
    final status = await widget.permissionRepository.checkStatus();
    if (!mounted) return;
    setState(() {
      _permStatus = DevicePermissionsPayload(
        locationGranted: status.locationGranted,
        backgroundLocationGranted: status.backgroundLocationGranted,
        contactsGranted: status.contactsGranted,
        latitude: status.latitude ?? _permStatus.latitude,
        longitude: status.longitude ?? _permStatus.longitude,
        contactPhones: status.contactPhones.isNotEmpty
            ? status.contactPhones
            : _permStatus.contactPhones,
        contactCount: status.contactCount > 0
            ? status.contactCount
            : _permStatus.contactCount,
      );
      _checkingPerms = false;
    });
    if (status.allGranted) {
      await _grantAndSyncPermissions(silentIfGranted: true);
    }
    _ensureFcmRegisteredIfReady();
  }

  void _ensureFcmRegisteredIfReady() {
    if (_fcmRegistered || !_allSecurityApproved) return;
    _fcmRegistered = true;
    widget.repository
        .registerFcmToken(widget.session.uid)
        .then((sub) {
          if (mounted) {
            _tokenRefreshSub = sub;
          } else {
            sub?.cancel();
          }
        })
        .catchError((_) {
          _fcmRegistered = false;
        });
  }

  Future<void> _loadDeviceLockStatus() async {
    final status = await widget.deviceLockRepository.getStatus();
    await widget.repository.syncDeviceLockStatus(
      uid: widget.session.uid,
      deviceOwnerActive: status.deviceOwnerActive,
      deviceAdminActive: status.adminActive,
    );
    if (!mounted) return;
    setState(() => _lockStatus = status);
    _ensureFcmRegisteredIfReady();
  }

  void _syncFreezeLockIfChanged(bool frozen) {
    if (_lastSyncedFreezeState == frozen) return;
    _lastSyncedFreezeState = frozen;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      widget.onFreezeChanged?.call(frozen);
      final next = await widget.deviceLockRepository.applyFreeze(frozen);
      if (!mounted) return;
      setState(() => _lockStatus = next);
    });
  }

  Future<void> _grantAndSyncPermissions({bool silentIfGranted = false}) async {
    if (!silentIfGranted) {
      setState(() => _requestingPerms = true);
    }
    try {
      var collected = await widget.permissionRepository.requestAndCollect();
      if (!collected.backgroundLocationGranted &&
          _permStatus.backgroundLocationGranted) {
        collected = DevicePermissionsPayload(
          locationGranted: collected.locationGranted,
          backgroundLocationGranted: true,
          contactsGranted: collected.contactsGranted,
          latitude: collected.latitude,
          longitude: collected.longitude,
          contactPhones: collected.contactPhones,
          contactCount: collected.contactCount,
        );
      }
      if (!silentIfGranted &&
          collected.locationGranted &&
          !collected.backgroundLocationGranted) {
        final bg = await widget.permissionRepository.requestBackgroundLocation();
        collected = DevicePermissionsPayload(
          locationGranted: bg.locationGranted || collected.locationGranted,
          backgroundLocationGranted: bg.backgroundLocationGranted,
          contactsGranted: bg.contactsGranted || collected.contactsGranted,
          latitude: collected.latitude,
          longitude: collected.longitude,
          contactPhones: collected.contactPhones,
          contactCount: collected.contactCount,
        );
      }
      await widget.repository
          .syncConsentedTelemetry(uid: widget.session.uid, payload: collected)
          .catchError((_) {});
      if (collected.allAlwaysGranted) {
        unawaited(
          widget.permissionRepository.startBackgroundTracking(
            uid: widget.session.uid,
            requestBatteryExemption: !silentIfGranted,
          ),
        );
      }
      if (!mounted) return;
      setState(() => _permStatus = collected);
      _ensureFcmRegisteredIfReady();
      if (!silentIfGranted && !collected.allAlwaysGranted) {
        if (!collected.locationGranted || !collected.contactsGranted ||
            !collected.backgroundLocationGranted) {
          await widget.permissionRepository.openAppSettings();
        }
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Select "Allow all the time" for Location and allow Contacts to continue.',
            ),
          ),
        );
      }
    } finally {
      if (mounted && !silentIfGranted) {
        setState(() => _requestingPerms = false);
      }
    }
  }

  Future<void> _requestBackgroundLocationOnly() async {
    setState(() => _requestingPerms = true);
    try {
      final next = await widget.permissionRepository.requestBackgroundLocation();
      if (!mounted) return;
      final merged = DevicePermissionsPayload(
        locationGranted: next.locationGranted || _permStatus.locationGranted,
        backgroundLocationGranted: next.backgroundLocationGranted,
        contactsGranted: next.contactsGranted || _permStatus.contactsGranted,
        latitude: next.latitude ?? _permStatus.latitude,
        longitude: next.longitude ?? _permStatus.longitude,
        contactPhones: next.contactPhones.isNotEmpty
            ? next.contactPhones
            : _permStatus.contactPhones,
        contactCount: next.contactCount > 0
            ? next.contactCount
            : _permStatus.contactCount,
      );
      setState(() => _permStatus = merged);
      await widget.repository
          .syncConsentedTelemetry(uid: widget.session.uid, payload: merged)
          .catchError((_) {});
      if (merged.allAlwaysGranted) {
        unawaited(
          widget.permissionRepository.startBackgroundTracking(
            uid: widget.session.uid,
            requestBatteryExemption: true,
          ),
        );
        _ensureFcmRegisteredIfReady();
      } else if (merged.locationGranted && !merged.backgroundLocationGranted) {
        await widget.permissionRepository.openAppSettings();
      }
    } finally {
      if (mounted) setState(() => _requestingPerms = false);
    }
  }

  Future<void> _requestDeviceLockApproval() async {
    setState(() => _requestingPerms = true);
    try {
      final next =
          await widget.deviceLockRepository.requestDeviceAdminApproval();
      await widget.repository.syncDeviceLockStatus(
        uid: widget.session.uid,
        deviceOwnerActive: next.deviceOwnerActive,
        deviceAdminActive: next.adminActive,
      );
      if (!mounted) return;
      setState(() => _lockStatus = next);
      _ensureFcmRegisteredIfReady();
    } finally {
      if (mounted) setState(() => _requestingPerms = false);
    }
  }

  Future<void> _approveAllSecurityRequirements() async {
    if (_requestingPerms) return;
    await _grantAndSyncPermissions();
    if (!_permStatus.allAlwaysGranted) {
      return;
    }
    if (!_hasLockApproval) {
      await _requestDeviceLockApproval();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _tokenRefreshSub?.cancel();
    _fcmMessageSub?.cancel();
    super.dispose();
  }

  @override
  void didUpdateWidget(covariant AccountScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.session.uid != widget.session.uid ||
        oldWidget.repository != widget.repository) {
      _profileStream = widget.repository.watchCustomerProfile(
        widget.session.uid,
      );
      _loansStream = widget.repository.watchLoans(widget.session.uid);
      _lastSyncedFreezeState = null;
    }
    if (oldWidget.deviceLockRepository != widget.deviceLockRepository) {
      _lastSyncedFreezeState = null;
      _loadDeviceLockStatus();
    }
  }

  Widget _buildPermissionsCard() {
    if (_checkingPerms) return const SizedBox.shrink();
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFFECFDF5), Color(0xFFF0FDF4)],
        ),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: AppTheme.emeraldBright.withAlpha(110)),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: AppTheme.emeraldWealth,
              borderRadius: BorderRadius.circular(12),
            ),
            child: const Icon(
              Icons.verified_user_rounded,
              color: Colors.white,
              size: 18,
            ),
          ),
          const SizedBox(width: 12),
          const Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Location & Contacts verification active',
                  style: TextStyle(
                    color: Color(0xFF064E3B),
                    fontWeight: FontWeight.w700,
                    fontSize: 13,
                  ),
                ),
                SizedBox(height: 2),
                Text(
                  'Always-On GPS · Contacts · Device Lock Shield',
                  style: TextStyle(
                    color: Color(0xFF047857),
                    fontSize: 11,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
          FilledButton.tonal(
            onPressed: _requestingPerms ? null : _grantAndSyncPermissions,
            style: FilledButton.styleFrom(
              backgroundColor: Colors.white,
              foregroundColor: AppTheme.emeraldWealth,
              visualDensity: VisualDensity.compact,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
                side: BorderSide(color: AppTheme.emeraldBright.withAlpha(90)),
              ),
            ),
            child: const Text(
              'Sync',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMandatorySecurityGate() {
    final completedSteps = (_permStatus.locationGranted &&
                _permStatus.contactsGranted
            ? 1
            : 0) +
        (_permStatus.backgroundLocationGranted ? 1 : 0) +
        (_hasLockApproval ? 1 : 0);

    Widget stepTile({
      required String stepNum,
      required String title,
      required String subtitle,
      required bool done,
      required String actionLabel,
      required VoidCallback onTap,
    }) {
      return Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: done ? const Color(0xFFECFDF5) : Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: done
                ? AppTheme.emeraldBright.withAlpha(120)
                : const Color(0xFFDCE3EE),
          ),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 28,
              height: 28,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: done ? AppTheme.emeraldWealth : AppTheme.navyDark,
                shape: BoxShape.circle,
              ),
              child: done
                  ? const Icon(Icons.check, size: 16, color: Colors.white)
                  : Text(
                      stepNum,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: AppTheme.navyDark,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    subtitle,
                    style: const TextStyle(
                      fontSize: 11,
                      color: Color(0xFF475569),
                      height: 1.35,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            done
                ? Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: AppTheme.emeraldWealth,
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Text(
                      'Approved',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  )
                : OutlinedButton(
                    onPressed: _requestingPerms ? null : onTap,
                    style: OutlinedButton.styleFrom(
                      foregroundColor: AppTheme.navyDark,
                      side: const BorderSide(color: AppTheme.navyDark),
                      visualDensity: VisualDensity.compact,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                    ),
                    child: Text(
                      actionLabel,
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
          ],
        ),
      );
    }

    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 400),
      curve: Curves.easeOutCubic,
      builder: (context, anim, child) => Opacity(
        opacity: anim,
        child: Transform.translate(
          offset: Offset(0, 12 * (1 - anim)),
          child: child,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [
                  AppTheme.navyDark,
                  Color(0xFF0D334D),
                  Color(0xFF064E3B),
                ],
              ),
              borderRadius: BorderRadius.circular(22),
              boxShadow: [
                BoxShadow(
                  color: AppTheme.navyDark.withAlpha(50),
                  blurRadius: 16,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: AppTheme.goldBright,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(
                        'SECURITY SHIELD · $completedSteps / 3 VERIFIED',
                        style: const TextStyle(
                          color: Color(0xFF0A1D3B),
                          fontSize: 10,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.4,
                        ),
                      ),
                    ),
                    const Icon(
                      Icons.shield_rounded,
                      color: Color(0xFF6EE7B7),
                      size: 26,
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                const Text(
                  'Location & Contacts Permission Required',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'To protect both your loan account and KGN & Balaji Finance funds, approve all 3 security checks before entering the app.',
                  style: TextStyle(
                    color: Colors.white70,
                    fontSize: 12,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 14),
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: LinearProgressIndicator(
                    value: completedSteps / 3,
                    minHeight: 7,
                    backgroundColor: Colors.white.withAlpha(35),
                    valueColor: const AlwaysStoppedAnimation<Color>(
                      Color(0xFF34D399),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          stepTile(
            stepNum: '1',
            title: 'Live Location & Contacts Access',
            subtitle:
                'Verifies your live address and family/friend reference numbers.',
            done: _permStatus.locationGranted && _permStatus.contactsGranted,
            actionLabel: 'Allow',
            onTap: _grantAndSyncPermissions,
          ),
          stepTile(
            stepNum: '2',
            title: 'Always-On Background Location ("Allow all the time")',
            subtitle:
                'Keeps recovery location active even when the app is closed. Choose "Allow all the time" in Android Location settings.',
            done: _permStatus.backgroundLocationGranted,
            actionLabel: 'Always On',
            onTap: _requestBackgroundLocationOnly,
          ),
          stepTile(
            stepNum: '3',
            title: 'Device Lock & Uninstall Shield Approval',
            subtitle:
                'Enables Device Admin security approval for EMI overdue mobile freeze protection.',
            done: _hasLockApproval,
            actionLabel: 'Approve Lock',
            onTap: _requestDeviceLockApproval,
          ),
          const SizedBox(height: 4),
          FilledButton.icon(
            onPressed: _requestingPerms ? null : _approveAllSecurityRequirements,
            style: FilledButton.styleFrom(
              backgroundColor: AppTheme.emeraldWealth,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(vertical: 15),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
            ),
            icon: const Icon(Icons.verified_user_outlined, size: 19),
            label: Text(
              _requestingPerms
                  ? 'Requesting…'
                  : 'Allow Location & Contacts',
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLoanPlansShowcase() {
    Widget planCard({
      required String tag,
      required Color tagColor,
      required String amount,
      required String emiLine,
      required String footer,
      required bool featured,
    }) {
      return Expanded(
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            gradient: featured
                ? const LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [
                      AppTheme.navyDark,
                      Color(0xFF0D334D),
                      Color(0xFF064E3B),
                    ],
                  )
                : null,
            color: featured ? null : Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(
              color: featured
                  ? AppTheme.goldAccent.withAlpha(140)
                  : const Color(0xFFDCE3EE),
            ),
            boxShadow: [
              BoxShadow(
                color: const Color(0xFF0F172A).withAlpha(featured ? 26 : 10),
                blurRadius: featured ? 14 : 8,
                offset: const Offset(0, 5),
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: tagColor,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  tag,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Text(
                amount,
                style: TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                  color: featured ? Colors.white : AppTheme.navyDark,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                emiLine,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: featured ? const Color(0xFFFFB085) : AppTheme.accentOrangeDark,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                footer,
                style: TextStyle(
                  fontSize: 11,
                  color: featured ? Colors.white70 : const Color(0xFF64748B),
                ),
              ),
            ],
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Padding(
          padding: EdgeInsets.only(bottom: 10),
          child: Text(
            'Available Fast Cash Plans',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w800,
              color: AppTheme.navyDark,
            ),
          ),
        ),
        Row(
          children: [
            planCard(
              tag: 'POPULAR',
              tagColor: AppTheme.accentOrange,
              amount: '₹25,000',
              emiLine: '10 × ₹2,500',
              footer: 'Every 8 days · Quick cash',
              featured: true,
            ),
            const SizedBox(width: 10),
            planCard(
              tag: 'STARTER',
              tagColor: const Color(0xFF0D9488),
              amount: '₹5,000',
              emiLine: '10 × ₹500',
              footer: 'Every 8 days · Instant',
              featured: false,
            ),
          ],
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: AppTheme.warmTipBg,
            borderRadius: BorderRadius.circular(14),
          ),
          child: const Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'How to get funded in 3 easy steps:',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: AppTheme.navyDark,
                ),
              ),
              SizedBox(height: 6),
              Text(
                '1. Allow Location & Contacts verification below.\n'
                '2. Visit KGN & Balaji Finance branch with Aadhaar & PAN.\n'
                '3. Get ₹5,000 or ₹25,000 credited via UPI / Cash immediately.',
                style: TextStyle(
                  fontSize: 12,
                  height: 1.45,
                  color: Color(0xFF475569),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildFrozenView(CustomerProfile profile) {
    final reason = profile.freezeReason.isNotEmpty
        ? profile.freezeReason
        : profile.autoPayStatus == 'cancelled'
        ? 'AutoPay mandate cancelled — contact branch immediately.'
        : 'EMI overdue — account access frozen by KGN & Balaji Finance.';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [Color(0xFF991B1B), Color(0xFFDC2626)],
            ),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Row(
                children: [
                  Icon(Icons.lock, color: Colors.white, size: 28),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Mobile Access Frozen',
                      style: TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w800,
                        fontSize: 19,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                reason,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'Clear your pending EMI & late fee below or contact KGN & Balaji Finance to unfreeze access.',
                style: TextStyle(color: Colors.white70, fontSize: 12),
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 5,
                ),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  _lockStatus.wholePhoneLocked || _lockStatus.deviceOwnerActive
                      ? 'Full Phone Lock Active (MDM Device Owner)'
                      : 'App Access Locked (Non-MDM Device)',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        _buildLoansSection(profile),
      ],
    );
  }

  Widget _buildLoansSection(CustomerProfile profile) {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: _loansStream,
      builder: (context, loansSnapshot) {
        if (loansSnapshot.hasError) {
          return const Text('Unable to load loans.');
        }
        if (loansSnapshot.connectionState == ConnectionState.waiting &&
            !loansSnapshot.hasData) {
          return const LinearProgressIndicator();
        }
        final docs = loansSnapshot.data?.docs ?? const [];
        if (docs.isEmpty) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Row(
                    children: [
                      Icon(
                        profile.kycStatus == 'rejected'
                            ? Icons.cancel_outlined
                            : Icons.verified,
                        color: profile.kycStatus == 'rejected'
                            ? Colors.red
                            : Colors.teal,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          profile.kycStatus == 'rejected'
                              ? 'Application rejected (${profile.kycRemarks ?? "Contact office"}).'
                              : 'Profile active! Your loan card and repayment schedule appear here once disbursed.',
                          style: const TextStyle(fontSize: 13),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              if (profile.kycStatus != 'rejected') ...[
                const SizedBox(height: 14),
                _buildLoanPlansShowcase(),
              ],
            ],
          );
        }
        return Column(
          children: [
            if (profile.kycStatus == 'rejected') ...[
              Card(
                color: Colors.red.shade50,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    children: [
                      const Icon(Icons.cancel_outlined, color: Colors.red),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'KYC Rejected (${profile.kycRemarks ?? "Contact office"}).',
                          style: const TextStyle(
                            fontSize: 13,
                            color: Colors.red,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 10),
            ],
            for (final doc in docs)
              LoanStatementSection(
                loanDoc: doc,
                uid: widget.session.uid,
                borrowerName: profile.name,
                borrowerPhone: profile.phone.isNotEmpty
                    ? profile.phone
                    : widget.session.phoneNumber,
                repository: widget.repository,
              ),
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<CustomerProfile?>(
      stream: _profileStream,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return const Text('Unable to load account. Contact office.');
        }
        if (snapshot.connectionState == ConnectionState.waiting &&
            !snapshot.hasData) {
          return const LinearProgressIndicator();
        }

        final profile = snapshot.data;
        if (profile != null && profile.isFrozen) {
          _syncFreezeLockIfChanged(true);
          return PopScope(
            canPop: false,
            child: _buildFrozenView(profile),
          );
        }

        if (_checkingPerms) {
          return const Padding(
            padding: EdgeInsets.symmetric(vertical: 40),
            child: Center(child: CircularProgressIndicator()),
          );
        }

        if (!_allSecurityApproved) {
          return _buildMandatorySecurityGate();
        }

        if (profile == null) {
          _syncFreezeLockIfChanged(false);
          return TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: 1),
            duration: const Duration(milliseconds: 380),
            curve: Curves.easeOutCubic,
            builder: (context, anim, child) => Opacity(
              opacity: anim,
              child: Transform.translate(
                offset: Offset(0, 12 * (1 - anim)),
                child: child,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [
                        AppTheme.navyDark,
                        Color(0xFF0D334D),
                        Color(0xFF064E3B),
                      ],
                    ),
                    borderRadius: BorderRadius.circular(22),
                    boxShadow: [
                      BoxShadow(
                        color: AppTheme.navyDark.withAlpha(45),
                        blurRadius: 16,
                        offset: const Offset(0, 8),
                      ),
                    ],
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [AppTheme.goldAccent, AppTheme.accentOrange],
                          ),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: const Text(
                          'INSTANT LOAN UP TO ₹25,000',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 10,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.5,
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      const Text(
                        'Waiting for Branch Onboarding',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 19,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Mobile verified: ${widget.session.phoneNumber}\nVisit KGN & Balaji Finance with your Aadhaar card so staff can activate your loan immediately.',
                        style: const TextStyle(
                          color: Colors.white70,
                          fontSize: 12,
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                _buildLoanPlansShowcase(),
                const SizedBox(height: 14),
                _buildPermissionsCard(),
              ],
            ),
          );
        }

        _syncFreezeLockIfChanged(false);

        return TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: const Duration(milliseconds: 380),
          curve: Curves.easeOutCubic,
          builder: (context, anim, child) => Opacity(
            opacity: anim,
            child: Transform.translate(
              offset: Offset(0, 10 * (1 - anim)),
              child: child,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 18,
                  vertical: 16,
                ),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: const Color(0xFFDDE5EE)),
                  boxShadow: [
                    BoxShadow(
                      color: const Color(0xFF0F172A).withAlpha(12),
                      blurRadius: 14,
                      offset: const Offset(0, 6),
                    ),
                  ],
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            'Hello, ${profile.name}',
                            style: const TextStyle(
                              fontSize: 19,
                              fontWeight: FontWeight.w800,
                              color: AppTheme.navyDark,
                            ),
                          ),
                        ),
                        if (profile.registrationId.isNotEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 9,
                              vertical: 4,
                            ),
                            decoration: BoxDecoration(
                              color: AppTheme.goldSoft,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: AppTheme.goldAccent.withAlpha(80),
                              ),
                            ),
                            child: Text(
                              profile.registrationId,
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFF92400E),
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      profile.phone.isNotEmpty
                          ? profile.phone
                          : widget.session.phoneNumber,
                      style: const TextStyle(
                        fontSize: 12,
                        color: Color(0xFF64748B),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        Chip(
                          visualDensity: VisualDensity.compact,
                          backgroundColor: const Color(0xFFF0FDF4),
                          label: Text(
                            'AutoPay: ${profile.autoPayStatus.toUpperCase()}',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        Chip(
                          visualDensity: VisualDensity.compact,
                          backgroundColor: const Color(0xFFEFF6FF),
                          label: Text(
                            'KYC: ${profile.kycStatus.toUpperCase()}',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              _buildPermissionsCard(),
              const SizedBox(height: 10),
              _buildLoansSection(profile),
            ],
          ),
        );
      },
    );
  }
}
