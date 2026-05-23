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
// LedgerFlow — Borrower & Loan Types
// src/types/borrower.ts
// ============================================================

import type { LoanStatus } from './common';
import type { DbAgent } from './agent';

export interface DbBorrowerAlias {
  id:          string;
  borrower_id: string;
  alias_name:  string;
  created_at:  string;
}

export interface DbBorrower {
  id:          string;
  name:        string;
  phone:       string | null;
  address:     string | null;
  agent_id:    string | null;
  is_active:   boolean;
  created_by:  string | null;
  created_at:  string;
  updated_at:  string;
  // joined
  agent?:      DbAgent;
  aliases?:    DbBorrowerAlias[];
  loans?:      DbLoan[];
}

export interface DbLoan {
  id:                   string;
  borrower_id:          string;
  agent_id:             string;
  route_number:         number | null;
  frequency_tag:        string;
  principal_amount:     number;
  total_payable:        number;
  daily_installment:    number;
  opening_balance:      number;
  current_balance:      number;
  status:               LoanStatus;
  start_date:           string;
  end_date:             string | null;
  closed_date:          string | null;
  merged_into_loan_id:  string | null;
  remarks:              string | null;
  created_by:           string | null;
  created_at:           string;
  updated_at:           string;
  // joined
  borrower?:            DbBorrower;
  agent?:               DbAgent;
  merged_into_loan?:    DbLoan;
}

export interface MergeLoanPayload {
  sourceLoanId: string;
  targetLoanId: string;
  topUpAmount:  number;
  remarks:      string;
}

export interface MergeLoanResult {
  success:       boolean;
  newBalance:    number;
  sourceLoanId:  string;
  targetLoanId:  string;
  auditNote:     string;
}
