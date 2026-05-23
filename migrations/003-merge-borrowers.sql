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
-- Migration 003 — Borrower-level merge
-- Date: 2026-05-16
--
-- Adds the `merge_borrowers` RPC. Consolidates a duplicate
-- borrower record into a target borrower atomically:
--
--   • Merges the source's single ACTIVE loan into the target's
--     ACTIVE loan (using the same logic as merge_loans)
--   • Reassigns all CLOSED/MERGED/DEFAULTED loans of the source
--     to the target (so loan history lives on one borrower page)
--   • Reassigns all collections.borrower_id from source to target
--     (collections.agent_id stays as-is — preserves agent history)
--   • Reassigns all aliases of the source to the target, AND adds
--     the source's name itself as an alias of the target
--   • Soft-deletes the source borrower (is_active = false)
--   • Single audit log entry
--
-- Constraints (defaults from product spec):
--   - Source borrower must have AT MOST ONE active loan
--   - Target loan and source loan can be at different agents;
--     surviving loan stays at the target's agent
--   - Operation is one-way (no auto-undo)
--
-- Idempotent: CREATE OR REPLACE.
-- ============================================================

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
BEGIN
  -- Sanity checks
  IF p_source_borrower_id = p_target_borrower_id THEN
    RAISE EXCEPTION 'Source and target borrower must be different';
  END IF;

  -- Lock both borrowers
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

  -- Source must have at most one ACTIVE loan
  SELECT COUNT(*) INTO v_active_count
  FROM public.loans
  WHERE borrower_id = p_source_borrower_id AND status = 'ACTIVE';

  IF v_active_count > 1 THEN
    RAISE EXCEPTION 'Source borrower has % active loans. Close or merge extras first, then merge the borrower.', v_active_count;
  END IF;

  -- Target should have at most one ACTIVE loan that we'll absorb into.
  -- (If target has 0 active loans, we just reassign the source's active loan
  -- without merging balances — equivalent to "move loan to other borrower".)
  SELECT * INTO v_target_loan
  FROM public.loans
  WHERE borrower_id = p_target_borrower_id AND status = 'ACTIVE'
  ORDER BY created_at ASC
  LIMIT 1
  FOR UPDATE;

  -- Find the source's single active loan (if any)
  SELECT * INTO v_source_loan
  FROM public.loans
  WHERE borrower_id = p_source_borrower_id AND status = 'ACTIVE'
  LIMIT 1
  FOR UPDATE;

  -- ── Phase 1: Merge active loans (if both exist) ──
  IF v_source_loan.id IS NOT NULL AND v_target_loan.id IS NOT NULL THEN
    v_new_balance := v_target_loan.current_balance + v_source_loan.current_balance + p_top_up_amount;

    v_audit_note := format(
      'BORROWER MERGE: Loan #%s (Bal ₹%s) of "%s" merged into Loan #%s (Bal ₹%s) of "%s". Top-up ₹%s. New Bal ₹%s. %s',
      v_source_loan.route_number, v_source_loan.current_balance, v_source_borrower.name,
      v_target_loan.route_number, v_target_loan.current_balance, v_target_borrower.name,
      p_top_up_amount, v_new_balance, COALESCE(p_remarks, '')
    );

    -- Update target loan balance
    UPDATE public.loans
    SET current_balance = v_new_balance,
        total_payable   = total_payable + v_source_loan.current_balance + p_top_up_amount,
        remarks         = COALESCE(remarks, '') || E'\n' || v_audit_note,
        updated_at      = NOW()
    WHERE id = v_target_loan.id;

    -- Close source loan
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
    -- Target has no active loan: just move the source's active loan to the target borrower.
    -- Survivor's agent is the target's agent (defaults rule #2).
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
    -- Source has no active loan: nothing to merge balances; just reassign history.
    v_audit_note := format('BORROWER MERGE: "%s" merged into "%s" (no active loans to combine)', v_source_borrower.name, v_target_borrower.name);
  END IF;

  -- ── Phase 2: Reassign all NON-active loans (closed/merged/defaulted history) ──
  WITH updated AS (
    UPDATE public.loans
    SET borrower_id = p_target_borrower_id,
        updated_at  = NOW()
    WHERE borrower_id = p_source_borrower_id
      AND status != 'ACTIVE'
    RETURNING id
  )
  SELECT v_loans_reassigned + COUNT(*) INTO v_loans_reassigned FROM updated;

  -- ── Phase 3: Reassign all collections (keep agent_id intact) ──
  WITH updated AS (
    UPDATE public.collections
    SET borrower_id = p_target_borrower_id
    WHERE borrower_id = p_source_borrower_id
    RETURNING id
  )
  SELECT COUNT(*) INTO v_collections_reassigned FROM updated;

  -- ── Phase 4: Reassign aliases + add source name as alias ──
  WITH updated AS (
    UPDATE public.borrower_aliases
    SET borrower_id = p_target_borrower_id
    WHERE borrower_id = p_source_borrower_id
    RETURNING id
  )
  SELECT COUNT(*) INTO v_aliases_reassigned FROM updated;

  -- Add the source's name as an alias of the target (best-effort, ignore conflicts)
  BEGIN
    INSERT INTO public.borrower_aliases (borrower_id, alias_name)
    VALUES (p_target_borrower_id, v_source_borrower.name);
  EXCEPTION WHEN unique_violation THEN
    -- Alias already exists, that's fine
    NULL;
  END;

  -- ── Phase 5: Soft-delete source borrower ──
  UPDATE public.borrowers
  SET is_active  = FALSE,
      updated_at = NOW()
  WHERE id = p_source_borrower_id;

  -- ── Phase 6: Audit log ──
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
  VALUES (
    p_user_id,
    'MERGE_BORROWERS',
    'borrowers',
    p_source_borrower_id,
    jsonb_build_object(
      'source_borrower_id',   p_source_borrower_id,
      'source_name',          v_source_borrower.name,
      'target_borrower_id',   p_target_borrower_id,
      'target_name',          v_target_borrower.name,
      'source_loan_id',       v_source_loan.id,
      'target_loan_id',       v_target_loan.id,
      'source_balance',       COALESCE(v_source_loan.current_balance, 0),
      'target_balance_before', COALESCE(v_target_loan.current_balance, 0),
      'top_up_amount',        p_top_up_amount
    ),
    jsonb_build_object(
      'new_target_balance',     v_new_balance,
      'loans_reassigned',       v_loans_reassigned,
      'collections_reassigned', v_collections_reassigned,
      'aliases_reassigned',     v_aliases_reassigned,
      'note',                   v_audit_note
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
