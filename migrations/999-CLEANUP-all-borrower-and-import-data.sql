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

-- ============================================================
-- ⚠️  DESTRUCTIVE CLEANUP — Wipes ALL borrower & import data
-- ============================================================
-- Date: 2026-05-21
-- Purpose: Reset the platform for a clean go-live.
--
-- DELETES:
--   • All collections (individual payments)
--   • All daily_reports (agent EOD summaries)
--   • All import_rows + imports (WhatsApp paste sessions)
--   • All pending_alerts
--   • All borrower_aliases
--   • All loans
--   • All borrowers
--
-- PRESERVES:
--   • agents (so client doesn't have to recreate them)
--   • users (login accounts)
--   • system_settings (daily email, app config)
--   • audit_logs (compliance trail; toggle below if you also want this wiped)
--
-- ⚠️  THIS CANNOT BE UNDONE. Run only when you are 100% sure.
-- Recommended: take a Supabase backup snapshot first.
-- ============================================================

BEGIN;

-- 1. Collections (FK → daily_reports + loans + borrowers + import_rows)
DELETE FROM public.collections;

-- 2. Daily reports (FK → imports + agents)
DELETE FROM public.daily_reports;

-- 3. Import rows (CASCADE will fire when imports are deleted, but explicit is safer)
DELETE FROM public.import_rows;

-- 4. Imports
DELETE FROM public.imports;

-- 5. Pending alerts (FK → loans + borrowers)
DELETE FROM public.pending_alerts;

-- 6. Borrower aliases (CASCADE on borrower delete, but explicit)
DELETE FROM public.borrower_aliases;

-- 7. Loans (FK → borrowers + agents). Clear self-referencing merged_into_loan_id first
--    so we don't run into FK constraint issues.
UPDATE public.loans SET merged_into_loan_id = NULL WHERE merged_into_loan_id IS NOT NULL;
DELETE FROM public.loans;

-- 8. Borrowers (FK → agents)
DELETE FROM public.borrowers;

-- 9. (OPTIONAL) Wipe audit logs too — uncomment the line below if desired.
--    Recommendation: KEEP these for compliance / handover trail.
-- DELETE FROM public.audit_logs;

-- 9b. ALWAYS wipe MERGE_LOAN / MERGE_BORROWERS audit entries — they reference
--     borrower/loan IDs that no longer exist after this cleanup, and would
--     otherwise show up as orphaned rows on the Merges page.
DELETE FROM public.audit_logs WHERE action IN ('MERGE_LOAN', 'MERGE_BORROWERS');

-- 10. (OPTIONAL) Reset agents — uncomment ONLY if you want a fully blank slate.
-- DELETE FROM public.agents;

COMMIT;

-- ============================================================
-- Post-cleanup sanity check
-- ============================================================
SELECT
  (SELECT COUNT(*) FROM public.borrowers)         AS borrowers,
  (SELECT COUNT(*) FROM public.loans)             AS loans,
  (SELECT COUNT(*) FROM public.imports)           AS imports,
  (SELECT COUNT(*) FROM public.import_rows)       AS import_rows,
  (SELECT COUNT(*) FROM public.daily_reports)     AS daily_reports,
  (SELECT COUNT(*) FROM public.collections)       AS collections,
  (SELECT COUNT(*) FROM public.pending_alerts)    AS pending_alerts,
  (SELECT COUNT(*) FROM public.borrower_aliases)  AS aliases,
  (SELECT COUNT(*) FROM public.agents)            AS agents_kept,
  (SELECT COUNT(*) FROM public.users)             AS users_kept;
-- Expected: zeros for the wiped tables, current counts for agents/users.
