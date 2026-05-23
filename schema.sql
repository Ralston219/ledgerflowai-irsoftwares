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
-- LedgerFlow — Complete Production Schema v2.0
-- Run this entire file in Supabase SQL Editor
-- ============================================================

-- ----------------------------------------------------------------
-- 1. CLEAN UP (drop in reverse dependency order if re-running)
-- ----------------------------------------------------------------
DROP TABLE IF EXISTS public.audit_logs        CASCADE;
DROP TABLE IF EXISTS public.pending_alerts     CASCADE;
DROP TABLE IF EXISTS public.collections        CASCADE;
DROP TABLE IF EXISTS public.daily_reports      CASCADE;
DROP TABLE IF EXISTS public.import_rows        CASCADE;
DROP TABLE IF EXISTS public.imports            CASCADE;
DROP TABLE IF EXISTS public.borrower_aliases   CASCADE;
DROP TABLE IF EXISTS public.loans              CASCADE;
DROP TABLE IF EXISTS public.borrowers          CASCADE;
DROP TABLE IF EXISTS public.agents             CASCADE;
DROP TABLE IF EXISTS public.system_settings    CASCADE;
DROP TABLE IF EXISTS public.users              CASCADE;

DROP TYPE IF EXISTS user_role       CASCADE;
DROP TYPE IF EXISTS loan_status     CASCADE;
DROP TYPE IF EXISTS payment_method  CASCADE;
DROP TYPE IF EXISTS import_status   CASCADE;
DROP TYPE IF EXISTS row_status      CASCADE;
DROP TYPE IF EXISTS alert_severity  CASCADE;

-- ----------------------------------------------------------------
-- 2. ENUM TYPES
-- ----------------------------------------------------------------
CREATE TYPE user_role      AS ENUM ('admin', 'finance_manager', 'accountant');
CREATE TYPE loan_status    AS ENUM ('ACTIVE', 'CLOSED', 'MERGED_CLOSED', 'DEFAULTED');
CREATE TYPE payment_method AS ENUM ('CASH', 'GPAY', 'PENDING');
CREATE TYPE import_status  AS ENUM ('pending', 'reviewing', 'committed', 'failed');
CREATE TYPE row_status     AS ENUM ('unmatched', 'matched', 'verified', 'error', 'skipped');
CREATE TYPE alert_severity AS ENUM ('low', 'medium', 'high', 'critical');

-- ----------------------------------------------------------------
-- 3. USERS (extends auth.users)
-- ----------------------------------------------------------------
CREATE TABLE public.users (
  id          UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name   TEXT        NOT NULL,
  role        user_role   NOT NULL DEFAULT 'finance_manager',
  is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.users IS 'Finance manager accounts. Extends Supabase auth.users.';

-- ----------------------------------------------------------------
-- 4. AGENTS (Collection agents — Manu, Jaison, Adithyan, etc.)
-- ----------------------------------------------------------------
CREATE TABLE public.agents (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT        NOT NULL,
  alias        TEXT        UNIQUE,           -- short name used in WhatsApp header (e.g. "Manu")
  route_area   TEXT,                         -- geographic area (e.g. "Cherthala")
  phone        TEXT,
  is_active    BOOLEAN     NOT NULL DEFAULT TRUE,
  created_by   UUID        REFERENCES public.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.agents IS 'Collection agents who send daily WhatsApp reports.';
CREATE INDEX idx_agents_alias ON public.agents(alias);

-- ----------------------------------------------------------------
-- 5. BORROWERS (The physical persons / entities)
-- ----------------------------------------------------------------
CREATE TABLE public.borrowers (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT        NOT NULL,
  phone        TEXT,
  address      TEXT,
  agent_id     UUID        REFERENCES public.agents(id),
  is_active    BOOLEAN     NOT NULL DEFAULT TRUE,
  created_by   UUID        REFERENCES public.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.borrowers IS 'Loan borrowers. A borrower can have multiple loans across time.';
CREATE INDEX idx_borrowers_name    ON public.borrowers USING gin(to_tsvector('english', name));
CREATE INDEX idx_borrowers_agent   ON public.borrowers(agent_id);

-- ----------------------------------------------------------------
-- 6. BORROWER ALIASES (fuzzy name matching support)
-- ----------------------------------------------------------------
CREATE TABLE public.borrower_aliases (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id  UUID        NOT NULL REFERENCES public.borrowers(id) ON DELETE CASCADE,
  alias_name   TEXT        NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.borrower_aliases IS 'Alternative spellings/short names for fuzzy WhatsApp matching (e.g. "Sabin Das", "Sabin", "Sabindas").';
CREATE UNIQUE INDEX idx_borrower_aliases_unique ON public.borrower_aliases(LOWER(alias_name));

-- ----------------------------------------------------------------
-- 7. LOANS (The financial accounts)
-- ----------------------------------------------------------------
CREATE TABLE public.loans (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id          UUID        NOT NULL REFERENCES public.borrowers(id),
  agent_id             UUID        NOT NULL REFERENCES public.agents(id),

  -- Route / Sequence
  route_number         INTEGER,              -- Agent's WhatsApp list number (e.g. 147). NULL if loan is closed/merged.
  frequency_tag        TEXT        DEFAULT 'DAILY',  -- 'DAILY', 'SAT', 'WK', 'MONTHLY'

  -- Financial
  principal_amount     DECIMAL(12,2) NOT NULL DEFAULT 0,
  total_payable        DECIMAL(12,2) NOT NULL DEFAULT 0,
  daily_installment    DECIMAL(12,2) NOT NULL DEFAULT 0,
  opening_balance      DECIMAL(12,2) NOT NULL DEFAULT 0,
  current_balance      DECIMAL(12,2) NOT NULL DEFAULT 0,

  -- Lifecycle
  status               loan_status NOT NULL DEFAULT 'ACTIVE',
  start_date           DATE        NOT NULL DEFAULT CURRENT_DATE,
  end_date             DATE,                 -- expected maturity date
  closed_date          DATE,

  -- Merge support
  merged_into_loan_id  UUID        REFERENCES public.loans(id),

  -- Remarks
  remarks              TEXT,

  created_by           UUID        REFERENCES public.users(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.loans IS 'Loan accounts. route_number is the agent''s WhatsApp list position. Merged loans keep merged_into_loan_id set.';
CREATE INDEX idx_loans_borrower       ON public.loans(borrower_id);
CREATE INDEX idx_loans_agent          ON public.loans(agent_id);
CREATE INDEX idx_loans_route          ON public.loans(agent_id, route_number) WHERE status = 'ACTIVE';
CREATE INDEX idx_loans_status         ON public.loans(status);
CREATE INDEX idx_loans_merged_into    ON public.loans(merged_into_loan_id) WHERE merged_into_loan_id IS NOT NULL;

-- ----------------------------------------------------------------
-- 8. IMPORTS (Each WhatsApp paste session)
-- ----------------------------------------------------------------
CREATE TABLE public.imports (
  id           UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id     UUID          REFERENCES public.agents(id),
  imported_by  UUID          REFERENCES public.users(id),
  report_date  DATE          NOT NULL DEFAULT CURRENT_DATE,
  raw_text     TEXT          NOT NULL,
  status       import_status NOT NULL DEFAULT 'pending',
  total_rows   INTEGER       DEFAULT 0,
  matched_rows INTEGER       DEFAULT 0,
  total_amount DECIMAL(12,2) DEFAULT 0,
  notes        TEXT,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.imports IS 'Each WhatsApp paste session by the finance manager.';
CREATE INDEX idx_imports_agent ON public.imports(agent_id);
CREATE INDEX idx_imports_date  ON public.imports(report_date);

-- ----------------------------------------------------------------
-- 9. IMPORT ROWS (Parsed individual lines from WhatsApp message)
-- ----------------------------------------------------------------
CREATE TABLE public.import_rows (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id            UUID        NOT NULL REFERENCES public.imports(id) ON DELETE CASCADE,
  line_number          INTEGER     NOT NULL,
  raw_line             TEXT        NOT NULL,

  -- Parsed fields
  parsed_route_number  INTEGER,
  parsed_name          TEXT,
  parsed_amount        DECIMAL(12,2) DEFAULT 0,
  parsed_payment_method payment_method DEFAULT 'CASH',
  is_pending           BOOLEAN     DEFAULT FALSE,  -- TRUE if amount was blank (=)

  -- Match resolution
  matched_loan_id      UUID        REFERENCES public.loans(id),
  matched_borrower_id  UUID        REFERENCES public.borrowers(id),
  confidence_score     DECIMAL(5,2),              -- 0-100

  status               row_status  NOT NULL DEFAULT 'unmatched',
  error_message        TEXT,

  -- Manager overrides
  override_amount      DECIMAL(12,2),
  override_loan_id     UUID        REFERENCES public.loans(id),

  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.import_rows IS 'Each parsed line from a WhatsApp message. Manager verifies these before committing.';
CREATE INDEX idx_import_rows_import  ON public.import_rows(import_id);
CREATE INDEX idx_import_rows_loan    ON public.import_rows(matched_loan_id);

-- ----------------------------------------------------------------
-- 10. DAILY REPORTS (Agent's EOD summary — one per agent per day)
-- ----------------------------------------------------------------
CREATE TABLE public.daily_reports (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id      UUID        UNIQUE REFERENCES public.imports(id),
  agent_id       UUID        NOT NULL REFERENCES public.agents(id),
  report_date    DATE        NOT NULL DEFAULT CURRENT_DATE,

  -- Financials
  total_collected  DECIMAL(12,2) NOT NULL DEFAULT 0,
  cash_total       DECIMAL(12,2) NOT NULL DEFAULT 0,
  gpay_total       DECIMAL(12,2) NOT NULL DEFAULT 0,
  fuel_expense     DECIMAL(12,2) NOT NULL DEFAULT 0,
  net_cash_balance DECIMAL(12,2) GENERATED ALWAYS AS (cash_total - fuel_expense) STORED,

  -- Coverage
  total_borrowers  INTEGER     DEFAULT 0,
  collected_count  INTEGER     DEFAULT 0,
  pending_count    INTEGER     DEFAULT 0,

  committed_by     UUID        REFERENCES public.users(id),
  committed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.daily_reports IS 'Final committed daily report per agent. net_cash_balance is auto-calculated.';
CREATE UNIQUE INDEX idx_daily_reports_agent_date ON public.daily_reports(agent_id, report_date);

-- ----------------------------------------------------------------
-- 11. COLLECTIONS (Individual committed payments)
-- ----------------------------------------------------------------
CREATE TABLE public.collections (
  id              UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id       UUID           NOT NULL REFERENCES public.daily_reports(id),
  import_row_id   UUID           REFERENCES public.import_rows(id),
  loan_id         UUID           NOT NULL REFERENCES public.loans(id),
  borrower_id     UUID           NOT NULL REFERENCES public.borrowers(id),
  agent_id        UUID           NOT NULL REFERENCES public.agents(id),

  collection_date DATE           NOT NULL DEFAULT CURRENT_DATE,
  amount_paid     DECIMAL(12,2)  NOT NULL DEFAULT 0,
  payment_method  payment_method NOT NULL DEFAULT 'CASH',
  is_pending      BOOLEAN        NOT NULL DEFAULT FALSE,

  -- Balance snapshot at time of collection
  balance_before  DECIMAL(12,2),
  balance_after   DECIMAL(12,2),

  notes           TEXT,
  recorded_by     UUID           REFERENCES public.users(id),
  created_at      TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.collections IS 'Individual committed payment entries. balance_before/after gives full audit trail.';
CREATE INDEX idx_collections_report   ON public.collections(report_id);
CREATE INDEX idx_collections_loan     ON public.collections(loan_id);
CREATE INDEX idx_collections_borrower ON public.collections(borrower_id);
CREATE INDEX idx_collections_date     ON public.collections(collection_date);
CREATE INDEX idx_collections_agent    ON public.collections(agent_id);

-- ----------------------------------------------------------------
-- 12. PENDING ALERTS
-- ----------------------------------------------------------------
CREATE TABLE public.pending_alerts (
  id           UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id      UUID           REFERENCES public.loans(id) ON DELETE CASCADE,
  borrower_id  UUID           REFERENCES public.borrowers(id),
  agent_id     UUID           REFERENCES public.agents(id),
  type         TEXT           NOT NULL,   -- 'MISSED_PAYMENT', 'LOW_COLLECTION', 'MERGE_REQUEST', etc.
  severity     alert_severity NOT NULL DEFAULT 'medium',
  message      TEXT           NOT NULL,
  is_resolved  BOOLEAN        NOT NULL DEFAULT FALSE,
  resolved_by  UUID           REFERENCES public.users(id),
  resolved_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_alerts_loan     ON public.pending_alerts(loan_id);
CREATE INDEX idx_alerts_resolved ON public.pending_alerts(is_resolved);

-- ----------------------------------------------------------------
-- 13. AUDIT LOGS
-- ----------------------------------------------------------------
CREATE TABLE public.audit_logs (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        REFERENCES public.users(id),
  action      TEXT        NOT NULL,  -- 'MERGE_LOAN', 'COMMIT_IMPORT', 'CLOSE_LOAN', etc.
  table_name  TEXT        NOT NULL,
  record_id   UUID        NOT NULL,
  old_data    JSONB,
  new_data    JSONB,
  ip_address  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.audit_logs IS 'Full immutable audit trail for all critical mutations.';
CREATE INDEX idx_audit_table_record ON public.audit_logs(table_name, record_id);
CREATE INDEX idx_audit_user         ON public.audit_logs(user_id);

-- ----------------------------------------------------------------
-- 14. HELPER FUNCTION: auto-update updated_at
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Attach trigger to every table with updated_at
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['users','agents','borrowers','loans','imports','import_rows']
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS set_updated_at ON public.%I;
       CREATE TRIGGER set_updated_at
         BEFORE UPDATE ON public.%I
         FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();',
      tbl, tbl
    );
  END LOOP;
END;
$$;

-- ----------------------------------------------------------------
-- 15. MERGE LOAN RPC (Atomic loan merge transaction)
-- ----------------------------------------------------------------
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
  -- Lock both rows to prevent race conditions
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

  -- Calculate new balance
  v_new_balance := v_target.current_balance + v_source.current_balance + p_top_up_amount;

  -- Build audit remark
  v_audit_note := format(
    'MERGED LOAN #%s (Bal: ₹%s) INTO LOAN #%s (Bal: ₹%s). Top-up: ₹%s. New Balance: ₹%s. %s',
    v_source.route_number, v_source.current_balance,
    v_target.route_number, v_target.current_balance,
    p_top_up_amount, v_new_balance,
    COALESCE(p_remarks, '')
  );

  -- Update target loan balance
  UPDATE public.loans
  SET
    current_balance = v_new_balance,
    total_payable   = total_payable + v_source.current_balance + p_top_up_amount,
    remarks         = COALESCE(remarks, '') || E'\n' || v_audit_note,
    updated_at      = NOW()
  WHERE id = p_target_loan_id;

  -- Close source loan
  UPDATE public.loans
  SET
    status               = 'MERGED_CLOSED',
    current_balance      = 0,
    route_number         = NULL,
    merged_into_loan_id  = p_target_loan_id,
    closed_date          = CURRENT_DATE,
    remarks              = COALESCE(remarks, '') || E'\n' || v_audit_note,
    updated_at           = NOW()
  WHERE id = p_source_loan_id;

  -- Insert audit log
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, old_data, new_data)
  VALUES (
    p_user_id,
    'MERGE_LOAN',
    'loans',
    p_source_loan_id,
    jsonb_build_object(
      'source_loan_id',   p_source_loan_id,
      'target_loan_id',   p_target_loan_id,
      'source_balance',   v_source.current_balance,
      'target_balance',   v_target.current_balance,
      'top_up_amount',    p_top_up_amount
    ),
    jsonb_build_object('new_target_balance', v_new_balance, 'note', v_audit_note)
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

-- ----------------------------------------------------------------
-- 16. COMMIT IMPORT RPC (Bulk insert collections from verified import)
-- ----------------------------------------------------------------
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
    -- Resolve the loan to use (override takes precedence)
    DECLARE v_effective_loan_id UUID := COALESCE(v_row.override_loan_id, v_row.matched_loan_id);
    DECLARE v_effective_amount   DECIMAL(12,2) := COALESCE(v_row.override_amount, v_row.parsed_amount, 0);
    BEGIN
      SELECT * INTO v_loan FROM public.loans WHERE id = v_effective_loan_id FOR UPDATE;
      IF v_loan.id IS NULL THEN CONTINUE; END IF;

      v_bal_before := v_loan.current_balance;
      v_bal_after  := v_loan.current_balance - v_effective_amount;

      -- Insert collection record
      INSERT INTO public.collections (
        report_id, import_row_id, loan_id, borrower_id, agent_id,
        collection_date, amount_paid, payment_method, is_pending,
        balance_before, balance_after, recorded_by
      ) VALUES (
        v_report_id,
        v_row.id,
        v_effective_loan_id,
        v_loan.borrower_id,
        v_import.agent_id,
        v_import.report_date,
        v_effective_amount,
        COALESCE(v_row.parsed_payment_method, 'CASH'),
        v_row.is_pending,
        v_bal_before,
        v_bal_after,
        p_user_id
      );

      -- Deduct from loan balance
      UPDATE public.loans
      SET current_balance = v_bal_after, updated_at = NOW()
      WHERE id = v_effective_loan_id;

      -- Tally totals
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

      -- Mark row as verified
      UPDATE public.import_rows SET status = 'verified', updated_at = NOW() WHERE id = v_row.id;
    END;
  END LOOP;

  -- Update the daily report with totals
  UPDATE public.daily_reports
  SET
    total_collected  = v_total_amount,
    cash_total       = v_total_cash,
    gpay_total       = v_total_gpay,
    total_borrowers  = (SELECT COUNT(*) FROM public.import_rows WHERE import_id = p_import_id),
    collected_count  = v_collected_cnt,
    pending_count    = v_pending_cnt
  WHERE id = v_report_id;

  -- Mark import as committed
  UPDATE public.imports
  SET
    status       = 'committed',
    total_amount = v_total_amount,
    matched_rows = v_collected_cnt,
    updated_at   = NOW()
  WHERE id = p_import_id;

  -- Audit log
  INSERT INTO public.audit_logs (user_id, action, table_name, record_id, new_data)
  VALUES (
    p_user_id, 'COMMIT_IMPORT', 'imports', p_import_id,
    jsonb_build_object(
      'report_id',      v_report_id,
      'total_amount',   v_total_amount,
      'collected_count', v_collected_cnt,
      'pending_count',  v_pending_cnt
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

-- ----------------------------------------------------------------
-- 16b. SYSTEM SETTINGS (key-value configuration store)
-- ----------------------------------------------------------------
CREATE TABLE public.system_settings (
  key         TEXT        PRIMARY KEY,
  value       TEXT        NOT NULL,
  description TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
COMMENT ON TABLE public.system_settings IS 'Application-wide configuration key-value store.';

-- ----------------------------------------------------------------
-- 17. ROW LEVEL SECURITY
-- ----------------------------------------------------------------
ALTER TABLE public.system_settings  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.borrowers       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.borrower_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loans           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.imports         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_rows     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_reports   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_alerts  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs      ENABLE ROW LEVEL SECURITY;

-- Authenticated users can read all operational data
CREATE POLICY "auth_select_settings"        ON public.system_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_update_settings"        ON public.system_settings FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_insert_settings"        ON public.system_settings FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_select_users"           ON public.users           FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_agents"          ON public.agents          FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_borrowers"       ON public.borrowers       FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_aliases"         ON public.borrower_aliases FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_loans"           ON public.loans           FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_imports"         ON public.imports         FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_import_rows"     ON public.import_rows     FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_daily_reports"   ON public.daily_reports   FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_collections"     ON public.collections     FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_alerts"          ON public.pending_alerts  FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_select_audit"           ON public.audit_logs      FOR SELECT TO authenticated USING (true);

-- Insert/Update/Delete — authenticated only (service role for RPCs)
CREATE POLICY "auth_insert_agents"     ON public.agents      FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_agents"     ON public.agents      FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_insert_borrowers"  ON public.borrowers   FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_borrowers"  ON public.borrowers   FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_insert_aliases"    ON public.borrower_aliases FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_delete_aliases"    ON public.borrower_aliases FOR DELETE TO authenticated USING (true);
CREATE POLICY "auth_insert_loans"      ON public.loans       FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_loans"      ON public.loans       FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_insert_imports"    ON public.imports     FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_imports"    ON public.imports     FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_insert_rows"       ON public.import_rows FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_rows"       ON public.import_rows FOR UPDATE TO authenticated USING (true);
CREATE POLICY "auth_insert_alerts"     ON public.pending_alerts FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth_update_alerts"     ON public.pending_alerts FOR UPDATE TO authenticated USING (true);

-- Allow deletion of draft imports (status=reviewing only; enforced in app layer).
-- Required by the Discard Draft UI on /import.
CREATE POLICY "auth_delete_imports"      ON public.imports     FOR DELETE TO authenticated USING (true);
CREATE POLICY "auth_delete_import_rows"  ON public.import_rows FOR DELETE TO authenticated USING (true);

-- users table: own row only for INSERT (profile creation on sign-up)
CREATE POLICY "auth_insert_own_user"   ON public.users FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "auth_update_own_user"   ON public.users FOR UPDATE TO authenticated USING (auth.uid() = id);

-- ----------------------------------------------------------------
-- 18. SEED DATA — 3 agents matching the real WhatsApp messages
-- ----------------------------------------------------------------
INSERT INTO public.agents (name, alias, route_area) VALUES
  ('Manu',     'Manu',    'Cherthala North'),
  ('Jaison',   'Jaison',  'Cherthala South'),
  ('Adithyan', 'Adithyan','Cherthala East')
ON CONFLICT (alias) DO NOTHING;

-- Seed default system settings
INSERT INTO public.system_settings (key, value, description) VALUES
  ('default_interest_rate', '20',      'Default annual interest rate (%)'),
  ('default_tenure_days',   '100',     'Default loan tenure in days'),
  ('late_fee_pct',          '2',       'Late fee as % of installment'),
  ('grace_period_days',     '3',       'Days before late fee is applied'),
  ('max_loan_amount',       '500000',  'Maximum allowed loan principal (₹)'),
  ('min_loan_amount',       '5000',    'Minimum allowed loan principal (₹)'),
  ('alert_pending_days',    '7',       'Alert if borrower pending for this many days'),
  ('alert_large_balance',   '100000',  'Alert if balance exceeds this amount (₹)'),
  ('session_timeout_minutes','60',     'Auto-logout after inactivity (minutes)'),
  ('business_name',         'LedgerFlow',                     'Business name shown in reports'),
  ('currency_symbol',       '₹',                              'Currency symbol displayed in UI'),
  ('timezone',              'Asia/Kolkata',                   'IANA timezone for collection timestamps'),
  ('date_format',           'DD/MM/YYYY',                     'UI date display format'),
  ('parser_mode',           'auto',                           'WhatsApp parser mode: auto | ai | regex'),
  ('ai_model',              'google/gemini-2.0-flash-exp:free', 'OpenRouter AI model id for parser')
ON CONFLICT (key) DO NOTHING;
