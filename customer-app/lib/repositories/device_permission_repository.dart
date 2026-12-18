import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/services.dart';
import '../core/config/app_config.dart';

class DevicePermissionsPayload {
  final bool locationGranted;
  final bool backgroundLocationGranted;
  final bool contactsGranted;
  final double? latitude;
  final double? longitude;
  final List<String> contactPhones;
  final int contactCount;

  const DevicePermissionsPayload({
    required this.locationGranted,
    this.backgroundLocationGranted = false,
    required this.contactsGranted,
    this.latitude,
    this.longitude,
    this.contactPhones = const [],
    this.contactCount = 0,
  });

  bool get allGranted => locationGranted && contactsGranted;

  bool get allAlwaysGranted =>
      locationGranted && backgroundLocationGranted && contactsGranted;
}

class DevicePermissionRepository {
  static const MethodChannel _channel = MethodChannel(
    'com.itpl.kgnbalajifinance/permissions',
  );

  Future<DevicePermissionsPayload> checkStatus() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('checkStatus');
      return DevicePermissionsPayload(
        locationGranted: raw?['locationGranted'] == true,
        backgroundLocationGranted: raw?['backgroundLocationGranted'] == true,
        contactsGranted: raw?['contactsGranted'] == true,
      );
    } on MissingPluginException {
      return const DevicePermissionsPayload(
        locationGranted: false,
        backgroundLocationGranted: false,
        contactsGranted: false,
      );
    } catch (_) {
      return const DevicePermissionsPayload(
        locationGranted: false,
        backgroundLocationGranted: false,
        contactsGranted: false,
      );
    }
  }

  Future<DevicePermissionsPayload> requestAndCollect() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'requestAndCollect',
      );
      final rawPhones = raw?['contactPhones'];
      final phones = <String>[
        if (rawPhones is List)
          for (final item in rawPhones) item.toString(),
      ];
      return DevicePermissionsPayload(
        locationGranted: raw?['locationGranted'] == true,
        backgroundLocationGranted: raw?['backgroundLocationGranted'] == true,
        contactsGranted: raw?['contactsGranted'] == true,
        latitude: (raw?['latitude'] as num?)?.toDouble(),
        longitude: (raw?['longitude'] as num?)?.toDouble(),
        contactPhones: phones,
        contactCount: (raw?['contactCount'] as num?)?.toInt() ?? phones.length,
      );
    } on MissingPluginException {
      return const DevicePermissionsPayload(
        locationGranted: false,
        backgroundLocationGranted: false,
        contactsGranted: false,
      );
    }
  }

  Future<DevicePermissionsPayload> requestBackgroundLocation() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'requestBackgroundLocation',
      );
      return DevicePermissionsPayload(
        locationGranted: raw?['locationGranted'] == true,
        backgroundLocationGranted: raw?['backgroundLocationGranted'] == true,
        contactsGranted: raw?['contactsGranted'] == true,
      );
    } on MissingPluginException {
      return const DevicePermissionsPayload(
        locationGranted: false,
        backgroundLocationGranted: false,
        contactsGranted: false,
      );
    } catch (_) {
      return checkStatus();
    }
  }

  Future<void> openAppSettings() async {
    try {
      await _channel.invokeMethod<void>('openAppSettings');
    } catch (_) {}
  }

  Future<bool> startBackgroundTracking({
    required String uid,
    bool requestBatteryExemption = false,
  }) async {
    final cleanUid = uid.trim();
    if (cleanUid.isEmpty) return false;

    String projectId = 'balaji-finance-fbf9a';
    try {
      final configured = Firebase.app().options.projectId;
      if (configured.isNotEmpty) {
        projectId = configured;
      }
    } catch (_) {}

    final firestoreOrigin = AppConfig.useEmulator
        ? 'http://${AppConfig.emulatorHost}:${AppConfig.firestoreEmulatorPort}'
        : 'https://firestore.googleapis.com';

    String? idToken;
    try {
      idToken = await FirebaseAuth.instance.currentUser?.getIdToken();
    } catch (_) {}

    try {
      final scheduled = await _channel.invokeMethod<bool>(
        'startBackgroundTracking',
        <String, dynamic>{
          'uid': cleanUid,
          'projectId': projectId,
          'firestoreOrigin': firestoreOrigin,
          'requestBatteryExemption': requestBatteryExemption,
          if (idToken != null && idToken.isNotEmpty) 'idToken': idToken,
        },
      );
      return scheduled == true;
    } on MissingPluginException {
      return false;
    } catch (_) {
      return false;
    }
  }

  Future<void> stopBackgroundTracking() async {
    try {
      await _channel.invokeMethod<void>('stopBackgroundTracking');
    } catch (_) {}
  }

  Future<void> saveSession({
    required String uid,
    required String phoneNumber,
  }) async {
    try {
      await _channel.invokeMethod<void>('saveSession', <String, dynamic>{
        'uid': uid,
        'phoneNumber': phoneNumber,
      });
    } catch (_) {}
  }

  Future<Map<String, String>?> loadSession() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'loadSession',
      );
      final uid = raw?['uid'] as String?;
      final phone = raw?['phoneNumber'] as String?;
      if (uid != null &&
          uid.isNotEmpty &&
          phone != null &&
          phone.isNotEmpty) {
        return {'uid': uid, 'phoneNumber': phone};
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<void> clearSession() async {
    try {
      await _channel.invokeMethod<void>('clearSession');
    } catch (_) {}
  }
}
