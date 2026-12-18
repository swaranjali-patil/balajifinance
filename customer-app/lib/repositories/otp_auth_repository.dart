import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'package:flutter/foundation.dart';

class CustomerSession {
  final String uid;
  final String phoneNumber;

  const CustomerSession({required this.uid, required this.phoneNumber});
}

class OtpAuthException implements Exception {
  final String message;
  final int? retryAfterSeconds;

  const OtpAuthException(this.message, {this.retryAfterSeconds});

  @override
  String toString() => message;
}

class OtpAuthRepository {
  static const String _defaultDoveBaseUrl = String.fromEnvironment(
    'DOVE_SMS_URL',
    defaultValue: 'https://mobicomm.dove-sms.com/submitsms.jsp',
  );
  static const String _defaultUsername = String.fromEnvironment(
    'DOVE_SMS_USER',
    defaultValue: 'Experts',
  );
  static const String _defaultAuthKey = String.fromEnvironment(
    'DOVE_SMS_KEY',
    defaultValue: 'ba9dcdcdfcXX',
  );
  static const String _defaultSenderId = String.fromEnvironment(
    'DOVE_SMS_SENDER_ID',
    defaultValue: 'EXTSKL',
  );
  static const String _defaultAccUsage = String.fromEnvironment(
    'DOVE_SMS_ACCUSAGE',
    defaultValue: '1',
  );

  final String _doveBaseUrl;
  final String _username;
  final String _authKey;
  final String _senderId;
  final String _accUsage;
  final Future<CustomerSession?> Function()? _onLoadSession;
  final Future<void> Function(CustomerSession session)? _onSaveSession;
  final Future<void> Function()? _onClearSession;
  final ValueNotifier<CustomerSession?> _session = ValueNotifier(null);
  final Map<String, DateTime> _lastSentAtByPhone = {};

  String? _pendingPhone;
  String? _pendingOtp;
  DateTime? _expiresAt;
  int _wrongAttempts = 0;

  OtpAuthRepository({
    String? doveBaseUrl,
    String? username,
    String? authKey,
    String? senderId,
    String? accUsage,
    this._onLoadSession,
    this._onSaveSession,
    this._onClearSession,
  }) : _doveBaseUrl = doveBaseUrl ?? _defaultDoveBaseUrl,
       _username = username ?? _defaultUsername,
       _authKey = authKey ?? _defaultAuthKey,
       _senderId = senderId ?? _defaultSenderId,
       _accUsage = accUsage ?? _defaultAccUsage;

  ValueListenable<CustomerSession?> get sessionListenable => _session;
  CustomerSession? get currentSession => _session.value;

  Future<void> restoreSession() async {
    if (_onLoadSession == null || _session.value != null) return;
    try {
      final restored = await _onLoadSession();
      if (restored != null && _session.value == null) {
        _session.value = restored;
      }
    } catch (_) {}
  }

  void signOut() {
    _session.value = null;
    _clearPending();
    _onClearSession?.call().catchError((_) {});
  }

  void dispose() {
    _session.dispose();
  }

  void _clearPending() {
    _pendingPhone = null;
    _pendingOtp = null;
    _expiresAt = null;
    _wrongAttempts = 0;
  }

  Future<int> sendOtp(String mobileTenDigits) async {
    final trimmed = mobileTenDigits.trim();
    if (!RegExp(r'^[6-9][0-9]{9}$').hasMatch(trimmed)) {
      throw const OtpAuthException('Enter a valid 10-digit mobile number');
    }

    final now = DateTime.now();
    final previousSentAt = _lastSentAtByPhone[trimmed];
    if (previousSentAt != null) {
      final elapsed = now.difference(previousSentAt).inSeconds;
      if (elapsed < 60) {
        final left = 60 - elapsed;
        throw OtpAuthException(
          'Please wait ${left}s before requesting another OTP',
          retryAfterSeconds: left,
        );
      }
    }

    final otp = (Random.secure().nextInt(900000) + 100000).toString();
    final message =
        'Your Verification Code for login is $otp. - Expertskill Technology.';

    final separator = _doveBaseUrl.contains('?') ? '&' : '?';
    final uri = Uri.parse(
      '$_doveBaseUrl${separator}user=${Uri.encodeQueryComponent(_username)}'
      '&key=${Uri.encodeQueryComponent(_authKey)}'
      '&mobile=+91$trimmed'
      '&message=${message.replaceAll(' ', '%20')}'
      '&accusage=${Uri.encodeQueryComponent(_accUsage)}'
      '&senderid=${Uri.encodeQueryComponent(_senderId)}',
    );

    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 15);
    try {
      final request = await client.getUrl(uri);
      final response = await request.close().timeout(
        const Duration(seconds: 20),
      );
      final rawBody = (await response.transform(utf8.decoder).join()).trim();
      final lowerBody = rawBody.toLowerCase();
      final smsAccepted =
          response.statusCode >= 200 &&
          response.statusCode < 300 &&
          lowerBody.contains('success') &&
          !lowerBody.contains('unsuccessful') &&
          !lowerBody.contains('success: false') &&
          !lowerBody.contains('"success":false');

      if (!smsAccepted) {
        final summary = rawBody.isEmpty
            ? 'HTTP ${response.statusCode}'
            : rawBody.substring(0, min(rawBody.length, 140));
        throw OtpAuthException('Failed to send OTP: $summary');
      }

      _pendingPhone = trimmed;
      _pendingOtp = otp;
      _expiresAt = now.add(const Duration(minutes: 5));
      _lastSentAtByPhone[trimmed] = now;
      _wrongAttempts = 0;
      return 60;
    } on OtpAuthException {
      rethrow;
    } catch (_) {
      throw const OtpAuthException(
        'Unable to send OTP. Check your internet connection.',
      );
    } finally {
      client.close(force: true);
    }
  }

  Future<void> verifyOtp({
    required String mobileTenDigits,
    required String otp,
  }) async {
    final trimmedPhone = mobileTenDigits.trim();
    final trimmedOtp = otp.trim();

    if (_pendingOtp == null || _pendingPhone != trimmedPhone) {
      throw const OtpAuthException('Please request an OTP first');
    }

    if (_expiresAt != null && DateTime.now().isAfter(_expiresAt!)) {
      _clearPending();
      throw const OtpAuthException('OTP expired. Tap Resend OTP.');
    }

    if (_wrongAttempts >= 5) {
      _clearPending();
      throw const OtpAuthException(
        'Too many wrong attempts. Request a new OTP.',
      );
    }

    if (trimmedOtp != _pendingOtp) {
      _wrongAttempts++;
      throw const OtpAuthException('Invalid OTP! Please try again.');
    }

    _clearPending();
    final e164 = '+91$trimmedPhone';
    final session = CustomerSession(uid: e164, phoneNumber: e164);
    _session.value = session;
    await _onSaveSession?.call(session).catchError((_) {});
  }
}
