'use client';

import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { MessageSquare, Shield, User, ArrowRight, Lock, Check } from 'lucide-react';
import Link from 'next/link';
import { APP_NAME } from '@/lib/config';

export default function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
    } catch (err: any) {
      setError(err.message || 'Login failed. Please verify credentials.');
    } finally {
      setLoading(false);
    }
  };

  const fillCredentials = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8 relative overflow-hidden">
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
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-400 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 transition"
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
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 transition font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-emerald-600/20 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <span>{loading ? 'Authenticating...' : 'Sign In to Workspace'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Quick Demo Credentials Picker (Development Only) */}
          {process.env.NODE_ENV !== 'production' && (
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
          <div className="text-center text-xs text-slate-500 pt-2 font-medium">
            In-House Organization Platform • Access restricted to authorized team members
          </div>
        </div>
      </div>
    </div>
  );
}