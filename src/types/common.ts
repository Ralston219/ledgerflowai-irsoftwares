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
// LedgerFlow — Shared Enums & Primitives
// src/types/common.ts
// ============================================================

export type UserRole      = 'admin' | 'finance_manager' | 'accountant';
export type LoanStatus    = 'ACTIVE' | 'CLOSED' | 'MERGED_CLOSED' | 'DEFAULTED';
export type PaymentMethod = 'CASH' | 'GPAY' | 'PENDING';
export type ImportStatus  = 'pending' | 'reviewing' | 'committed' | 'failed';
export type RowStatus     = 'unmatched' | 'matched' | 'verified' | 'error' | 'skipped';
export type AlertSeverity = 'low' | 'medium' | 'high' | 'critical';

// ── Generic server action return type ──────────────────────────────
export interface ActionResult<T = null> {
  success: boolean;
  data?:   T;
  error?:  string;
}
