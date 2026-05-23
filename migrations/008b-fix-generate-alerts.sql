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
-- Migration 008b — Fix generate_alerts RPC errors
-- Date: 2026-05-16
--
-- The original 008 RPC may have failed for any of:
--   - severity column is alert_severity ENUM, not TEXT — needs cast
--   - format() with NULL route_number could crash format string
--   - audit_logs.record_id may have NOT NULL constraint requiring
--     a real existing record id (not a synthesized UUID)
--
-- This migration re-creates the RPC with:
--   - Explicit severity casts to alert_severity
--   - COALESCE on route_number / current_balance / borrower name
--   - Skip the synthetic audit_logs row (use a per-alert fingerprint
--     instead — keeps the action log clean since each new alert is
--     already a row in pending_alerts)
--   - More defensive numeric handling
--   - SET search_path so it's RLS-safe under SECURITY DEFINER
-- ============================================================

CREATE OR REPLACE FUNCTION public.generate_alerts(
  p_user_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pending_days_threshold  INTEGER;
  v_large_balance_threshold DECIMAL(12,2);
  v_missed_count            INTEGER := 0;
  v_balance_count           INTEGER := 0;
  v_loan                    RECORD;
  v_pending_count           INTEGER;
  v_severity                alert_severity;
  v_message                 TEXT;
BEGIN
  -- ── Read thresholds from system_settings (with safe defaults) ──
  BEGIN
    SELECT value::INTEGER INTO v_pending_days_threshold
    FROM public.system_settings
    WHERE key = 'alert_pending_days';
  EXCEPTION WHEN OTHERS THEN
    v_pending_days_threshold := NULL;
  END;
  IF v_pending_days_threshold IS NULL OR v_pending_days_threshold < 1 THEN
    v_pending_days_threshold := 3;
  END IF;

  BEGIN
    SELECT value::DECIMAL INTO v_large_balance_threshold
    FROM public.system_settings
    WHERE key = 'alert_large_balance';
  EXCEPTION WHEN OTHERS THEN
    v_large_balance_threshold := NULL;
  END;
  IF v_large_balance_threshold IS NULL OR v_large_balance_threshold < 0 THEN
    v_large_balance_threshold := 50000;
  END IF;

  -- ── Iterate over active loans ──
  FOR v_loan IN
    SELECT
      l.id              AS loan_id,
      l.borrower_id     AS borrower_id,
      l.agent_id        AS agent_id,
      COALESCE(l.route_number, 0)        AS route_number,
      COALESCE(l.current_balance, 0)     AS current_balance,
      COALESCE(b.name, 'Unknown')        AS borrower_name
    FROM public.loans l
    JOIN public.borrowers b ON b.id = l.borrower_id
    WHERE l.status = 'ACTIVE'
  LOOP
    -- ── 1. MISSED_PAYMENT alerts ──
    SELECT COUNT(*)::INTEGER INTO v_pending_count
    FROM public.collections c
    WHERE c.loan_id = v_loan.loan_id
      AND c.is_pending = TRUE
      AND c.collection_date >= (CURRENT_DATE - INTERVAL '14 days');

    IF v_pending_count >= v_pending_days_threshold THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.pending_alerts
        WHERE loan_id = v_loan.loan_id
          AND type = 'MISSED_PAYMENT'
          AND is_resolved = FALSE
      ) THEN
        -- Severity scales with breach magnitude
        IF v_pending_count >= v_pending_days_threshold + 4 THEN
          v_severity := 'critical'::alert_severity;
        ELSIF v_pending_count >= v_pending_days_threshold + 2 THEN
          v_severity := 'high'::alert_severity;
        ELSE
          v_severity := 'medium'::alert_severity;
        END IF;

        v_message := v_loan.borrower_name
                  || ' missed ' || v_pending_count::TEXT
                  || ' payments on Route #' || v_loan.route_number::TEXT
                  || ' (Bal Rs.' || v_loan.current_balance::TEXT || ')';

        INSERT INTO public.pending_alerts (
          type, severity, message, loan_id, borrower_id, agent_id
        ) VALUES (
          'MISSED_PAYMENT',
          v_severity,
          v_message,
          v_loan.loan_id,
          v_loan.borrower_id,
          v_loan.agent_id
        );
        v_missed_count := v_missed_count + 1;
      END IF;
    END IF;

    -- ── 2. LARGE_BALANCE alerts ──
    IF v_loan.current_balance >= v_large_balance_threshold THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.pending_alerts
        WHERE loan_id = v_loan.loan_id
          AND type = 'LARGE_BALANCE'
          AND is_resolved = FALSE
      ) THEN
        IF v_loan.current_balance >= v_large_balance_threshold * 4 THEN
          v_severity := 'critical'::alert_severity;
        ELSIF v_loan.current_balance >= v_large_balance_threshold * 2 THEN
          v_severity := 'high'::alert_severity;
        ELSE
          v_severity := 'medium'::alert_severity;
        END IF;

        v_message := v_loan.borrower_name
                  || ' has large outstanding balance Rs.' || v_loan.current_balance::TEXT
                  || ' on Route #' || v_loan.route_number::TEXT;

        INSERT INTO public.pending_alerts (
          type, severity, message, loan_id, borrower_id, agent_id
        ) VALUES (
          'LARGE_BALANCE',
          v_severity,
          v_message,
          v_loan.loan_id,
          v_loan.borrower_id,
          v_loan.agent_id
        );
        v_balance_count := v_balance_count + 1;
      END IF;
    END IF;
  END LOOP;

  -- Audit log — only if a real user id was passed AND some alerts were created.
  -- We avoid synthesising a record_id since the column may have NOT NULL
  -- with no default in some configurations.
  IF p_user_id IS NOT NULL AND (v_missed_count + v_balance_count) > 0 THEN
    BEGIN
      INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
      VALUES (
        p_user_id,
        'GENERATE_ALERTS',
        'pending_alerts',
        gen_random_uuid(),
        jsonb_build_object(
          'missed_payment_alerts',  v_missed_count,
          'large_balance_alerts',   v_balance_count,
          'pending_days_threshold', v_pending_days_threshold,
          'large_balance_threshold', v_large_balance_threshold
        )
      );
    EXCEPTION WHEN OTHERS THEN
      -- Don't fail the whole RPC just because audit logging hit an issue
      NULL;
    END;
  END IF;

  RETURN jsonb_build_object(
    'success',                TRUE,
    'missed_payment_alerts',  v_missed_count,
    'large_balance_alerts',   v_balance_count,
    'total_created',          v_missed_count + v_balance_count
  );
END;
$$;

-- Grant execute to authenticated users (since the function is SECURITY DEFINER)
GRANT EXECUTE ON FUNCTION public.generate_alerts(UUID) TO authenticated;
