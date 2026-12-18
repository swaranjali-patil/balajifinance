import 'package:flutter/services.dart';

class DeviceLockStatus {
  final bool deviceOwnerActive;
  final bool adminActive;
  final bool wholePhoneLocked;

  const DeviceLockStatus({
    required this.deviceOwnerActive,
    this.adminActive = false,
    this.wholePhoneLocked = false,
  });
}

class DeviceLockRepository {
  static const MethodChannel _channel = MethodChannel(
    'com.itpl.kgnbalajifinance/device_lock',
  );

  Future<DeviceLockStatus> getStatus() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'getLockStatus',
      );
      return DeviceLockStatus(
        deviceOwnerActive: raw?['deviceOwnerActive'] == true,
        adminActive: raw?['adminActive'] == true,
      );
    } on MissingPluginException {
      return const DeviceLockStatus(deviceOwnerActive: false);
    } catch (_) {
      return const DeviceLockStatus(deviceOwnerActive: false);
    }
  }

  Future<DeviceLockStatus> requestDeviceAdminApproval() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'requestDeviceAdmin',
      );
      return DeviceLockStatus(
        deviceOwnerActive: raw?['deviceOwnerActive'] == true,
        adminActive: raw?['adminActive'] == true,
      );
    } on MissingPluginException {
      return const DeviceLockStatus(deviceOwnerActive: false);
    } catch (_) {
      return getStatus();
    }
  }

  Future<DeviceLockStatus> applyFreeze(bool frozen) async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'applyFreeze',
        {'frozen': frozen},
      );
      return DeviceLockStatus(
        deviceOwnerActive: raw?['deviceOwnerActive'] == true,
        adminActive: raw?['adminActive'] == true,
        wholePhoneLocked: raw?['wholePhoneLocked'] == true,
      );
    } on MissingPluginException {
      return const DeviceLockStatus(deviceOwnerActive: false);
    } catch (_) {
      return const DeviceLockStatus(deviceOwnerActive: false);
    }
  }
}
