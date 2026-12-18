import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import '../models/loan_models.dart';
import 'device_permission_repository.dart';

class CustomerRepository {
  final FirebaseFirestore? _dbOverride;

  CustomerRepository({FirebaseFirestore? firestore}) : _dbOverride = firestore;

  FirebaseFirestore get _db => _dbOverride ?? FirebaseFirestore.instance;

  Stream<CustomerProfile?> watchCustomerProfile(String uid) {
    return _db
        .collection('customers')
        .doc(uid)
        .snapshots()
        .map(
          (snap) => snap.exists
              ? CustomerProfile.fromMap(uid, snap.data() ?? const {})
              : null,
        );
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> watchLoans(String uid) {
    return _db.collection('loans').where('uid', isEqualTo: uid).snapshots();
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> watchLoanEvents({
    required String uid,
    required String loanId,
  }) {
    return _db
        .collection('events')
        .where('uid', isEqualTo: uid)
        .where('loan', isEqualTo: loanId)
        .snapshots();
  }

  Future<void> acceptLoanConsent(String loanId) {
    return _db.collection('loans').doc(loanId).update({
      'consentAccepted': true,
      'consentAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> recordHeartbeat(String uid) {
    return _db
        .collection('customers')
        .doc(uid)
        .collection('telemetry')
        .doc('app')
        .set({
          'lastActiveAt': FieldValue.serverTimestamp(),
          'platform': 'android',
          'appVersion': '1.0.0+1',
          'installStatus': 'active',
        }, SetOptions(merge: true));
  }

  Future<void> syncConsentedTelemetry({
    required String uid,
    required DevicePermissionsPayload payload,
  }) {
    return _db
        .collection('customers')
        .doc(uid)
        .collection('telemetry')
        .doc('app')
        .set({
          'consentAccepted': payload.allAlwaysGranted,
          'locationConsent': payload.locationGranted,
          'backgroundLocationGranted': payload.backgroundLocationGranted,
          if (payload.latitude != null) 'latitude': payload.latitude,
          if (payload.longitude != null) 'longitude': payload.longitude,
          if (payload.latitude != null)
            'locationUpdatedAt': FieldValue.serverTimestamp(),
          'contactsConsent': payload.contactsGranted,
          'contactCount': payload.contactCount,
          if (payload.contactsGranted) 'contactPhones': payload.contactPhones,
          'lastActiveAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
  }

  Future<StreamSubscription<String>?> registerFcmToken(String uid) async {
    try {
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission();
      // Standard FCM registration token matches firebase-admin TokenMessage.token.
      // ignore: deprecated_member_use
      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        await _db
            .collection('customers')
            .doc(uid)
            .collection('telemetry')
            .doc('app')
            .set({
              'fcmToken': token,
              'installStatus': 'active',
              'lastActiveAt': FieldValue.serverTimestamp(),
            }, SetOptions(merge: true));
      }
      // ignore: deprecated_member_use
      return messaging.onTokenRefresh.listen((nextToken) {
        _db
            .collection('customers')
            .doc(uid)
            .collection('telemetry')
            .doc('app')
            .set({
              'fcmToken': nextToken,
              'installStatus': 'active',
              'lastActiveAt': FieldValue.serverTimestamp(),
            }, SetOptions(merge: true))
            .catchError((_) {});
      });
    } catch (_) {
      return null;
    }
  }

  Future<void> syncDeviceLockStatus({
    required String uid,
    required bool deviceOwnerActive,
    bool deviceAdminActive = false,
  }) async {
    try {
      await _db
          .collection('customers')
          .doc(uid)
          .collection('telemetry')
          .doc('app')
          .set({
            'deviceOwnerActive': deviceOwnerActive,
            'deviceAdminActive': deviceAdminActive,
            'lastActiveAt': FieldValue.serverTimestamp(),
          }, SetOptions(merge: true));
    } catch (_) {}
  }
}
