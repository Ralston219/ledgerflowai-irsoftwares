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
-- Migration 008 — Auto-generate alerts from missed payments
-- Date: 2026-05-16
--
-- Adds a SECURITY DEFINER RPC that scans all ACTIVE loans and
-- generates alerts for:
--   1. MISSED_PAYMENTS — borrowers with N+ consecutive pending
--      collection days where N comes from system_settings.alert_pending_days
--   2. LARGE_BALANCE — active loans whose current_balance exceeds
--      system_settings.alert_large_balance
--
-- Idempotent: only inserts an alert if a matching open alert
-- doesn't already exist (same loan_id + type + still unresolved).
--
-- Returns counts so the UI can show "Created X new alerts".
-- ============================================================

CREATE OR REPLACE FUNCTION public.generate_alerts(
  p_user_id UUID DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_pending_days_threshold INTEGER;
  v_large_balance_threshold DECIMAL(12,2);
  v_missed_count INTEGER := 0;
  v_balance_count INTEGER := 0;
  v_loan RECORD;
  v_pending_count INTEGER;
BEGIN
  -- Read thresholds from system_settings (defaults if missing)
  SELECT COALESCE(NULLIF(value, '')::INTEGER, 3)
    INTO v_pending_days_threshold
    FROM public.system_settings WHERE key = 'alert_pending_days';
  IF v_pending_days_threshold IS NULL THEN v_pending_days_threshold := 3; END IF;

  SELECT COALESCE(NULLIF(value, '')::DECIMAL, 50000)
    INTO v_large_balance_threshold
    FROM public.system_settings WHERE key = 'alert_large_balance';
  IF v_large_balance_threshold IS NULL THEN v_large_balance_threshold := 50000; END IF;

  -- ── 1. MISSED_PAYMENTS ──
  -- For each ACTIVE loan, count how many of the LAST 14 distinct collection
  -- dates (across ALL agents) were "pending" for this loan.
  -- If pending count >= threshold AND no open MISSED_PAYMENT alert exists,
  -- create one.
  FOR v_loan IN
    SELECT l.id AS loan_id, l.borrower_id, l.agent_id, l.route_number,
           l.current_balance, b.name AS borrower_name
    FROM public.loans l
    JOIN public.borrowers b ON b.id = l.borrower_id
    WHERE l.status = 'ACTIVE'
  LOOP
    SELECT COUNT(*) INTO v_pending_count
    FROM public.collections c
    WHERE c.loan_id = v_loan.loan_id
      AND c.is_pending = TRUE
      AND c.collection_date >= CURRENT_DATE - INTERVAL '14 days';

    IF v_pending_count >= v_pending_days_threshold THEN
      -- Skip if we already have an open MISSED_PAYMENT alert for this loan
      IF NOT EXISTS (
        SELECT 1 FROM public.pending_alerts
        WHERE loan_id = v_loan.loan_id
          AND type = 'MISSED_PAYMENT'
          AND is_resolved = FALSE
      ) THEN
        INSERT INTO public.pending_alerts (
          type, severity, message, loan_id, borrower_id, agent_id
        ) VALUES (
          'MISSED_PAYMENT',
          CASE
            WHEN v_pending_count >= v_pending_days_threshold + 4 THEN 'critical'
            WHEN v_pending_count >= v_pending_days_threshold + 2 THEN 'high'
            ELSE 'medium'
          END,
          format('%s missed %s consecutive payments on Route #%s (Bal Rs.%s)',
                 v_loan.borrower_name, v_pending_count,
                 v_loan.route_number, v_loan.current_balance),
          v_loan.loan_id, v_loan.borrower_id, v_loan.agent_id
        );
        v_missed_count := v_missed_count + 1;
      END IF;
    END IF;

    -- ── 2. LARGE_BALANCE ──
    IF v_loan.current_balance >= v_large_balance_threshold THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.pending_alerts
        WHERE loan_id = v_loan.loan_id
          AND type = 'LARGE_BALANCE'
          AND is_resolved = FALSE
      ) THEN
        INSERT INTO public.pending_alerts (
          type, severity, message, loan_id, borrower_id, agent_id
        ) VALUES (
          'LARGE_BALANCE',
          CASE
            WHEN v_loan.current_balance >= v_large_balance_threshold * 4 THEN 'critical'
            WHEN v_loan.current_balance >= v_large_balance_threshold * 2 THEN 'high'
            ELSE 'medium'
          END,
          format('%s has large outstanding balance Rs.%s on Route #%s',
                 v_loan.borrower_name, v_loan.current_balance, v_loan.route_number),
          v_loan.loan_id, v_loan.borrower_id, v_loan.agent_id
        );
        v_balance_count := v_balance_count + 1;
      END IF;
    END IF;
  END LOOP;

  -- Audit log
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
  VALUES (
    p_user_id, 'GENERATE_ALERTS', 'pending_alerts', gen_random_uuid(),
    jsonb_build_object(
      'missed_payment_alerts',  v_missed_count,
      'large_balance_alerts',   v_balance_count,
      'pending_days_threshold', v_pending_days_threshold,
      'large_balance_threshold', v_large_balance_threshold
    )
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'missed_payment_alerts',  v_missed_count,
    'large_balance_alerts',   v_balance_count,
    'total_created',          v_missed_count + v_balance_count
  );
END;
$$;
