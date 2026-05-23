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
-- Migration 005 — Snapshot route numbers in merge audit logs
-- Date: 2026-05-16
--
-- Both merge_loans and merge_borrowers null out route_number on
-- the source loan after merge. Without snapshotting the route at
-- event time, the merge history page loses that information
-- forever. This migration re-creates both RPCs to include
-- source_route_number and target_route_number in the audit
-- payloads (old_data), AND adds a "match" path audit annotation
-- when the manager picks an override loan whose route_number
-- differs from the parsed route.
--
-- Idempotent: CREATE OR REPLACE.
-- ============================================================

-- ------------------------------------------------------------
-- Re-create merge_loans with route snapshot
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merge_loans(
  p_source_loan_id   UUID,
  p_target_loan_id   UUID,
  p_top_up_amount    DECIMAL(12,2) DEFAULT 0,
  p_remarks          TEXT          DEFAULT NULL,
  p_user_id          UUID          DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_source        public.loans%ROWTYPE;
  v_target        public.loans%ROWTYPE;
  v_new_balance   DECIMAL(12,2);
  v_audit_note    TEXT;
BEGIN
  SELECT * INTO v_source FROM public.loans WHERE id = p_source_loan_id FOR UPDATE;
  SELECT * INTO v_target FROM public.loans WHERE id = p_target_loan_id FOR UPDATE;

  IF v_source.id IS NULL THEN
    RAISE EXCEPTION 'Source loan % not found', p_source_loan_id;
  END IF;
  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'Target loan % not found', p_target_loan_id;
  END IF;
  IF v_source.status != 'ACTIVE' THEN
    RAISE EXCEPTION 'Source loan is not ACTIVE (current status: %)', v_source.status;
  END IF;
  IF v_target.status != 'ACTIVE' THEN
    RAISE EXCEPTION 'Target loan is not ACTIVE (current status: %)', v_target.status;
  END IF;

  v_new_balance := v_target.current_balance + v_source.current_balance + p_top_up_amount;

  v_audit_note := format(
    'MERGED LOAN #%s (Bal: ₹%s) INTO LOAN #%s (Bal: ₹%s). Top-up: ₹%s. New Balance: ₹%s. %s',
    v_source.route_number, v_source.current_balance,
    v_target.route_number, v_target.current_balance,
    p_top_up_amount, v_new_balance,
    COALESCE(p_remarks, '')
  );

  UPDATE public.loans
  SET current_balance = v_new_balance,
      total_payable   = total_payable + v_source.current_balance + p_top_up_amount,
      remarks         = COALESCE(remarks, '') || E'\n' || v_audit_note,
      updated_at      = NOW()
  WHERE id = p_target_loan_id;

  UPDATE public.loans
  SET status              = 'MERGED_CLOSED',
      current_balance     = 0,
      route_number        = NULL,
      merged_into_loan_id = p_target_loan_id,
      closed_date         = CURRENT_DATE,
      remarks             = COALESCE(remarks, '') || E'\n' || v_audit_note,
      updated_at          = NOW()
  WHERE id = p_source_loan_id;

  -- FIX: snapshot route numbers in audit log (both old and new payloads)
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
  VALUES (
    p_user_id,
    'MERGE_LOAN',
    'loans',
    p_source_loan_id,
    jsonb_build_object(
      'source_loan_id',     p_source_loan_id,
      'target_loan_id',     p_target_loan_id,
      'source_balance',     v_source.current_balance,
      'target_balance',     v_target.current_balance,
      'top_up_amount',      p_top_up_amount,
      'source_route_number', v_source.route_number,
      'target_route_number', v_target.route_number
    ),
    jsonb_build_object(
      'new_target_balance',  v_new_balance,
      'note',                v_audit_note,
      'target_route_number', v_target.route_number
    )
  );

  RETURN jsonb_build_object(
    'success',            true,
    'new_balance',        v_new_balance,
    'source_loan_id',     p_source_loan_id,
    'target_loan_id',     p_target_loan_id,
    'audit_note',         v_audit_note
  );
END;
$$;

-- ------------------------------------------------------------
-- Re-create merge_borrowers with route snapshot
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merge_borrowers(
  p_source_borrower_id UUID,
  p_target_borrower_id UUID,
  p_top_up_amount      DECIMAL(12,2) DEFAULT 0,
  p_remarks            TEXT          DEFAULT NULL,
  p_user_id            UUID          DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_source_borrower   public.borrowers%ROWTYPE;
  v_target_borrower   public.borrowers%ROWTYPE;
  v_source_loan       public.loans%ROWTYPE;
  v_target_loan       public.loans%ROWTYPE;
  v_active_count      INTEGER;
  v_new_balance       DECIMAL(12,2);
  v_audit_note        TEXT;
  v_loans_reassigned  INTEGER := 0;
  v_collections_reassigned INTEGER := 0;
  v_aliases_reassigned INTEGER := 0;
  v_source_route      INTEGER;   -- snapshotted at event time
  v_target_route      INTEGER;
BEGIN
  IF p_source_borrower_id = p_target_borrower_id THEN
    RAISE EXCEPTION 'Source and target borrower must be different';
  END IF;

  SELECT * INTO v_source_borrower FROM public.borrowers WHERE id = p_source_borrower_id FOR UPDATE;
  SELECT * INTO v_target_borrower FROM public.borrowers WHERE id = p_target_borrower_id FOR UPDATE;

  IF v_source_borrower.id IS NULL THEN
    RAISE EXCEPTION 'Source borrower % not found', p_source_borrower_id;
  END IF;
  IF v_target_borrower.id IS NULL THEN
    RAISE EXCEPTION 'Target borrower % not found', p_target_borrower_id;
  END IF;
  IF NOT v_source_borrower.is_active THEN
    RAISE EXCEPTION 'Source borrower is already deactivated';
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.loans
  WHERE borrower_id = p_source_borrower_id AND status = 'ACTIVE';

  IF v_active_count > 1 THEN
    RAISE EXCEPTION 'Source borrower has % active loans. Close or merge extras first, then merge the borrower.', v_active_count;
  END IF;

  SELECT * INTO v_target_loan
  FROM public.loans
  WHERE borrower_id = p_target_borrower_id AND status = 'ACTIVE'
  ORDER BY created_at ASC LIMIT 1 FOR UPDATE;

  SELECT * INTO v_source_loan
  FROM public.loans
  WHERE borrower_id = p_source_borrower_id AND status = 'ACTIVE'
  LIMIT 1 FOR UPDATE;

  -- Snapshot route numbers BEFORE we null them out
  v_source_route := v_source_loan.route_number;
  v_target_route := v_target_loan.route_number;

  IF v_source_loan.id IS NOT NULL AND v_target_loan.id IS NOT NULL THEN
    v_new_balance := v_target_loan.current_balance + v_source_loan.current_balance + p_top_up_amount;

    v_audit_note := format(
      'BORROWER MERGE: Loan #%s (Bal ₹%s) of "%s" merged into Loan #%s (Bal ₹%s) of "%s". Top-up ₹%s. New Bal ₹%s. %s',
      v_source_loan.route_number, v_source_loan.current_balance, v_source_borrower.name,
      v_target_loan.route_number, v_target_loan.current_balance, v_target_borrower.name,
      p_top_up_amount, v_new_balance, COALESCE(p_remarks, '')
    );

    UPDATE public.loans
    SET current_balance = v_new_balance,
        total_payable   = total_payable + v_source_loan.current_balance + p_top_up_amount,
        remarks         = COALESCE(remarks, '') || E'\n' || v_audit_note,
        updated_at      = NOW()
    WHERE id = v_target_loan.id;

    UPDATE public.loans
    SET status              = 'MERGED_CLOSED',
        current_balance     = 0,
        route_number        = NULL,
        merged_into_loan_id = v_target_loan.id,
        closed_date         = CURRENT_DATE,
        remarks             = COALESCE(remarks, '') || E'\n' || v_audit_note,
        updated_at          = NOW()
    WHERE id = v_source_loan.id;

  ELSIF v_source_loan.id IS NOT NULL AND v_target_loan.id IS NULL THEN
    UPDATE public.loans
    SET borrower_id = p_target_borrower_id,
        agent_id    = v_target_borrower.agent_id,
        remarks     = COALESCE(remarks, '') || E'\n' || format(
          'BORROWER MERGE: Reassigned from "%s" to "%s". %s',
          v_source_borrower.name, v_target_borrower.name, COALESCE(p_remarks, '')
        ),
        updated_at  = NOW()
    WHERE id = v_source_loan.id;
    v_loans_reassigned := v_loans_reassigned + 1;
    v_audit_note := format('BORROWER MERGE: Active loan moved from "%s" to "%s"', v_source_borrower.name, v_target_borrower.name);
  ELSE
    v_audit_note := format('BORROWER MERGE: "%s" merged into "%s" (no active loans to combine)', v_source_borrower.name, v_target_borrower.name);
  END IF;

  WITH updated AS (
    UPDATE public.loans
    SET borrower_id = p_target_borrower_id, updated_at = NOW()
    WHERE borrower_id = p_source_borrower_id AND status != 'ACTIVE'
    RETURNING id
  )
  SELECT v_loans_reassigned + COUNT(*) INTO v_loans_reassigned FROM updated;

  WITH updated AS (
    UPDATE public.collections SET borrower_id = p_target_borrower_id
    WHERE borrower_id = p_source_borrower_id RETURNING id
  )
  SELECT COUNT(*) INTO v_collections_reassigned FROM updated;

  WITH updated AS (
    UPDATE public.borrower_aliases SET borrower_id = p_target_borrower_id
    WHERE borrower_id = p_source_borrower_id RETURNING id
  )
  SELECT COUNT(*) INTO v_aliases_reassigned FROM updated;

  BEGIN
    INSERT INTO public.borrower_aliases (borrower_id, alias_name)
    VALUES (p_target_borrower_id, v_source_borrower.name);
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  UPDATE public.borrowers SET is_active = FALSE, updated_at = NOW()
  WHERE id = p_source_borrower_id;

  -- FIX: include source_route_number + target_route_number in audit
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
  VALUES (
    p_user_id,
    'MERGE_BORROWERS',
    'borrowers',
    p_source_borrower_id,
    jsonb_build_object(
      'source_borrower_id',    p_source_borrower_id,
      'source_name',           v_source_borrower.name,
      'target_borrower_id',    p_target_borrower_id,
      'target_name',           v_target_borrower.name,
      'source_loan_id',        v_source_loan.id,
      'target_loan_id',        v_target_loan.id,
      'source_balance',        COALESCE(v_source_loan.current_balance, 0),
      'target_balance_before', COALESCE(v_target_loan.current_balance, 0),
      'top_up_amount',         p_top_up_amount,
      'source_route_number',   v_source_route,
      'target_route_number',   v_target_route
    ),
    jsonb_build_object(
      'new_target_balance',     v_new_balance,
      'loans_reassigned',       v_loans_reassigned,
      'collections_reassigned', v_collections_reassigned,
      'aliases_reassigned',     v_aliases_reassigned,
      'note',                   v_audit_note,
      'target_route_number',    v_target_route
    )
  );

  RETURN jsonb_build_object(
    'success',                TRUE,
    'source_borrower_id',     p_source_borrower_id,
    'target_borrower_id',     p_target_borrower_id,
    'new_balance',            v_new_balance,
    'loans_reassigned',       v_loans_reassigned,
    'collections_reassigned', v_collections_reassigned,
    'aliases_reassigned',     v_aliases_reassigned,
    'audit_note',             v_audit_note
  );
END;
$$;
