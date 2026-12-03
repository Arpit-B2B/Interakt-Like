'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { ArrowLeft, ArrowRight, KeyRound, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import InstallAppButton from '@/components/pwa/InstallAppButton';
import { APP_NAME } from '@/lib/config';

interface OtpChallengeState {
  challengeToken: string;
  maskedEmail: string;
  expiresInSeconds: number;
}

export default function LoginPage() {
  const { login, verifyOtp, resendOtp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [otpStep, setOtpStep] = useState<OtpChallengeState | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const otpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!otpStep) return;
    const timer = setInterval(() => {
      setOtpSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpStep]);

  useEffect(() => {
    if (otpStep) {
      otpInputRef.current?.focus();
    }
  }, [otpStep]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setLoading(true);
    try {
      const result = await login(email, password);
      if (result.requires2fa && result.challengeToken) {
        const ttl = result.expiresInSeconds || 600;
        setOtpStep({
          challengeToken: result.challengeToken,
          maskedEmail: result.maskedEmail || 'your email',
          expiresInSeconds: ttl,
        });
        setOtpCode('');
        setOtpSecondsLeft(ttl);
        setResendCooldown(30);
        setStatusMessage(result.message || `Verification code sent to ${result.maskedEmail}.`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Login failed. Please verify credentials.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpStep) return;
    const cleanOtp = otpCode.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setError('Please enter the 6-digit verification code sent to your email.');
      return;
    }

    setError(null);
    setStatusMessage(null);
    setLoading(true);
    try {
      await verifyOtp(otpStep.challengeToken, cleanOtp);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Verification failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpStep || resendCooldown > 0 || resending) return;
    setError(null);
    setStatusMessage(null);
    setResending(true);
    try {
      const res = await resendOtp(otpStep.challengeToken);
      setOtpCode('');
      setOtpSecondsLeft(res.expiresInSeconds || 600);
      setResendCooldown(30);
      setStatusMessage(res.message || 'A new 6-digit verification code was sent to your email.');
      otpInputRef.current?.focus();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not resend OTP right now.';
      setError(msg);
    } finally {
      setResending(false);
    }
  };

  const handleBackToCredentials = () => {
    setOtpStep(null);
    setOtpCode('');
    setError(null);
    setStatusMessage(null);
  };

  const fillCredentials = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError(null);
    setStatusMessage(null);
  };

  const formattedCountdown = `${String(Math.floor(otpSecondsLeft / 60)).padStart(2, '0')}:${String(
    otpSecondsLeft % 60
  ).padStart(2, '0')}`;

  return (
    <div className="min-h-[100dvh] bg-slate-950 flex flex-col justify-center py-10 sm:px-6 lg:px-8 relative overflow-hidden">
      {/* Background glow effects */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[36rem] h-[36rem] bg-emerald-500/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10 text-center">
        <div className="inline-flex h-12 w-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 items-center justify-center text-white font-extrabold text-2xl shadow-xl shadow-emerald-500/30">
          W
        </div>
        <h2 className="mt-4 text-2xl md:text-3xl font-extrabold text-white tracking-tight">
          {APP_NAME}
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          WhatsApp Sales, CRM, Support & Team Workspace
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md relative z-10 px-4">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl space-y-6">
          {error && (
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-400 font-medium leading-relaxed">
              {error}
            </div>
          )}

          {statusMessage && (
            <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 font-medium leading-relaxed">
              {statusMessage}
            </div>
          )}

          {otpStep ? (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 bg-slate-950/70 border border-slate-800 rounded-2xl">
                <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-white">Email Two-Factor Verification</h3>
                  <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
                    <Mail className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>
                      Code sent to <strong className="text-slate-200">{otpStep.maskedEmail}</strong>
                    </span>
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    6-Digit OTP Code
                  </label>
                  <span
                    className={`text-[11px] font-mono font-semibold ${
                      otpSecondsLeft <= 60 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {otpSecondsLeft > 0 ? `Expires ${formattedCountdown}` : 'Expired'}
                  </span>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={otpInputRef}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full pl-10 pr-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-base sm:text-xl text-white text-center font-mono font-bold tracking-[0.45em] placeholder:tracking-[0.35em] placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || otpCode.length !== 6 || otpSecondsLeft <= 0}
                className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-emerald-600/20 disabled:opacity-50 flex items-center justify-center gap-2 touch-manipulation"
              >
                <span>{loading ? 'Verifying Code...' : 'Verify & Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleBackToCredentials}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition touch-manipulation py-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>

                <button
                  type="button"
                  disabled={resending || resendCooldown > 0}
                  onClick={handleResendOtp}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 disabled:text-slate-500 transition touch-manipulation py-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                  <span>
                    {resending
                      ? 'Sending...'
                      : resendCooldown > 0
                        ? `Resend in ${resendCooldown}s`
                        : 'Resend OTP'}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-base sm:text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 transition"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">Password</label>
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-base sm:text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 transition font-mono"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-emerald-600/20 disabled:opacity-50 flex items-center justify-center gap-2 touch-manipulation"
              >
                <span>{loading ? 'Sending Verification Code...' : 'Sign In to Workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* Quick Demo Credentials Picker (Development Only) */}
          {process.env.NODE_ENV !== 'production' && !otpStep && (
          <div className="pt-4 border-t border-slate-800/80">
            <span className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2.5 text-center">
              One-Click Role Logins
            </span>

            <div className="grid grid-cols-2 gap-2 text-left">
              {/* System Admin */}
              <button
                type="button"
                onClick={() => fillCredentials('admin@abctech.com', 'password123')}
                className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 transition group text-left"
              >
                <div className="text-[11px] font-bold text-white group-hover:text-emerald-400">System Admin</div>
                <div className="text-[9px] text-slate-400 truncate">All & Unassigned Chats</div>
              </button>

              {/* Operations Head */}
              <button
                type="button"
                onClick={() => fillCredentials('ops@abctech.com', 'password123')}
                className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 transition group text-left"
              >
                <div className="text-[11px] font-bold text-white group-hover:text-emerald-400">Operations Head</div>
                <div className="text-[9px] text-slate-400 truncate">Ops Oversight</div>
              </button>

              {/* Sales Line Manager */}
              <button
                type="button"
                onClick={() => fillCredentials('saleslm@abctech.com', 'password123')}
                className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 transition group text-left"
              >
                <div className="text-[11px] font-bold text-white group-hover:text-emerald-400">Sales LM</div>
                <div className="text-[9px] text-slate-400 truncate">Personal & Sales Team</div>
              </button>

              {/* Purchase Line Manager */}
              <button
                type="button"
                onClick={() => fillCredentials('purchaselm@abctech.com', 'password123')}
                className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 transition group text-left"
              >
                <div className="text-[11px] font-bold text-white group-hover:text-emerald-400">Purchase LM</div>
                <div className="text-[9px] text-slate-400 truncate">Personal & Purchase Team</div>
              </button>

              {/* Sales Exec */}
              <button
                type="button"
                onClick={() => fillCredentials('agent@abctech.com', 'password123')}
                className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 transition group text-left"
              >
                <div className="text-[11px] font-bold text-white group-hover:text-emerald-400">Sales Exec</div>
                <div className="text-[9px] text-slate-400 truncate">Rahul Sharma (Agent)</div>
              </button>

              {/* Purchase Exec */}
              <button
                type="button"
                onClick={() => fillCredentials('purchase@abctech.com', 'password123')}
                className="p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 transition group text-left"
              >
                <div className="text-[11px] font-bold text-white group-hover:text-emerald-400">Purchase Exec</div>
                <div className="text-[9px] text-slate-400 truncate">Karan Singh (Agent)</div>
              </button>
            </div>

            {/* Super Admin / Multi-tenant SaaS role commented out: this system is configured for in-house organization usage only. System Admin (Vikram Malhotra) is the highest authority. */}
            {/*
            <div className="mt-2 text-center">
              <button
                type="button"
                onClick={() => fillCredentials('superadmin@platform.com', 'password123')}
                className="w-full py-1.5 px-3 rounded-lg bg-slate-800/30 hover:bg-slate-800 border border-slate-700/40 text-center transition group flex items-center justify-center gap-1.5"
              >
                <span className="text-[10px] font-bold text-slate-300 group-hover:text-emerald-400">SaaS Super Admin:</span>
                <span className="text-[10px] text-slate-400 font-mono">superadmin@platform.com</span>
              </button>
            </div>
            */}
          </div>
          )}

          {/* Multi-tenant tenant creation commented out for in-house organization deployment
          <div className="text-center text-xs text-slate-400 pt-2">
            Don't have a company workspace yet?{' '}
            <Link href="/register" className="text-emerald-400 hover:underline font-semibold">Create Tenant</Link>
          </div>
          */}
          <div className="pt-1">
            <InstallAppButton variant="login" />
          </div>

          <div className="text-center text-xs text-slate-500 pt-2 font-medium">
            In-House Organization Platform • Access restricted to authorized team members
          </div>
        </div>
      </div>
    </div>
  );
}