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
// LedgerFlow — Loan Math Utility
// src/lib/loan-calculator.ts
//
// Single source of truth for loan calculations. Used by the
// UI live-preview component AND the server actions that persist
// loans, so the numbers the manager sees match what gets saved.
//
// Convention: Indian microfinance simple-interest model.
//   totalPayable     = principal + (principal × rate × days / 36500)
//   dailyInstallment = totalPayable / tenureDays           (rounded up)
//   endDate          = startDate + tenureDays
//
// `rate` is the ANNUAL interest percentage (e.g. 20 for 20% p.a.).
// ============================================================

export interface LoanCalcInput {
  principal:     number;   // ₹ principal amount
  tenureDays:    number;   // loan tenure in days (integer)
  interestRate:  number;   // annual interest percentage
  startDate:     string;   // ISO yyyy-mm-dd
}

export interface LoanCalcResult {
  principal:        number;
  tenureDays:       number;
  interestRate:     number;
  totalInterest:    number;   // rounded ₹
  totalPayable:     number;   // rounded ₹
  dailyInstallment: number;   // rounded-up ₹
  openingBalance:   number;   // == totalPayable
  startDate:        string;
  endDate:          string;   // ISO yyyy-mm-dd
}

/**
 * Add days to a yyyy-mm-dd string. Timezone-safe: constructs the
 * date as UTC midnight so we never drift across DST boundaries.
 */
export function addDaysISO(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new Error(`Invalid date: ${isoDate}`);
  const d = new Date(Date.UTC(
    parseInt(m[1], 10),
    parseInt(m[2], 10) - 1,
    parseInt(m[3], 10),
  ));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

/** Today's date in yyyy-mm-dd (local). */
export function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * Calculate loan totals and schedule from inputs.
 * Returns zeros for clearly-invalid inputs so the UI preview
 * can render "—" without throwing.
 */
export function calculateLoan(input: LoanCalcInput): LoanCalcResult {
  const principal    = Number(input.principal)    || 0;
  const tenureDays   = Math.trunc(Number(input.tenureDays) || 0);
  const interestRate = Number(input.interestRate) || 0;
  const startDate    = input.startDate;

  if (principal <= 0 || tenureDays <= 0) {
    return {
      principal,
      tenureDays,
      interestRate,
      totalInterest:    0,
      totalPayable:     0,
      dailyInstallment: 0,
      openingBalance:   0,
      startDate,
      endDate:          startDate,
    };
  }

  const totalInterest    = (principal * interestRate * tenureDays) / 36500;
  const totalPayableRaw  = principal + totalInterest;
  const totalPayable     = Math.round(totalPayableRaw);
  const dailyInstallment = Math.ceil(totalPayable / tenureDays);
  const endDate          = addDaysISO(startDate, tenureDays);

  return {
    principal,
    tenureDays,
    interestRate,
    totalInterest:    Math.round(totalInterest),
    totalPayable,
    dailyInstallment,
    openingBalance:   totalPayable,
    startDate,
    endDate,
  };
}

/** System-settings-backed defaults. Tolerant of missing rows. */
export const LOAN_DEFAULTS = {
  interestRate: 20,   // % p.a.
  tenureDays:   100,
} as const;

/** Validation limits — should stay in sync with Zod schemas. */
export const LOAN_LIMITS = {
  minPrincipal:   100,
  maxPrincipal:   10_000_000,
  minTenure:      1,
  maxTenure:      3650,
  minInterest:    0,
  maxInterest:    100,
} as const;
