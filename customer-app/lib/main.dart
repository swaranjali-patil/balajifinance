import 'dart:async';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'core/config/app_config.dart';
import 'core/theme/app_theme.dart';
import 'features/account/account_screen.dart';
import 'features/auth/login_screen.dart';
import 'repositories/customer_repository.dart';
import 'repositories/device_permission_repository.dart';
import 'repositories/otp_auth_repository.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp();
  await AppConfig.configureEmulatorsIfEnabled();
  runApp(const BalajiCustomerApp());
}

class BalajiCustomerApp extends StatefulWidget {
  const BalajiCustomerApp({super.key});

  @override
  State<BalajiCustomerApp> createState() => _BalajiCustomerAppState();
}

class _BalajiCustomerAppState extends State<BalajiCustomerApp> {
  final CustomerRepository _repository = CustomerRepository();
  final DevicePermissionRepository _permissionRepository =
      DevicePermissionRepository();
  late final OtpAuthRepository _authRepository = OtpAuthRepository(
    onLoadSession: () async {
      final raw = await _permissionRepository.loadSession();
      if (raw == null) return null;
      return CustomerSession(
        uid: raw['uid']!,
        phoneNumber: raw['phoneNumber']!,
      );
    },
    onSaveSession: (session) => _permissionRepository.saveSession(
      uid: session.uid,
      phoneNumber: session.phoneNumber,
    ),
    onClearSession: _permissionRepository.clearSession,
  );
  bool _isAccountFrozen = false;

  @override
  void initState() {
    super.initState();
    unawaited(_authRepository.restoreSession());
  }

  @override
  void dispose() {
    _authRepository.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      home: ValueListenableBuilder<CustomerSession?>(
        valueListenable: _authRepository.sessionListenable,
        builder: (context, session, _) {
          return Scaffold(
            appBar: AppBar(
              title: Row(
                children: [
                  ClipOval(
                    child: Image.asset(
                      'assets/images/profile_logo.png',
                      width: 36,
                      height: 36,
                      fit: BoxFit.contain,
                    ),
                  ),
                  const SizedBox(width: 10),
                  const Flexible(
                    child: Text(
                      'KGN & Balaji Finance',
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
              actions: [
                if (session != null && !_isAccountFrozen)
                  IconButton(
                    onPressed: () {
                      setState(() => _isAccountFrozen = false);
                      _permissionRepository.stopBackgroundTracking();
                      _authRepository.signOut();
                    },
                    icon: const Icon(Icons.logout),
                  ),
              ],
            ),
            body: SafeArea(
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  session == null
                      ? LoginScreen(authRepository: _authRepository)
                      : AccountScreen(
                          key: ValueKey(session.uid),
                          session: session,
                          repository: _repository,
                          permissionRepository: _permissionRepository,
                          onFreezeChanged: (frozen) {
                            if (mounted && _isAccountFrozen != frozen) {
                              setState(() => _isAccountFrozen = frozen);
                            }
                          },
                        ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
