import 'dart:async';
import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';
import '../../repositories/otp_auth_repository.dart';

class LoginScreen extends StatefulWidget {
  final OtpAuthRepository authRepository;

  LoginScreen({super.key, OtpAuthRepository? authRepository})
    : authRepository = authRepository ?? OtpAuthRepository();

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final TextEditingController _mobileController = TextEditingController();
  final TextEditingController _otpController = TextEditingController();

  Timer? _countdownTimer;
  int _secondsLeft = 0;
  bool _otpSent = false;
  bool _busy = false;
  String _error = '';

  @override
  void dispose() {
    _countdownTimer?.cancel();
    _mobileController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  void _startTimer([int seconds = 120]) {
    _countdownTimer?.cancel();
    setState(() => _secondsLeft = seconds);
    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_secondsLeft <= 1) {
        timer.cancel();
        setState(() => _secondsLeft = 0);
      } else {
        setState(() => _secondsLeft--);
      }
    });
  }

  Future<void> _sendOtp() async {
    final mobile = _mobileController.text.trim();
    if (!RegExp(r'^[6-9][0-9]{9}$').hasMatch(mobile)) {
      setState(() => _error = 'Enter a valid 10-digit mobile number');
      return;
    }

    setState(() {
      _busy = true;
      _error = '';
    });

    try {
      final cooldown = await widget.authRepository.sendOtp(mobile);
      if (!mounted) return;
      setState(() {
        _otpSent = true;
        _busy = false;
      });
      _startTimer(cooldown > 0 ? cooldown : 120);
    } on OtpAuthException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = e.message;
      });
      if (e.retryAfterSeconds != null) {
        _startTimer(e.retryAfterSeconds!);
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Unable to send OTP. Please try again.';
      });
    }
  }

  Future<void> _verifyOtp() async {
    final mobile = _mobileController.text.trim();
    final otp = _otpController.text.trim();
    if (!RegExp(r'^[0-9]{6}$').hasMatch(otp)) {
      setState(() => _error = 'Enter the 6-digit OTP code');
      return;
    }

    setState(() {
      _busy = true;
      _error = '';
    });

    try {
      await widget.authRepository.verifyOtp(mobileTenDigits: mobile, otp: otp);
    } on OtpAuthException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Verification failed. Please try again.';
      });
    }
  }

  void _resetNumber() {
    _countdownTimer?.cancel();
    setState(() {
      _otpSent = false;
      _secondsLeft = 0;
      _error = '';
      _otpController.clear();
    });
  }

  String _formatTimer(int totalSeconds) {
    final minutes = (totalSeconds ~/ 60).toString().padLeft(2, '0');
    final seconds = (totalSeconds % 60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 420),
      curve: Curves.easeOutCubic,
      builder: (context, anim, child) => Opacity(
        opacity: anim,
        child: Transform.translate(
          offset: Offset(0, 14 * (1 - anim)),
          child: child,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(22),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [AppTheme.navyDark, AppTheme.navyDeep, Color(0xFF063B32)],
              ),
              borderRadius: BorderRadius.circular(24),
              boxShadow: [
                BoxShadow(
                  color: AppTheme.navyDark.withAlpha(55),
                  blurRadius: 18,
                  offset: const Offset(0, 10),
                ),
              ],
            ),
            child: Column(
              children: [
                Container(
                  padding: const EdgeInsets.all(4),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: AppTheme.goldBright.withAlpha(150),
                      width: 1.8,
                    ),
                  ),
                  child: ClipOval(
                    child: Image.asset(
                      'assets/images/app_logo.png',
                      width: 92,
                      height: 92,
                      fit: BoxFit.contain,
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [AppTheme.goldAccent, AppTheme.accentOrange],
                    ),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: const Text(
                    'FAST CASH · ₹5,000 & ₹25,000',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.6,
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                const Text(
                  'KGN & Balaji Finance',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.3,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  '8-Day Easy EMI · Transparent Loan Passbook',
                  style: TextStyle(color: Colors.white70, fontSize: 12),
                ),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  alignment: WrapAlignment.center,
                  children: [
                    _trustBadge(Icons.verified_user_rounded, 'Zero Hidden Fee'),
                    _trustBadge(Icons.bolt_rounded, 'Instant Disbursal'),
                    _trustBadge(Icons.shield_rounded, 'Secured Account'),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(color: const Color(0xFFDDE5EE)),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF0F172A).withAlpha(16),
                  blurRadius: 20,
                  offset: const Offset(0, 8),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  _otpSent ? 'Verify your number' : 'Sign in to your account',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    color: AppTheme.navyDark,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _mobileController,
                  enabled: !_busy && !_otpSent,
                  keyboardType: TextInputType.number,
                  maxLength: 10,
                  decoration: const InputDecoration(
                    prefixText: '+91  ',
                    labelText: 'Mobile number',
                    counterText: '',
                  ),
                ),
                if (_otpSent) ...[
                  const SizedBox(height: 14),
                  TextField(
                    controller: _otpController,
                    enabled: !_busy,
                    keyboardType: TextInputType.number,
                    maxLength: 6,
                    decoration: const InputDecoration(
                      labelText: '6-digit SMS OTP',
                      counterText: '',
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                if (!_otpSent)
                  const Text(
                    'We will send a 6-digit verification code to your registered mobile number via SMS.',
                    style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                  ),
                if (_error.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(
                      _error,
                      style: const TextStyle(color: Colors.red),
                    ),
                  ),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: _busy ? null : (_otpSent ? _verifyOtp : _sendOtp),
                  style: FilledButton.styleFrom(
                    backgroundColor: AppTheme.accentOrange,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                  ),
                  child: Text(
                    _busy
                        ? 'Please wait…'
                        : _otpSent
                        ? 'Verify OTP'
                        : 'Send OTP',
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                if (_otpSent) ...[
                  const SizedBox(height: 8),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      TextButton(
                        onPressed: _busy ? null : _resetNumber,
                        child: const Text('Change number'),
                      ),
                      _secondsLeft > 0
                          ? Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                              ),
                              child: Text(
                                'Resend in ${_formatTimer(_secondsLeft)}',
                                style: const TextStyle(color: Colors.blueGrey),
                              ),
                            )
                          : TextButton(
                              onPressed: _busy ? null : _sendOtp,
                              child: const Text('Resend OTP'),
                            ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _trustBadge(IconData icon, String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.white.withAlpha(24),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: Colors.white.withAlpha(40)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: AppTheme.goldBright),
          const SizedBox(width: 4),
          Text(
            text,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 10,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}
