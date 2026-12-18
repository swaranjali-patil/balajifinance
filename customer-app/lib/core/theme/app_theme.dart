import 'package:flutter/material.dart';

class AppTheme {
  static const Color navyDark = Color(0xFF0A1D3B);
  static const Color navyDeep = Color(0xFF061329);
  static const Color emeraldWealth = Color(0xFF047857);
  static const Color emeraldBright = Color(0xFF10B981);
  static const Color goldAccent = Color(0xFFD97706);
  static const Color goldBright = Color(0xFFF59E0B);
  static const Color goldSoft = Color(0xFFFEF3C7);
  static const Color accentOrange = Color(0xFFE65100);
  static const Color accentOrangeDark = Color(0xFFBF360C);
  static const Color warmTipBg = Color(0xFFFFF5EB);
  static const Color surfaceBg = Color(0xFFF1F5F9);

  static ThemeData light() {
    final scheme = ColorScheme.fromSeed(
      seedColor: emeraldWealth,
      primary: navyDark,
      secondary: emeraldWealth,
      tertiary: goldAccent,
      surface: Colors.white,
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: surfaceBg,
      appBarTheme: const AppBarTheme(
        backgroundColor: navyDark,
        foregroundColor: Colors.white,
        elevation: 0,
        centerTitle: false,
      ),
      cardTheme: CardThemeData(
        color: Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: const BorderSide(color: Color(0xFFDDE5EE)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: emeraldWealth, width: 1.8),
        ),
      ),
    );
  }
}
