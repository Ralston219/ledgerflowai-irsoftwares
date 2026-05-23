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
// LedgerFlow — Collection, Import & Report Types
// src/types/collection.ts
// ============================================================

import type { PaymentMethod, ImportStatus, RowStatus, AlertSeverity } from './common';
import type { DbAgent } from './agent';
import type { DbBorrower, DbLoan } from './borrower';

export interface DbImport {
  id:           string;
  agent_id:     string | null;
  imported_by:  string | null;
  report_date:  string;
  raw_text:     string;
  status:       ImportStatus;
  total_rows:   number;
  matched_rows: number;
  total_amount: number;
  notes:        string | null;
  created_at:   string;
  updated_at:   string;
  // joined
  agent?:       DbAgent;
  rows?:        DbImportRow[];
}

export interface DbImportRow {
  id:                    string;
  import_id:             string;
  line_number:           number;
  raw_line:              string;
  parsed_route_number:   number | null;
  parsed_name:           string | null;
  parsed_amount:         number;
  parsed_payment_method: PaymentMethod;
  is_pending:            boolean;
  matched_loan_id:       string | null;
  matched_borrower_id:   string | null;
  confidence_score:      number | null;
  status:                RowStatus;
  error_message:         string | null;
  override_amount:       number | null;
  override_loan_id:      string | null;
  created_at:            string;
  updated_at:            string;
  // joined
  matched_loan?:         DbLoan;
  matched_borrower?:     DbBorrower;
}

export interface DbDailyReport {
  id:               string;
  import_id:        string | null;
  agent_id:         string;
  report_date:      string;
  total_collected:  number;
  cash_total:       number;
  gpay_total:       number;
  fuel_expense:     number;
  net_cash_balance: number;
  total_borrowers:  number;
  collected_count:  number;
  pending_count:    number;
  committed_by:     string | null;
  committed_at:     string | null;
  created_at:       string;
  // joined
  agent?:           DbAgent;
}

export interface DbCollection {
  id:              string;
  report_id:       string;
  import_row_id:   string | null;
  loan_id:         string;
  borrower_id:     string;
  agent_id:        string;
  collection_date: string;
  amount_paid:     number;
  payment_method:  PaymentMethod;
  is_pending:      boolean;
  balance_before:  number | null;
  balance_after:   number | null;
  notes:           string | null;
  recorded_by:     string | null;
  created_at:      string;
  // joined
  loan?:           DbLoan;
  borrower?:       DbBorrower;
  agent?:          DbAgent;
}

export interface DbPendingAlert {
  id:          string;
  loan_id:     string | null;
  borrower_id: string | null;
  agent_id:    string | null;
  type:        string;
  severity:    AlertSeverity;
  message:     string;
  is_resolved: boolean;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at:  string;
  // joined
  loan?:       DbLoan;
  borrower?:   DbBorrower;
  agent?:      DbAgent;
}

export interface DbAuditLog {
  id:         string;
  user_id:    string | null;
  action:     string;
  table_name: string;
  record_id:  string;
  old_data:   Record<string, unknown> | null;
  new_data:   Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

// ── WhatsApp Parser types ──────────────────────────────────────────
export interface ParsedCollectionLine {
  lineNumber:     number;
  rawLine:        string;
  routeNumber:    number | null;
  name:           string;
  amount:         number;
  isPending:      boolean;
  paymentMethod:  PaymentMethod;
}

export interface ParsedWhatsAppReport {
  agentAlias:      string;
  reportDate:      string;            // ISO date string
  lines:           ParsedCollectionLine[];
  fuelExpense:     number;
  totalCash:       number;
  totalGpay:       number;
  reportedTotal:   number;            // agent-reported "Total=XXXX" (0 if absent)
  reportedBalance: number;            // agent-reported "Balance=XXXX" (0 if absent)
  rawText:         string;
  rawDateStr:      string | null;
}

// ── UI / Verification types ────────────────────────────────────────
export interface VerificationRow {
  lineNumber:         number;
  rawLine:            string;
  parsedRouteName:    string;
  parsedAmount:       number;
  isPending:          boolean;
  paymentMethod:      PaymentMethod;
  matchedLoan:        DbLoan | null;
  matchedBorrower:    DbBorrower | null;
  confidenceScore:    number;
  status:             RowStatus;
  errorMessage:       string | null;
  // Manager can override
  overrideAmount:     number | null;
  overrideLoanId:     string | null;
}

// ── Dashboard KPI types ────────────────────────────────────────────
export interface DashboardStats {
  totalBorrowers:    number;
  activeLoans:       number;
  todayCollections:  number;
  todayTargets:      number;
  todayMet:          number;
  totalPortfolio:    number;
  pendingAlerts:     number;
  urgentAlerts:      number;
}
