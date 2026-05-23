// ============================================================================
// LedgerFlow — Finance Collection Operations Platform
// Project Reference: IRS-2026-LF-002   |   Licence Date: 2026-05-23
//
// © 2026 IR Softwares — irsoftwares.in   |   MSME UDYAM-TN-37-0055088
// Founder: Ralston Selva N K   |   Chennai, Tamil Nadu, India
//
// Licensed to: Sam Yesudas (PERSONAL USE ONLY)
//
// PROHIBITED:
//   • Resale, sublicensing, or SaaS deployment to third parties
//   • Commercial use of any kind without IR Softwares' written consent
//   • Removing, altering, or obscuring this licence header
//
// Commercial licensing pricing: 15× base cost (Rs. 3,08,970) +
//   custom features at cost + 25% PM fee. Contact irsoftwares.in
//
// Violations are subject to legal action under the Indian Contract Act 1872,
// Copyright Act 1957, and IT Act 2000. See LedgerFlow_Final_Closing_Agreement.docx
// for full terms.
// ============================================================================

import { login } from './actions';
import { ShieldCheck, AlertCircle, Lock, Mail } from 'lucide-react';

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const error  = params?.error;

  const errorMessages: Record<string, string> = {
    invalid_credentials: 'Invalid email or password. Please try again.',
    missing_fields:      'Please enter both email and password.',
    server_error:        'Server error. Please try again later.',
  };

  const errorText = error ? (errorMessages[error] ?? 'An unexpected error occurred.') : null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0a0c10] relative overflow-hidden">
      {/* Subtle gradient background — lightweight, no blur for speed */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(27,58,107,0.15)_0%,_transparent_50%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,_rgba(212,160,23,0.08)_0%,_transparent_50%)]" />

      {/* Grid pattern overlay */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: 'linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)',
          backgroundSize: '60px 60px',
        }}
      />

      <div className="relative z-10 w-full max-w-[440px] px-5">
        {/* Card */}
        <div className="bg-[#12151d]/95 border border-white/[0.08] shadow-2xl shadow-black/50 rounded-2xl overflow-hidden">
          {/* Top accent bar */}
          <div className="h-1 w-full bg-gradient-to-r from-[#1B3A6B] via-[#D4A017] to-[#2E6DA4]" />

          <div className="px-8 pt-10 pb-8">
            {/* Logo + Branding */}
            <div className="flex flex-col items-center mb-9">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#1B3A6B] to-[#2E6DA4] flex items-center justify-center shadow-lg shadow-[#1B3A6B]/30 mb-4">
                <ShieldCheck size={28} className="text-white" />
              </div>
              <h1 className="text-[26px] font-black text-white tracking-wider">LedgerFlow</h1>
              <p className="text-[11px] text-slate-400 uppercase tracking-[0.3em] font-semibold mt-1.5">
                Microfinance Management
              </p>
            </div>

            {/* Error message */}
            {errorText && (
              <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 mb-6 animate-[fadeIn_0.3s_ease]">
                <AlertCircle size={16} className="text-red-400 shrink-0" />
                <p className="text-sm text-red-300">{errorText}</p>
              </div>
            )}

            {/* Form */}
            <form className="space-y-5">
              <div>
                <label
                  htmlFor="email"
                  className="block text-[11px] font-bold text-slate-400 mb-2 uppercase tracking-widest"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    autoFocus
                    className="w-full bg-white/[0.04] border border-white/[0.08] text-white placeholder:text-slate-600 rounded-xl pl-10 pr-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4A017]/40 focus:border-[#D4A017]/40 focus:bg-white/[0.06] transition-all duration-200"
                    placeholder="manager@company.com"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-[11px] font-bold text-slate-400 mb-2 uppercase tracking-widest"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                  <input
                    id="password"
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    className="w-full bg-white/[0.04] border border-white/[0.08] text-white placeholder:text-slate-600 rounded-xl pl-10 pr-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4A017]/40 focus:border-[#D4A017]/40 focus:bg-white/[0.06] transition-all duration-200"
                    placeholder="••••••••••"
                  />
                </div>
              </div>

              <button
                formAction={login}
                className="w-full mt-3 bg-gradient-to-r from-[#1B3A6B] to-[#2E6DA4] hover:from-[#234b87] hover:to-[#3a82bd] text-white font-bold py-3.5 px-4 rounded-xl transition-all duration-200 text-sm tracking-wider uppercase shadow-lg shadow-[#1B3A6B]/25 hover:shadow-[#1B3A6B]/40 hover:-translate-y-0.5 active:translate-y-0 active:shadow-md"
              >
                Sign In to Dashboard
              </button>
            </form>

            {/* Security notice */}
            <div className="mt-7 pt-5 border-t border-white/[0.05] text-center">
              <p className="text-[10px] text-slate-600 leading-relaxed">
                Restricted internal system · Unauthorized access prohibited
              </p>
            </div>
          </div>
        </div>

        {/* Branding footer */}
        <div className="mt-6 text-center space-y-1">
          <p className="text-[11px] text-slate-500 font-medium">
            Developed &amp; Designed by{' '}
            <a
              href="https://irsoftwares.in"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#D4A017] hover:text-[#e8b52e] font-bold transition-colors"
            >
              IRsoftwares.in
            </a>
          </p>
          <p className="text-[9px] text-slate-700 tracking-widest uppercase">
            LedgerFlow v2.0 · © {new Date().getFullYear()}
          </p>
        </div>
      </div>
    </div>
  );
}
