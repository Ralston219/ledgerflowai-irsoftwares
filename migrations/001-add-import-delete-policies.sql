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
-- Migration 001 — Add DELETE policies for imports / import_rows
-- Date: 2026-05-12
-- Purpose: Unblock the Discard Draft flow on /import.
--
-- Root cause: RLS was enabled on imports and import_rows but only
-- SELECT / INSERT / UPDATE policies were created. DELETE calls from
-- `discardDraftImportAction` silently matched 0 rows and left the
-- draft in place, with no error visible to the user.
--
-- Safe to run multiple times (uses IF NOT EXISTS via DO block).
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'imports' AND policyname = 'auth_delete_imports'
  ) THEN
    CREATE POLICY "auth_delete_imports"
      ON public.imports
      FOR DELETE TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'import_rows' AND policyname = 'auth_delete_import_rows'
  ) THEN
    CREATE POLICY "auth_delete_import_rows"
      ON public.import_rows
      FOR DELETE TO authenticated
      USING (true);
  END IF;
END $$;
