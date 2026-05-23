-- ============================================================================
-- LedgerFlow — Finance Collection Operations Platform
-- Project Reference: IRS-2026-LF-002   |   Licence Date: 2026-05-23
--
-- © 2026 IR Softwares — irsoftwares.in   |   MSME UDYAM-TN-37-0055088
-- Founder: Ralston Selva N K   |   Chennai, Tamil Nadu, India
--
-- Licensed to: Sam Yesudas (PERSONAL USE ONLY)
--
-- PROHIBITED:
--   • Resale, sublicensing, or SaaS deployment to third parties
--   • Commercial use of any kind without IR Softwares' written consent
--   • Removing, altering, or obscuring this licence header
--
-- Commercial licensing pricing: 15× base cost (Rs. 3,08,970) +
--   custom features at cost + 25% PM fee. Contact irsoftwares.in
--
-- Violations are subject to legal action under the Indian Contract Act 1872,
-- Copyright Act 1957, and IT Act 2000. See LedgerFlow_Final_Closing_Agreement.docx
-- for full terms.
-- ============================================================================

-- ================================================================
-- Migration: Fix Race Conditions (BUG-08)
-- LedgerFlow — 2026-05-12
-- ================================================================
-- PROBLEM: Multiple simultaneous requests can pass the
-- ".eq('status','ACTIVE')" application-level check before any
-- update commits, allowing duplicate CLOSE or MERGE operations.
--
-- NOTE: The loans.status column is already a native Postgres ENUM
-- type (loan_status), so a CHECK constraint is redundant. Only the
-- partial unique index is required here.
--
-- SOLUTION: Partial unique index on loans ensures only ONE active
-- loan per borrower at a time (enforced at the DB layer, not app).
-- A concurrent UPDATE ... WHERE status = 'ACTIVE' will only touch
-- the row if it is still ACTIVE — the loser gets 0 rows affected.
-- ================================================================

-- Partial unique index: one active loan per borrower at a time
-- Pre-flight confirmed: no existing borrowers have duplicate ACTIVE loans.
CREATE UNIQUE INDEX IF NOT EXISTS ux_loans_borrower_active
  ON loans (borrower_id)
  WHERE status = 'ACTIVE';

-- Verify the index was created
SELECT indexname, indexdef
  FROM pg_indexes
 WHERE indexname = 'ux_loans_borrower_active';
