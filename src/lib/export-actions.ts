'use server';

// ============================================================================
// LedgerFlow — Finance Collection Operations Platform
// Project Reference: IRS-2026-LF-002   |   Licence Date: 2026-05-23
//
// © 2026 IR Softwares — irsoftwares.in   |   MSME UDYAM-TN-37-0055088
// Founder: Ralston Selva N K   |   Chennai, Tamil Nadu, India
//
// Licensed to: Sam Yesudas (PERSONAL USE ONLY)
//
// PROHIBITED:
//   • Resale, sublicensing, or SaaS deployment to third parties
//   • Commercial use of any kind without IR Softwares' written consent
//   • Removing, altering, or obscuring this licence header
//
// Commercial licensing pricing: 15× base cost (Rs. 3,08,970) +
//   custom features at cost + 25% PM fee. Contact irsoftwares.in
//
// Violations are subject to legal action under the Indian Contract Act 1872,
// Copyright Act 1957, and IT Act 2000. See LedgerFlow_Final_Closing_Agreement.docx
// for full terms.
// ============================================================================

// ============================================================
// LedgerFlow — Export Server Actions
// src/lib/export-actions.ts
//
// Read-only actions that return structured data for the
// Settings → Data & Export buttons. The client converts
// the returned payloads to CSV/JSON and triggers a Blob
// download, so exports never leave our server auth context.
// ============================================================

import { z } from 'zod';
import { createClient } from '@/db/supabase/server';
import { friendlyError } from './error-utils';
import type { ActionResult } from '@/types';

// ============================================================
// FULL DATABASE BACKUP
// ============================================================

export interface FullBackup {
  generatedAt:    string;
  version:        string;
  agents:         unknown[];
  borrowers:      unknown[];
  borrowerAliases: unknown[];
  loans:          unknown[];
  imports:        unknown[];
  importRows:     unknown[];
  dailyReports:   unknown[];
  collections:    unknown[];
  pendingAlerts:  unknown[];
  auditLogs:      unknown[];
  systemSettings: unknown[];
  stats: {
    borrowers:   number;
    loans:       number;
    collections: number;
    reports:     number;
  };
}

export async function getFullBackupAction(): Promise<ActionResult<FullBackup>> {
  try {
    const supabase = await createClient();

    const [
      agentsRes, borrowersRes, aliasesRes, loansRes,
      importsRes, importRowsRes, reportsRes, collectionsRes,
      alertsRes, auditRes, settingsRes,
    ] = await Promise.all([
      supabase.from('agents').select('*').order('created_at'),
      supabase.from('borrowers').select('*').order('created_at'),
      supabase.from('borrower_aliases').select('*').order('created_at'),
      supabase.from('loans').select('*').order('created_at'),
      supabase.from('imports').select('*').order('created_at').limit(1000),
      supabase.from('import_rows').select('*').order('created_at').limit(10000),
      supabase.from('daily_reports').select('*').order('report_date', { ascending: false }).limit(1000),
      supabase.from('collections').select('*').order('collection_date', { ascending: false }).limit(10000),
      supabase.from('pending_alerts').select('*').order('created_at', { ascending: false }).limit(1000),
      supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(1000),
      supabase.from('system_settings').select('*'),
    ]);

    // Fail fast if any critical query errored
    const firstErr =
      agentsRes.error ?? borrowersRes.error ?? loansRes.error ??
      reportsRes.error ?? collectionsRes.error;
    if (firstErr) {
      return { success: false, error: `Database error: ${firstErr.message}` };
    }

    const backup: FullBackup = {
      generatedAt:    new Date().toISOString(),
      version:        '2.0',
      agents:         agentsRes.data     ?? [],
      borrowers:      borrowersRes.data  ?? [],
      borrowerAliases: aliasesRes.data   ?? [],
      loans:          loansRes.data      ?? [],
      imports:        importsRes.data    ?? [],
      importRows:     importRowsRes.data ?? [],
      dailyReports:   reportsRes.data    ?? [],
      collections:    collectionsRes.data ?? [],
      pendingAlerts:  alertsRes.data     ?? [],
      auditLogs:      auditRes.data      ?? [],
      systemSettings: settingsRes.data   ?? [],
      stats: {
        borrowers:   (borrowersRes.data ?? []).length,
        loans:       (loansRes.data ?? []).length,
        collections: (collectionsRes.data ?? []).length,
        reports:     (reportsRes.data ?? []).length,
      },
    };

    return { success: true, data: backup };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Backup generation failed.') };
  }
}

// ============================================================
// DAILY REPORTS EXPORT (CSV)
// ============================================================

const DateRangeSchema = z.object({
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).optional();

export interface DailyReportExportRow {
  date:           string;
  agentName:      string;
  agentAlias:     string | null;
  totalCollected: number;
  cashTotal:      number;
  gpayTotal:      number;
  fuelExpense:    number;
  netCash:        number;
  totalBorrowers: number;
  collectedCount: number;
  pendingCount:   number;
  committedAt:    string | null;
}

export async function getDailyReportsExportAction(
  range?: z.infer<typeof DateRangeSchema>,
): Promise<ActionResult<DailyReportExportRow[]>> {
  const parse = DateRangeSchema.safeParse(range);
  if (!parse.success) return { success: false, error: 'Invalid date range' };

  try {
    const supabase = await createClient();
    let query = supabase
      .from('daily_reports')
      .select(`
        report_date, total_collected, cash_total, gpay_total, fuel_expense,
        net_cash_balance, total_borrowers, collected_count, pending_count,
        committed_at,
        agent:agents(name, alias)
      `)
      .order('report_date', { ascending: false })
      .limit(5000);

    if (parse.data?.fromDate) query = query.gte('report_date', parse.data.fromDate);
    if (parse.data?.toDate)   query = query.lte('report_date', parse.data.toDate);

    const { data, error } = await query;
    if (error) return { success: false, error: error.message };

    const rows: DailyReportExportRow[] = (data ?? []).map(r => {
      const agent = (Array.isArray(r.agent) ? r.agent[0] : r.agent) as { name?: string; alias?: string | null } | null;
      return {
        date:           r.report_date,
        agentName:      agent?.name ?? 'Unknown',
        agentAlias:     agent?.alias ?? null,
        totalCollected: Number(r.total_collected ?? 0),
        cashTotal:      Number(r.cash_total      ?? 0),
        gpayTotal:      Number(r.gpay_total      ?? 0),
        fuelExpense:    Number(r.fuel_expense    ?? 0),
        netCash:        Number(r.net_cash_balance ?? 0),
        totalBorrowers: r.total_borrowers ?? 0,
        collectedCount: r.collected_count ?? 0,
        pendingCount:   r.pending_count   ?? 0,
        committedAt:    r.committed_at ?? null,
      };
    });
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to export daily reports.') };
  }
}

// ============================================================
// BORROWERS EXPORT (CSV)
// ============================================================

export interface BorrowerExportRow {
  name:              string;
  phone:             string | null;
  address:           string | null;
  agentName:         string | null;
  activeLoans:       number;
  activeRoutes:      string;   // semicolon-separated "#5; #12"
  totalOutstanding:  number;
  aliases:           string;   // semicolon-separated
  createdAt:         string;
}

export async function getBorrowersExportAction(): Promise<ActionResult<BorrowerExportRow[]>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('borrowers')
      .select(`
        id, name, phone, address, created_at,
        agent:agents(name),
        aliases:borrower_aliases(alias_name),
        loans(id, status, current_balance, route_number)
      `)
      .eq('is_active', true)
      .order('name')
      .limit(10000);

    if (error) return { success: false, error: error.message };

    const rows: BorrowerExportRow[] = (data ?? []).map(b => {
      const agent = (Array.isArray(b.agent) ? b.agent[0] : b.agent) as { name?: string } | null;
      const aliases = (b.aliases ?? []) as Array<{ alias_name: string }>;
      const loans   = (b.loans ?? []) as Array<{ status: string; current_balance: number | null; route_number: number | null }>;
      const activeLoans = loans.filter(l => l.status === 'ACTIVE');
      return {
        name:             b.name,
        phone:            b.phone,
        address:          b.address,
        agentName:        agent?.name ?? null,
        activeLoans:      activeLoans.length,
        activeRoutes:     activeLoans
                            .map(l => l.route_number)
                            .filter((r): r is number => r !== null)
                            .map(r => `#${r}`)
                            .join('; '),
        totalOutstanding: activeLoans.reduce((s, l) => s + Number(l.current_balance ?? 0), 0),
        aliases:          aliases.map(a => a.alias_name).join('; '),
        createdAt:        b.created_at,
      };
    });
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to export borrowers.') };
  }
}

// ============================================================
// ALERTS EXPORT (CSV)
// ============================================================

export interface AlertExportRow {
  createdAt:    string;
  type:         string;
  severity:     string;
  message:      string;
  agentName:    string | null;
  borrowerName: string | null;
  loanRoute:    number | null;
  isResolved:   boolean;
  resolvedAt:   string | null;
}

export async function getAlertsExportAction(
  includeResolved: boolean = true,
): Promise<ActionResult<AlertExportRow[]>> {
  try {
    const supabase = await createClient();
    let query = supabase
      .from('pending_alerts')
      .select(`
        id, created_at, type, severity, message, is_resolved, resolved_at,
        agent:agents(name),
        borrower:borrowers(name),
        loan:loans(route_number)
      `)
      .order('created_at', { ascending: false })
      .limit(5000);

    if (!includeResolved) query = query.eq('is_resolved', false);

    const { data, error } = await query;
    if (error) return { success: false, error: error.message };

    const rows: AlertExportRow[] = (data ?? []).map(a => {
      const agent    = (Array.isArray(a.agent)    ? a.agent[0]    : a.agent)    as { name?: string } | null;
      const borrower = (Array.isArray(a.borrower) ? a.borrower[0] : a.borrower) as { name?: string } | null;
      const loan     = (Array.isArray(a.loan)     ? a.loan[0]     : a.loan)     as { route_number?: number | null } | null;
      return {
        createdAt:    a.created_at,
        type:         a.type,
        severity:     a.severity,
        message:      a.message,
        agentName:    agent?.name    ?? null,
        borrowerName: borrower?.name ?? null,
        loanRoute:    loan?.route_number ?? null,
        isResolved:   !!a.is_resolved,
        resolvedAt:   a.resolved_at,
      };
    });
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to export alerts.') };
  }
}

// ============================================================
// DATABASE HEALTH CHECK
// ============================================================

export interface HealthCheckResult {
  ok:            boolean;
  counts:        Record<string, number>;
  issues:        string[];
  checkedAt:     string;
}

export async function runHealthCheckAction(): Promise<ActionResult<HealthCheckResult>> {
  try {
    const supabase = await createClient();

    const tables = [
      'users', 'agents', 'borrowers', 'borrower_aliases', 'loans',
      'imports', 'import_rows', 'daily_reports', 'collections',
      'pending_alerts', 'audit_logs', 'system_settings',
    ];

    const results = await Promise.all(
      tables.map(t =>
        supabase.from(t).select('*', { count: 'exact', head: true })
          .then(r => ({ table: t, count: r.count ?? 0, error: r.error?.message ?? null })),
      ),
    );

    const counts: Record<string, number> = {};
    const issues: string[] = [];
    for (const r of results) {
      counts[r.table] = r.count;
      if (r.error) issues.push(`${r.table}: ${r.error}`);
    }

    // Sanity checks
    if (counts.agents === 0) issues.push('No agents configured. Add one under Settings → Agents.');
    if (counts.system_settings === 0) issues.push('system_settings is empty. Re-run the schema seed.');

    return {
      success: true,
      data: {
        ok: issues.length === 0,
        counts,
        issues,
        checkedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Health check failed.') };
  }
}
