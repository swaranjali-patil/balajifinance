import { useState } from "react";
import { ArrowUpRight, Languages } from "lucide-react";
import {
  browserSessionPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { auth } from "../../lib/firebase";
import { useI18n } from "../../lib/i18n";
import { BrandLogo } from "../../components/BrandLogo";

interface LoginPageProps {
  user: User | null | undefined;
}

export function LoginPage({ user }: LoginPageProps) {
  const { lang, toggleLang, tr } = useI18n();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-gradient-to-br from-[#07192f] via-[#0b2643] to-[#052e27] p-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -right-24 h-96 w-96 rounded-full bg-emerald-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -left-24 h-96 w-96 rounded-full bg-amber-400/10 blur-3xl"
      />
      <section className="animate-fade-up relative w-full max-w-md rounded-3xl border border-white/15 bg-white p-7 shadow-2xl">
        <div className="mb-6 flex items-center justify-between gap-2 rounded-2xl bg-gradient-to-r from-[#0a1f38] to-[#073a32] p-4 shadow-md">
          <BrandLogo />
          <button
            type="button"
            onClick={toggleLang}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
          >
            <Languages size={14} />
            {lang === "mr" ? "English" : "मराठी"}
          </button>
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {tr("Staff sign in", "कर्मचारी लॉगिन")}
        </h1>

        {user === undefined ? (
          <p className="mt-4 text-sm text-slate-500">
            {tr("Checking session…", "लॉगिन तपासत आहे…")}
          </p>
        ) : user ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-slate-600">
              {tr(
                "Waiting for active admin record at",
                "येथे सक्रिय अॅडमिन नोंदीची प्रतीक्षा आहे:",
              )}{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                admins/{user.uid}
              </code>{" "}
              ({tr("with", "यामध्ये")}{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                active: true
              </code>
              ).
            </p>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800"
            >
              {tr("Sign out", "बाहेर पडा")}
            </button>
          </div>
        ) : (
          <form
            className="mt-5 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              setError("");
              setSubmitting(true);
              try {
                await setPersistence(auth, browserSessionPersistence);
                await signInWithEmailAndPassword(
                  auth,
                  String(formData.get("email")),
                  String(formData.get("password")),
                );
              } catch {
                setError(
                  tr(
                    "Unable to sign in. Check your credentials and connection.",
                    "लॉगिन होऊ शकले नाही. ईमेल, पासवर्ड आणि इंटरनेट तपासा.",
                  ),
                );
              } finally {
                setSubmitting(false);
              }
            }}
          >
            <label className="block text-sm font-semibold text-slate-700">
              {tr("Work email", "कामाचा ईमेल")}
              <input
                required
                type="email"
                name="email"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              {tr("Password", "पासवर्ड")}
              <input
                required
                type="password"
                name="password"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-normal text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </label>

            {error ? (
              <p role="alert" className="text-sm font-medium text-rose-700">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting
                ? tr("Signing in…", "लॉगिन होत आहे…")
                : tr("Sign in", "लॉगिन करा")}
              <ArrowUpRight size={17} />
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
