'use client';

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


// ============================================================
// LedgerFlow — Loan Calculator Widget
// src/components/loan-calculator.tsx
//
// A controlled, stateless widget that renders a loan-math preview
// table derived from the parent's inputs. Parent owns the form
// fields (so the user's typed values are the source of truth);
// this component just renders the derived breakdown and — if
// `onApply` is provided — a button that hands the computed
// values back to the parent.
// ============================================================

import { calculateLoan } from '@/lib/loan-calculator';
import type { LoanCalcResult } from '@/lib/loan-calculator';
import { Calculator, ArrowRight } from 'lucide-react';

export interface LoanCalculatorProps {
  principal:    number | string;
  tenureDays:   number | string;
  interestRate: number | string;
  startDate:    string;
  /** Optional callback; shows the "Use These Values" button when set. */
  onApply?:     (result: LoanCalcResult) => void;
  /** Pass "compact" to drop the header + chrome for use inside modals. */
  variant?:     'default' | 'compact';
  className?:   string;
}

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

export function LoanCalculator({
  principal,
  tenureDays,
  interestRate,
  startDate,
  onApply,
  variant = 'default',
  className = '',
}: LoanCalculatorProps) {
  const result = calculateLoan({
    principal:    typeof principal    === 'string' ? parseFloat(principal)    : principal,
    tenureDays:   typeof tenureDays   === 'string' ? parseInt(tenureDays, 10) : tenureDays,
    interestRate: typeof interestRate === 'string' ? parseFloat(interestRate) : interestRate,
    startDate,
  });

  const valid = result.totalPayable > 0;
  const rows: Array<{ label: string; value: string; emphasis?: boolean }> = [
    { label: 'Principal',       value: valid ? inr(result.principal)        : '—' },
    { label: 'Interest (total)',value: valid ? inr(result.totalInterest)    : '—' },
    { label: 'Total Payable',   value: valid ? inr(result.totalPayable)     : '—', emphasis: true },
    { label: 'Daily Installment', value: valid ? `${inr(result.dailyInstallment)} / day` : '—', emphasis: true },
    { label: 'Tenure',          value: valid ? `${result.tenureDays} days`  : '—' },
    { label: 'End Date',        value: valid ? result.endDate               : '—' },
  ];

  if (variant === 'compact') {
    return (
      <div className={`text-xs space-y-1.5 ${className}`}>
        {rows.map(r => (
          <div key={r.label} className="flex justify-between">
            <span className="text-muted-foreground">{r.label}</span>
            <span className={`font-mono tabular-nums ${r.emphasis ? 'font-bold text-foreground' : ''}`}>{r.value}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={`bg-card border border-border rounded-none shadow-sm overflow-hidden ${className}`}>
      <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center gap-2">
        <Calculator size={14} className="text-primary" />
        <h3 className="font-bold text-xs uppercase tracking-widest text-primary">Loan Calculator</h3>
      </div>
      <div className="p-5 space-y-1">
        {rows.map(r => (
          <div key={r.label} className="flex justify-between py-1.5 border-b border-border/40 last:border-0">
            <span className="text-xs text-muted-foreground">{r.label}</span>
            <span className={`text-sm font-mono tabular-nums ${r.emphasis ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>
              {r.value}
            </span>
          </div>
        ))}
        {onApply && (
          <button
            type="button"
            onClick={() => valid && onApply(result)}
            disabled={!valid}
            className="w-full mt-4 flex items-center justify-center gap-2 px-4 py-2.5 bg-primary hover:bg-secondary disabled:bg-muted disabled:text-muted-foreground text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            Use These Values <ArrowRight size={14} />
          </button>
        )}
        {!valid && (
          <p className="text-[11px] text-muted-foreground pt-2 text-center italic">
            Enter a principal and tenure to see the breakdown.
          </p>
        )}
      </div>
    </div>
  );
}
