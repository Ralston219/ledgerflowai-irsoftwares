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
-- Migration 010 — Add DELETE policies for daily_reports & collections
-- Date: 2026-05-21
-- Purpose: Allow the deleteImportAction to remove committed imports
--          by deleting their collections and daily_reports.
--
-- Safe to run multiple times (uses IF NOT EXISTS via DO block).
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'daily_reports' AND policyname = 'auth_delete_daily_reports'
  ) THEN
    CREATE POLICY "auth_delete_daily_reports"
      ON public.daily_reports
      FOR DELETE TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'collections' AND policyname = 'auth_delete_collections'
  ) THEN
    CREATE POLICY "auth_delete_collections"
      ON public.collections
      FOR DELETE TO authenticated
      USING (true);
  END IF;
END $$;
