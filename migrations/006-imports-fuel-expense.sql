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
-- Migration 006 — Add fuel_expense + reported_gpay to imports table
-- Date: 2026-05-16
--
-- The WhatsApp parser extracts fuel expense and GPay totals from
-- the agent's summary line (e.g. "Total=71150Gpay=6100Fuel=150Balance=64900").
-- These need to be persisted on the import so the commit RPCs can
-- write them to daily_reports.fuel_expense and daily_reports.gpay_total.
--
-- Previously fuel_expense was always 0 in daily_reports because the
-- commit RPCs had no way to receive it.
--
-- Idempotent: uses IF NOT EXISTS / CREATE OR REPLACE.
-- ============================================================

-- Add columns to imports table (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'imports' AND column_name = 'fuel_expense'
  ) THEN
    ALTER TABLE public.imports ADD COLUMN fuel_expense DECIMAL(12,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'imports' AND column_name = 'reported_gpay'
  ) THEN
    ALTER TABLE public.imports ADD COLUMN reported_gpay DECIMAL(12,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'imports' AND column_name = 'reported_total'
  ) THEN
    ALTER TABLE public.imports ADD COLUMN reported_total DECIMAL(12,2) DEFAULT 0;
  END IF;
END $$;

-- ============================================================
-- Re-create commit_import to use fuel_expense from imports
-- ============================================================
CREATE OR REPLACE FUNCTION public.commit_import(
  p_import_id  UUID,
  p_user_id    UUID
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_import        public.imports%ROWTYPE;
  v_report_id     UUID;
  v_row           public.import_rows%ROWTYPE;
  v_loan          public.loans%ROWTYPE;
  v_bal_before    DECIMAL(12,2);
  v_bal_after     DECIMAL(12,2);
  v_total_cash    DECIMAL(12,2) := 0;
  v_total_gpay    DECIMAL(12,2) := 0;
  v_total_amount  DECIMAL(12,2) := 0;
  v_collected_cnt INTEGER := 0;
  v_pending_cnt   INTEGER := 0;
BEGIN
  SELECT * INTO v_import FROM public.imports WHERE id = p_import_id FOR UPDATE;
  IF v_import.id IS NULL THEN
    RAISE EXCEPTION 'Import % not found', p_import_id;
  END IF;
  IF v_import.status = 'committed' THEN
    RAISE EXCEPTION 'Import % has already been committed', p_import_id;
  END IF;

  -- Create daily report record
  INSERT INTO public.daily_reports (import_id, agent_id, report_date, committed_by, committed_at)
  VALUES (p_import_id, v_import.agent_id, v_import.report_date, p_user_id, NOW())
  RETURNING id INTO v_report_id;

  -- Process each verified/matched row
  FOR v_row IN
    SELECT * FROM public.import_rows
    WHERE import_id = p_import_id
    AND   status IN ('matched', 'verified')
    ORDER BY line_number
  LOOP
    DECLARE v_effective_loan_id UUID := COALESCE(v_row.override_loan_id, v_row.matched_loan_id);
    DECLARE v_effective_amount   DECIMAL(12,2) := COALESCE(v_row.override_amount, v_row.parsed_amount, 0);
    BEGIN
      SELECT * INTO v_loan FROM public.loans WHERE id = v_effective_loan_id FOR UPDATE;
      IF v_loan.id IS NULL THEN CONTINUE; END IF;

      v_bal_before := v_loan.current_balance;
      v_bal_after  := v_loan.current_balance - v_effective_amount;

      INSERT INTO public.collections (
        report_id, import_row_id, loan_id, borrower_id, agent_id,
        collection_date, amount_paid, payment_method, is_pending,
        balance_before, balance_after, recorded_by
      ) VALUES (
        v_report_id, v_row.id, v_effective_loan_id, v_loan.borrower_id,
        v_import.agent_id, v_import.report_date, v_effective_amount,
        COALESCE(v_row.parsed_payment_method, 'CASH'), v_row.is_pending,
        v_bal_before, v_bal_after, p_user_id
      );

      UPDATE public.loans
      SET current_balance = v_bal_after, updated_at = NOW()
      WHERE id = v_effective_loan_id;

      IF NOT v_row.is_pending THEN
        v_total_amount := v_total_amount + v_effective_amount;
        v_collected_cnt := v_collected_cnt + 1;
        IF COALESCE(v_row.parsed_payment_method, 'CASH') = 'GPAY' THEN
          v_total_gpay := v_total_gpay + v_effective_amount;
        ELSE
          v_total_cash := v_total_cash + v_effective_amount;
        END IF;
      ELSE
        v_pending_cnt := v_pending_cnt + 1;
      END IF;

      UPDATE public.import_rows SET status = 'verified', updated_at = NOW() WHERE id = v_row.id;
    END;
  END LOOP;

  -- Update the daily report with totals + fuel from the import record
  UPDATE public.daily_reports
  SET
    total_collected  = v_total_amount,
    cash_total       = v_total_cash,
    gpay_total       = v_total_gpay,
    fuel_expense     = COALESCE(v_import.fuel_expense, 0),
    total_borrowers  = (SELECT COUNT(*) FROM public.import_rows
                        WHERE import_id = p_import_id AND status <> 'skipped'),
    collected_count  = v_collected_cnt,
    pending_count    = v_pending_cnt
  WHERE id = v_report_id;

  -- Mark import as committed
  UPDATE public.imports
  SET status = 'committed', total_amount = v_total_amount,
      matched_rows = v_collected_cnt, updated_at = NOW()
  WHERE id = p_import_id;

  -- Audit log
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
  VALUES (
    p_user_id, 'COMMIT_IMPORT', 'imports', p_import_id,
    jsonb_build_object(
      'report_id',       v_report_id,
      'total_amount',    v_total_amount,
      'collected_count', v_collected_cnt,
      'pending_count',   v_pending_cnt,
      'fuel_expense',    COALESCE(v_import.fuel_expense, 0)
    )
  );

  RETURN jsonb_build_object(
    'success',         true,
    'report_id',       v_report_id,
    'total_collected', v_total_amount,
    'collected_count', v_collected_cnt,
    'pending_count',   v_pending_cnt
  );
END;
$$;

-- ============================================================
-- Re-create commit_import_with_resolutions to use fuel_expense
-- ============================================================
-- (The full function is in migration 004; we just patch the
-- daily_reports UPDATE to include fuel_expense from imports.)
-- We re-create the entire function for idempotency.
CREATE OR REPLACE FUNCTION public.commit_import_with_resolutions(
  p_import_id   UUID,
  p_user_id     UUID,
  p_resolutions JSONB DEFAULT '[]'::JSONB
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_import        public.imports%ROWTYPE;
  v_report_id     UUID;
  v_row           public.import_rows%ROWTYPE;
  v_loan          public.loans%ROWTYPE;
  v_bal_before    DECIMAL(12,2);
  v_bal_after     DECIMAL(12,2);
  v_total_cash    DECIMAL(12,2) := 0;
  v_total_gpay    DECIMAL(12,2) := 0;
  v_total_amount  DECIMAL(12,2) := 0;
  v_collected_cnt INTEGER := 0;
  v_pending_cnt   INTEGER := 0;
  v_resolution    JSONB;
  v_row_id        UUID;
  v_action        TEXT;
  v_target_loan   UUID;
  v_new_borrower  JSONB;
BEGIN
  SELECT * INTO v_import FROM public.imports WHERE id = p_import_id FOR UPDATE;
  IF v_import.id IS NULL THEN
    RAISE EXCEPTION 'Import % not found', p_import_id;
  END IF;
  IF v_import.status = 'committed' THEN
    RAISE EXCEPTION 'Import % has already been committed', p_import_id;
  END IF;

  -- ── Phase 1: Apply resolutions ──
  FOR v_resolution IN SELECT * FROM jsonb_array_elements(p_resolutions)
  LOOP
    v_row_id     := (v_resolution ->> 'rowId')::UUID;
    v_action     := v_resolution ->> 'action';
    v_target_loan := (v_resolution ->> 'targetLoanId')::UUID;
    v_new_borrower := v_resolution -> 'newBorrower';

    IF v_action = 'skip' THEN
      UPDATE public.import_rows SET status = 'skipped', updated_at = NOW()
      WHERE id = v_row_id AND import_id = p_import_id;

    ELSIF v_action = 'match' AND v_target_loan IS NOT NULL THEN
      UPDATE public.import_rows
      SET override_loan_id = v_target_loan, status = 'matched', updated_at = NOW()
      WHERE id = v_row_id AND import_id = p_import_id;

    ELSIF v_action = 'create' AND v_new_borrower IS NOT NULL THEN
      DECLARE
        v_new_borrower_id UUID;
        v_new_loan_id     UUID;
        v_route           INTEGER := (v_new_borrower ->> 'routeNumber')::INTEGER;
        v_principal       DECIMAL(12,2) := COALESCE((v_new_borrower ->> 'principal')::DECIMAL, 0);
        v_name            TEXT := v_new_borrower ->> 'name';
        v_phone           TEXT := v_new_borrower ->> 'phone';
      BEGIN
        INSERT INTO public.borrowers (name, phone, agent_id, is_active)
        VALUES (v_name, v_phone, v_import.agent_id, TRUE)
        RETURNING id INTO v_new_borrower_id;

        INSERT INTO public.loans (
          borrower_id, agent_id, route_number, frequency_tag,
          principal_amount, total_payable, daily_installment,
          opening_balance, current_balance, status, start_date
        ) VALUES (
          v_new_borrower_id, v_import.agent_id, v_route, 'DAILY',
          v_principal, v_principal, 0,
          v_principal, v_principal, 'ACTIVE', v_import.report_date
        )
        RETURNING id INTO v_new_loan_id;

        UPDATE public.import_rows
        SET override_loan_id = v_new_loan_id,
            matched_borrower_id = v_new_borrower_id,
            status = 'matched', updated_at = NOW()
        WHERE id = v_row_id AND import_id = p_import_id;
      END;
    END IF;
  END LOOP;

  -- ── Phase 2: Commit (same as commit_import) ──
  INSERT INTO public.daily_reports (import_id, agent_id, report_date, committed_by, committed_at)
  VALUES (p_import_id, v_import.agent_id, v_import.report_date, p_user_id, NOW())
  RETURNING id INTO v_report_id;

  FOR v_row IN
    SELECT * FROM public.import_rows
    WHERE import_id = p_import_id
    AND   status IN ('matched', 'verified')
    ORDER BY line_number
  LOOP
    DECLARE v_effective_loan_id UUID := COALESCE(v_row.override_loan_id, v_row.matched_loan_id);
    DECLARE v_effective_amount   DECIMAL(12,2) := COALESCE(v_row.override_amount, v_row.parsed_amount, 0);
    BEGIN
      SELECT * INTO v_loan FROM public.loans WHERE id = v_effective_loan_id FOR UPDATE;
      IF v_loan.id IS NULL THEN CONTINUE; END IF;

      v_bal_before := v_loan.current_balance;
      v_bal_after  := v_loan.current_balance - v_effective_amount;

      INSERT INTO public.collections (
        report_id, import_row_id, loan_id, borrower_id, agent_id,
        collection_date, amount_paid, payment_method, is_pending,
        balance_before, balance_after, recorded_by
      ) VALUES (
        v_report_id, v_row.id, v_effective_loan_id, v_loan.borrower_id,
        v_import.agent_id, v_import.report_date, v_effective_amount,
        COALESCE(v_row.parsed_payment_method, 'CASH'), v_row.is_pending,
        v_bal_before, v_bal_after, p_user_id
      );

      UPDATE public.loans
      SET current_balance = v_bal_after, updated_at = NOW()
      WHERE id = v_effective_loan_id;

      IF NOT v_row.is_pending THEN
        v_total_amount := v_total_amount + v_effective_amount;
        v_collected_cnt := v_collected_cnt + 1;
        IF COALESCE(v_row.parsed_payment_method, 'CASH') = 'GPAY' THEN
          v_total_gpay := v_total_gpay + v_effective_amount;
        ELSE
          v_total_cash := v_total_cash + v_effective_amount;
        END IF;
      ELSE
        v_pending_cnt := v_pending_cnt + 1;
      END IF;

      UPDATE public.import_rows SET status = 'verified', updated_at = NOW() WHERE id = v_row.id;
    END;
  END LOOP;

  -- FIX: include fuel_expense from the imports record
  UPDATE public.daily_reports
  SET total_collected = v_total_amount,
      cash_total      = v_total_cash,
      gpay_total      = v_total_gpay,
      fuel_expense    = COALESCE(v_import.fuel_expense, 0),
      total_borrowers = (SELECT COUNT(*) FROM public.import_rows
                         WHERE import_id = p_import_id AND status <> 'skipped'),
      collected_count = v_collected_cnt,
      pending_count   = v_pending_cnt
  WHERE id = v_report_id;

  UPDATE public.imports
  SET status = 'committed', total_amount = v_total_amount,
      matched_rows = v_collected_cnt, updated_at = NOW()
  WHERE id = p_import_id;

  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
  VALUES (
    p_user_id, 'COMMIT_IMPORT_WITH_RESOLUTIONS', 'imports', p_import_id,
    jsonb_build_object(
      'report_id', v_report_id, 'total_collected', v_total_amount,
      'collected_count', v_collected_cnt, 'pending_count', v_pending_cnt,
      'fuel_expense', COALESCE(v_import.fuel_expense, 0)
    )
  );

  RETURN jsonb_build_object(
    'success',         TRUE,
    'report_id',       v_report_id,
    'total_collected', v_total_amount,
    'collected_count', v_collected_cnt,
    'pending_count',   v_pending_cnt
  );
END;
$$;
