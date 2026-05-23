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
-- Migration 002 — Atomic commit with inline resolutions
-- Date: 2026-05-16
--
-- Adds the `commit_import_with_resolutions` RPC. It accepts a
-- JSONB array of resolutions (one per import row) and processes
-- them atomically:
--   - "create" rows → insert borrower + placeholder loan, then
--     update the import_row's matched_loan_id
--   - "match" rows  → set override_loan_id from the payload
--   - "skip" rows   → status='skipped'
-- After all resolutions are applied, calls the existing commit
-- logic. Wrapped in a single transaction — any failure rolls
-- back the whole import including newly-created borrowers.
--
-- Idempotent: safe to re-run on already-migrated DBs.
-- ============================================================

CREATE OR REPLACE FUNCTION public.commit_import_with_resolutions(
  p_import_id   UUID,
  p_user_id     UUID,
  p_resolutions JSONB
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_import        public.imports%ROWTYPE;
  v_resolution    JSONB;
  v_row_id        UUID;
  v_type          TEXT;
  v_new_borrower  UUID;
  v_new_loan      UUID;
  v_target_loan   UUID;
  v_name          TEXT;
  v_phone         TEXT;
  v_route         INTEGER;
  v_principal     DECIMAL(12,2);
  v_route_clash   INTEGER;
  v_seen_routes   INTEGER[];
  v_report_id     UUID;
  v_total_amount  DECIMAL(12,2) := 0;
  v_total_cash    DECIMAL(12,2) := 0;
  v_total_gpay    DECIMAL(12,2) := 0;
  v_collected_cnt INTEGER := 0;
  v_pending_cnt   INTEGER := 0;
  v_created_cnt   INTEGER := 0;
  v_skipped_cnt   INTEGER := 0;
  v_row           public.import_rows%ROWTYPE;
  v_loan          public.loans%ROWTYPE;
  v_bal_before    DECIMAL(12,2);
  v_bal_after     DECIMAL(12,2);
  v_eff_loan_id   UUID;
  v_eff_amount    DECIMAL(12,2);
BEGIN
  -- Lock the import row
  SELECT * INTO v_import FROM public.imports WHERE id = p_import_id FOR UPDATE;
  IF v_import.id IS NULL THEN
    RAISE EXCEPTION 'Import % not found', p_import_id;
  END IF;
  IF v_import.status = 'committed' THEN
    RAISE EXCEPTION 'Import % has already been committed', p_import_id;
  END IF;

  -- ── Phase 1: Validate all "create" resolutions for route conflicts ──
  v_seen_routes := ARRAY[]::INTEGER[];

  FOR v_resolution IN SELECT * FROM jsonb_array_elements(p_resolutions)
  LOOP
    v_type := v_resolution->>'type';
    IF v_type = 'create' THEN
      v_route := NULLIF(v_resolution->>'newRouteNumber', '')::INTEGER;
      IF v_route IS NOT NULL THEN
        -- Duplicate within this commit?
        IF v_route = ANY(v_seen_routes) THEN
          RAISE EXCEPTION 'Route #% is used by two new borrowers in this import. Pick different routes.', v_route;
        END IF;
        v_seen_routes := array_append(v_seen_routes, v_route);

        -- Existing active loan at this agent with same route?
        SELECT COUNT(*) INTO v_route_clash
        FROM public.loans
        WHERE agent_id = v_import.agent_id
          AND route_number = v_route
          AND status = 'ACTIVE';

        IF v_route_clash > 0 THEN
          RAISE EXCEPTION 'Route #% already exists at this agent. Match the existing loan instead of creating a new borrower.', v_route;
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- ── Phase 2: Apply resolutions to import_rows ──
  FOR v_resolution IN SELECT * FROM jsonb_array_elements(p_resolutions)
  LOOP
    v_row_id := (v_resolution->>'rowId')::UUID;
    v_type   := v_resolution->>'type';

    IF v_type = 'skip' THEN
      UPDATE public.import_rows
      SET status = 'skipped', updated_at = NOW()
      WHERE id = v_row_id;
      v_skipped_cnt := v_skipped_cnt + 1;

    ELSIF v_type = 'match' THEN
      v_target_loan := (v_resolution->>'targetLoanId')::UUID;
      UPDATE public.import_rows
      SET override_loan_id = v_target_loan,
          status = 'matched',
          updated_at = NOW()
      WHERE id = v_row_id;

    ELSIF v_type = 'create' THEN
      v_name      := v_resolution->>'newBorrowerName';
      v_phone     := NULLIF(v_resolution->>'newBorrowerPhone', '');
      v_route     := NULLIF(v_resolution->>'newRouteNumber', '')::INTEGER;
      v_principal := COALESCE((v_resolution->>'newPrincipal')::DECIMAL(12,2), 0);

      IF v_name IS NULL OR length(trim(v_name)) = 0 THEN
        RAISE EXCEPTION 'Cannot create borrower with empty name (row %)', v_row_id;
      END IF;

      -- Create borrower
      INSERT INTO public.borrowers (name, phone, agent_id, created_by)
      VALUES (trim(v_name), v_phone, v_import.agent_id, p_user_id)
      RETURNING id INTO v_new_borrower;

      -- Create placeholder loan
      INSERT INTO public.loans (
        borrower_id, agent_id, route_number, frequency_tag,
        principal_amount, total_payable, daily_installment,
        opening_balance, current_balance, status, start_date,
        remarks, created_by
      ) VALUES (
        v_new_borrower, v_import.agent_id, v_route, 'DAILY',
        v_principal, v_principal, 0,
        v_principal, v_principal, 'ACTIVE', v_import.report_date,
        format('Auto-created from WhatsApp import on %s. Set real loan amounts via the Editable Ledger.', v_import.report_date),
        p_user_id
      )
      RETURNING id INTO v_new_loan;

      -- Update the import_row to match the new loan
      UPDATE public.import_rows
      SET override_loan_id     = v_new_loan,
          matched_borrower_id  = v_new_borrower,
          status               = 'matched',
          updated_at           = NOW()
      WHERE id = v_row_id;

      v_created_cnt := v_created_cnt + 1;
    END IF;
  END LOOP;

  -- ── Phase 3: Inline commit logic (same as commit_import) ──
  INSERT INTO public.daily_reports (import_id, agent_id, report_date, committed_by, committed_at)
  VALUES (p_import_id, v_import.agent_id, v_import.report_date, p_user_id, NOW())
  RETURNING id INTO v_report_id;

  FOR v_row IN
    SELECT * FROM public.import_rows
    WHERE import_id = p_import_id
    AND   status IN ('matched', 'verified')
    ORDER BY line_number
  LOOP
    v_eff_loan_id := COALESCE(v_row.override_loan_id, v_row.matched_loan_id);
    v_eff_amount  := COALESCE(v_row.override_amount, v_row.parsed_amount, 0);

    SELECT * INTO v_loan FROM public.loans WHERE id = v_eff_loan_id FOR UPDATE;
    IF v_loan.id IS NULL THEN CONTINUE; END IF;

    v_bal_before := v_loan.current_balance;
    v_bal_after  := GREATEST(0, v_loan.current_balance - v_eff_amount);

    INSERT INTO public.collections (
      report_id, import_row_id, loan_id, borrower_id, agent_id,
      collection_date, amount_paid, payment_method, is_pending,
      balance_before, balance_after, recorded_by
    ) VALUES (
      v_report_id, v_row.id, v_eff_loan_id, v_loan.borrower_id, v_import.agent_id,
      v_import.report_date, v_eff_amount, COALESCE(v_row.parsed_payment_method, 'CASH'),
      v_row.is_pending, v_bal_before, v_bal_after, p_user_id
    );

    UPDATE public.loans
    SET current_balance = v_bal_after, updated_at = NOW()
    WHERE id = v_eff_loan_id;

    IF NOT v_row.is_pending THEN
      v_total_amount  := v_total_amount  + v_eff_amount;
      v_collected_cnt := v_collected_cnt + 1;
      IF COALESCE(v_row.parsed_payment_method, 'CASH') = 'GPAY' THEN
        v_total_gpay := v_total_gpay + v_eff_amount;
      ELSE
        v_total_cash := v_total_cash + v_eff_amount;
      END IF;
    ELSE
      v_pending_cnt := v_pending_cnt + 1;
    END IF;

    UPDATE public.import_rows SET status = 'verified', updated_at = NOW() WHERE id = v_row.id;
  END LOOP;

  UPDATE public.daily_reports
  SET total_collected  = v_total_amount,
      cash_total       = v_total_cash,
      gpay_total       = v_total_gpay,
      total_borrowers  = (SELECT COUNT(*) FROM public.import_rows WHERE import_id = p_import_id),
      collected_count  = v_collected_cnt,
      pending_count    = v_pending_cnt
  WHERE id = v_report_id;

  UPDATE public.imports
  SET status       = 'committed',
      total_amount = v_total_amount,
      matched_rows = v_collected_cnt,
      updated_at   = NOW()
  WHERE id = p_import_id;

  -- Audit log
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
  VALUES (
    p_user_id, 'COMMIT_IMPORT_WITH_RESOLUTIONS', 'imports', p_import_id,
    jsonb_build_object(
      'report_id',         v_report_id,
      'total_collected',   v_total_amount,
      'collected_count',   v_collected_cnt,
      'pending_count',     v_pending_cnt,
      'borrowers_created', v_created_cnt,
      'rows_skipped',      v_skipped_cnt
    )
  );

  RETURN jsonb_build_object(
    'success',           true,
    'report_id',         v_report_id,
    'total_collected',   v_total_amount,
    'collected_count',   v_collected_cnt,
    'pending_count',     v_pending_cnt,
    'borrowers_created', v_created_cnt,
    'rows_skipped',      v_skipped_cnt
  );
END;
$$;
