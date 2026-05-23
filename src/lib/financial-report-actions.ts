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
// LedgerFlow — Financial Report Actions
// src/lib/financial-report-actions.ts
//
// Powers the /reports/financial page and its 4 CSV exports.
// All mutations run ensureUserProfile + Zod + friendlyDbError.
// ============================================================

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/db/supabase/server';
import { friendlyDbError, friendlyError } from './error-utils';
import { ensureUserProfile } from './user-profile';
import { buildMergeLineage, getMergedIntoRef, getMergedSourceRefs } from './merge-lineage';
import type { LineageLoan } from './merge-lineage';
import type { ActionResult } from '@/types';

// ============================================================
// ON-SCREEN TABLE DATA
// ============================================================

export interface FinancialReportRow {
  loanId:            string;
  borrowerId:        string;
  borrowerName:      string;
  phone:             string | null;
  address:           string | null;
  agentId:           string;
  agentName:         string;
  agentAlias:        string | null;
  agentRouteArea:    string | null;
  routeNumber:       number | null;
  frequencyTag:      string;
  principalAmount:   number;
  totalPayable:      number;
  dailyInstallment:  number;
  openingBalance:    number;
  currentBalance:    number;
  status:            string;
  startDate:         string;
  endDate:           string | null;
  closedDate:        string | null;
  remarks:           string | null;
  // Merge fields
  mergedIntoRef:     number | null;
  mergedSourceRefs:  string;
  chainLabel:        string;
  isMergedAway:      boolean;
  hasAbsorbed:       boolean;
  // Totals
  totalCollected:    number;   // lifetime collected
  collectionsCount:  number;
}

export interface FinancialReportKPI {
  totalCollected:    number;
  totalOutstanding:  number;
  activeLoans:       number;
  activeBorrowers:   number;
  agentsCount:       number;
  mergedLoans:       number;
  closedLoans:       number;
}

const FilterSchema = z.object({
  agentId:        z.string().uuid().optional(),
  status:         z.enum(['ACTIVE', 'CLOSED', 'MERGED_CLOSED', 'DEFAULTED']).optional(),
  includeClosed:  z.boolean().optional().default(false),
  fromDate:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate:         z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function getFinancialReportDataAction(
  rawFilter: Partial<z.infer<typeof FilterSchema>> = {},
): Promise<ActionResult<{ kpi: FinancialReportKPI; rows: FinancialReportRow[] }>> {
  const parse = FilterSchema.safeParse({ includeClosed: false, ...rawFilter });
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const f = parse.data;

  try {
    const supabase = await createClient();

    // Fetch main loans query, all-loans-for-lineage, and active agents
    // in parallel — saves roughly one round-trip on the critical path.
    let loanQuery = supabase
      .from('loans')
      .select(`
        id, borrower_id, agent_id, route_number, frequency_tag,
        principal_amount, total_payable, daily_installment,
        opening_balance, current_balance, status,
        start_date, end_date, closed_date, merged_into_loan_id, remarks,
        borrower:borrowers(id, name, phone, address, is_active),
        agent:agents(id, name, alias, route_area)
      `)
      .order('route_number', { ascending: true, nullsFirst: false });

    if (f.agentId) loanQuery = loanQuery.eq('agent_id', f.agentId);
    if (f.status)  loanQuery = loanQuery.eq('status', f.status);
    else if (!f.includeClosed) loanQuery = loanQuery.eq('status', 'ACTIVE');

    const lineageQuery = supabase
      .from('loans')
      .select('id, route_number, status, merged_into_loan_id, start_date, closed_date');

    const [loanRes, lineageRes] = await Promise.all([loanQuery, lineageQuery]);

    if (loanRes.error)    return { success: false, error: friendlyDbError(loanRes.error.message, 'Failed to load loans.') };
    if (lineageRes.error) return { success: false, error: friendlyDbError(lineageRes.error.message, 'Failed to load loan lineage.') };

    const loans         = loanRes.data ?? [];
    const lineageLoans: LineageLoan[] = (lineageRes.data ?? []) as LineageLoan[];

    // Per-loan collection totals
    const loanIds = loans.map(l => l.id);
    const collectionsByLoan = new Map<string, { total: number; count: number }>();
    if (loanIds.length > 0) {
      let colQuery = supabase
        .from('collections')
        .select('loan_id, amount_paid, is_pending, collection_date')
        .in('loan_id', loanIds);
      if (f.fromDate) colQuery = colQuery.gte('collection_date', f.fromDate);
      if (f.toDate)   colQuery = colQuery.lte('collection_date', f.toDate);

      const { data: cols } = await colQuery;
      for (const c of cols ?? []) {
        if (c.is_pending) continue;
        const prev = collectionsByLoan.get(c.loan_id) ?? { total: 0, count: 0 };
        prev.total += Number(c.amount_paid ?? 0);
        prev.count += 1;
        collectionsByLoan.set(c.loan_id, prev);
      }
    }

    const rows: FinancialReportRow[] = loans.map(l => {
      const borrower = (Array.isArray(l.borrower) ? l.borrower[0] : l.borrower) as { id: string; name: string; phone: string | null; address: string | null } | null;
      const agent    = (Array.isArray(l.agent)    ? l.agent[0]    : l.agent)    as { id: string; name: string; alias: string | null; route_area: string | null } | null;
      const lineage  = buildMergeLineage(l as LineageLoan, lineageLoans);
      const col      = collectionsByLoan.get(l.id) ?? { total: 0, count: 0 };

      return {
        loanId:           l.id,
        borrowerId:       borrower?.id ?? '',
        borrowerName:     borrower?.name ?? 'Unknown',
        phone:            borrower?.phone ?? null,
        address:          borrower?.address ?? null,
        agentId:          agent?.id ?? '',
        agentName:        agent?.name ?? 'Unknown',
        agentAlias:       agent?.alias ?? null,
        agentRouteArea:   agent?.route_area ?? null,
        routeNumber:      l.route_number,
        frequencyTag:     l.frequency_tag ?? 'DAILY',
        principalAmount:  Number(l.principal_amount ?? 0),
        totalPayable:     Number(l.total_payable ?? 0),
        dailyInstallment: Number(l.daily_installment ?? 0),
        openingBalance:   Number(l.opening_balance ?? 0),
        currentBalance:   Number(l.current_balance ?? 0),
        status:           l.status,
        startDate:        l.start_date,
        endDate:          l.end_date,
        closedDate:       l.closed_date,
        remarks:          l.remarks,
        mergedIntoRef:    getMergedIntoRef(l as LineageLoan, lineageLoans),
        mergedSourceRefs: getMergedSourceRefs(l as LineageLoan, lineageLoans),
        chainLabel:       lineage.chainLabel,
        isMergedAway:     lineage.isMergedAway,
        hasAbsorbed:      lineage.hasAbsorbed,
        totalCollected:   col.total,
        collectionsCount: col.count,
      };
    });

    // KPIs — computed from the filtered rows
    const active = rows.filter(r => r.status === 'ACTIVE');
    const kpi: FinancialReportKPI = {
      totalCollected:   rows.reduce((s, r) => s + r.totalCollected, 0),
      totalOutstanding: active.reduce((s, r) => s + r.currentBalance, 0),
      activeLoans:      active.length,
      activeBorrowers:  new Set(active.map(r => r.borrowerId)).size,
      agentsCount:      new Set(rows.map(r => r.agentId).filter(Boolean)).size,
      mergedLoans:      rows.filter(r => r.status === 'MERGED_CLOSED').length,
      closedLoans:      rows.filter(r => r.status === 'CLOSED').length,
    };

    return { success: true, data: { kpi, rows } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to load financial report.') };
  }
}

// ============================================================
// CSV EXPORT: DAILY (one row per collection on a given date)
// ============================================================

const DailyExportSchema = z.object({
  date:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date (YYYY-MM-DD)'),
  agentId: z.string().uuid().optional(),
});

export interface DailyExportRow {
  agentRef:        number | null;
  borrowerName:    string;
  phone:           string | null;
  agentName:       string;
  agentAlias:      string | null;
  routeArea:       string | null;
  loanStatus:      string;
  principal:       number;
  totalPayable:    number;
  currentBalance:  number;
  startDate:       string;
  mergedIntoRef:   string;
  mergedSources:   string;
  collectionDate:  string;
  amount:          number;
  method:          string;
  isPending:       string;
  balanceBefore:   number;
  balanceAfter:    number;
  notes:           string;
}

export interface DailyExportSummary {
  date:           string;
  totalCollected: number;
  cashTotal:      number;
  gpayTotal:      number;
  fuelExpense:    number;
  netCash:        number;
  collections:    number;
  pending:        number;
}

export async function exportDailyReportAction(
  rawInput: z.infer<typeof DailyExportSchema>,
): Promise<ActionResult<{ rows: DailyExportRow[]; summary: DailyExportSummary }>> {
  const parse = DailyExportSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const { date, agentId } = parse.data;

  try {
    const supabase = await createClient();

    // All collections on this date + joined loan/borrower/agent
    let colQuery = supabase
      .from('collections')
      .select(`
        id, collection_date, amount_paid, payment_method, is_pending,
        balance_before, balance_after, notes,
        loan:loans(id, route_number, status, principal_amount, total_payable,
                    current_balance, start_date, merged_into_loan_id),
        borrower:borrowers(id, name, phone),
        agent:agents(id, name, alias, route_area)
      `)
      .eq('collection_date', date)
      .order('created_at');

    if (agentId) colQuery = colQuery.eq('agent_id', agentId);
    const { data: cols, error: colErr } = await colQuery;
    if (colErr) return { success: false, error: friendlyDbError(colErr.message, 'Failed to export daily report.') };

    const { data: allLoans } = await supabase
      .from('loans')
      .select('id, route_number, status, merged_into_loan_id, start_date, closed_date');
    const lineageLoans: LineageLoan[] = (allLoans ?? []) as LineageLoan[];

    const rows: DailyExportRow[] = (cols ?? []).map(c => {
      const loan     = (Array.isArray(c.loan)     ? c.loan[0]     : c.loan)     as LineageLoan & { principal_amount: number; total_payable: number; current_balance: number } | null;
      const borrower = (Array.isArray(c.borrower) ? c.borrower[0] : c.borrower) as { name: string; phone: string | null } | null;
      const agent    = (Array.isArray(c.agent)    ? c.agent[0]    : c.agent)    as { name: string; alias: string | null; route_area: string | null } | null;

      const mergedInto   = loan ? getMergedIntoRef(loan, lineageLoans) : null;
      const mergedSources = loan ? getMergedSourceRefs(loan, lineageLoans) : '';

      return {
        agentRef:       loan?.route_number ?? null,
        borrowerName:   borrower?.name ?? 'Unknown',
        phone:          borrower?.phone ?? null,
        agentName:      agent?.name ?? 'Unknown',
        agentAlias:     agent?.alias ?? null,
        routeArea:      agent?.route_area ?? null,
        loanStatus:     loan?.status ?? 'UNKNOWN',
        principal:      Number(loan?.principal_amount ?? 0),
        totalPayable:   Number(loan?.total_payable ?? 0),
        currentBalance: Number(loan?.current_balance ?? 0),
        startDate:      loan?.start_date ?? '',
        mergedIntoRef:  mergedInto ? `#${mergedInto}` : '',
        mergedSources:  mergedSources,
        collectionDate: c.collection_date,
        amount:         Number(c.amount_paid ?? 0),
        method:         c.payment_method ?? 'CASH',
        isPending:      c.is_pending ? 'Yes' : 'No',
        balanceBefore:  Number(c.balance_before ?? 0),
        balanceAfter:   Number(c.balance_after ?? 0),
        notes:          c.notes ?? '',
      };
    });

    // Summary from daily_reports rollup
    let summaryQuery = supabase
      .from('daily_reports')
      .select('total_collected, cash_total, gpay_total, fuel_expense, net_cash_balance, collected_count, pending_count')
      .eq('report_date', date);
    if (agentId) summaryQuery = summaryQuery.eq('agent_id', agentId);
    const { data: summaryRows } = await summaryQuery;

    const summary: DailyExportSummary = {
      date,
      totalCollected: (summaryRows ?? []).reduce((s, r) => s + Number(r.total_collected ?? 0), 0),
      cashTotal:      (summaryRows ?? []).reduce((s, r) => s + Number(r.cash_total      ?? 0), 0),
      gpayTotal:      (summaryRows ?? []).reduce((s, r) => s + Number(r.gpay_total      ?? 0), 0),
      fuelExpense:    (summaryRows ?? []).reduce((s, r) => s + Number(r.fuel_expense    ?? 0), 0),
      netCash:        (summaryRows ?? []).reduce((s, r) => s + Number(r.net_cash_balance ?? 0), 0),
      collections:    (summaryRows ?? []).reduce((s, r) => s + (r.collected_count ?? 0), 0),
      pending:        (summaryRows ?? []).reduce((s, r) => s + (r.pending_count   ?? 0), 0),
    };

    return { success: true, data: { rows, summary } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to export daily report.') };
  }
}

// ============================================================
// CSV EXPORT: AGENT-WISE DAILY (grouped by agent with subtotals)
// ============================================================

export interface AgentDailySection {
  agentId:        string;
  agentName:      string;
  agentAlias:     string | null;
  routeArea:      string | null;
  rows:           DailyExportRow[];
  subtotal:       { cash: number; gpay: number; total: number; collections: number; pending: number };
}

export async function exportAgentwiseDailyAction(
  rawInput: { date: string },
): Promise<ActionResult<{ date: string; sections: AgentDailySection[] }>> {
  const parse = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const { date } = parse.data;

  try {
    const dailyRes = await exportDailyReportAction({ date });
    if (!dailyRes.success || !dailyRes.data) {
      return { success: false, error: dailyRes.error ?? 'Failed to fetch daily rows.' };
    }

    const rows = dailyRes.data.rows;
    const sectionsMap = new Map<string, AgentDailySection>();

    const supabase = await createClient();
    const { data: agents } = await supabase
      .from('agents')
      .select('id, name, alias, route_area');
    const agentsById = new Map((agents ?? []).map(a => [a.id, a]));

    for (const row of rows) {
      // Find the agent id by name (cols already have agentName; we'd ideally carry id forward)
      const agent = (agents ?? []).find(a => a.name === row.agentName);
      const key = agent?.id ?? row.agentName;
      const section: AgentDailySection = sectionsMap.get(key) ?? {
        agentId:    agent?.id ?? '',
        agentName:  row.agentName,
        agentAlias: row.agentAlias,
        routeArea:  row.routeArea,
        rows:       [] as DailyExportRow[],
        subtotal:   { cash: 0, gpay: 0, total: 0, collections: 0, pending: 0 },
      };
      section.rows.push(row);
      if (row.isPending === 'Yes') {
        section.subtotal.pending++;
      } else {
        section.subtotal.collections++;
        section.subtotal.total += row.amount;
        if (row.method === 'GPAY') section.subtotal.gpay += row.amount;
        else section.subtotal.cash += row.amount;
      }
      sectionsMap.set(key, section);
    }

    // Fill in missing details from agent lookup
    for (const [id, section] of sectionsMap.entries()) {
      const agent = agentsById.get(id);
      if (agent) {
        section.agentAlias = agent.alias;
        section.routeArea  = agent.route_area;
      }
    }

    const sections = [...sectionsMap.values()].sort((a, b) => a.agentName.localeCompare(b.agentName));
    return { success: true, data: { date, sections } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to export agent-wise report.') };
  }
}

// ============================================================
// CSV EXPORT: MONTHLY (one row per borrower, aggregated)
// ============================================================

const MonthlyExportSchema = z.object({
  month:   z.string().regex(/^\d{4}-\d{2}$/, 'Invalid month (YYYY-MM)'),
  agentId: z.string().uuid().optional(),
});

export interface MonthlyExportRow {
  agentRef:         number | null;
  borrowerName:     string;
  phone:            string | null;
  agentName:        string;
  agentAlias:       string | null;
  routeArea:        string | null;
  loanStatus:       string;
  principal:        number;
  totalPayable:     number;
  startDate:        string;
  mergedIntoRef:    string;
  mergedSources:    string;
  daysCollected:    number;
  daysPending:      number;
  totalCollected:   number;
  cashTotal:        number;
  gpayTotal:        number;
  firstCollection:  string | null;
  lastCollection:   string | null;
  openingBalance:   number;
  closingBalance:   number;
}

export async function exportMonthlyReportAction(
  rawInput: z.infer<typeof MonthlyExportSchema>,
): Promise<ActionResult<MonthlyExportRow[]>> {
  const parse = MonthlyExportSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const { month, agentId } = parse.data;

  try {
    const supabase = await createClient();
    const [year, mm] = month.split('-').map(Number);
    const from = `${year}-${String(mm).padStart(2, '0')}-01`;
    const lastDay = new Date(Date.UTC(year, mm, 0)).getUTCDate();
    const to   = `${year}-${String(mm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    let colQuery = supabase
      .from('collections')
      .select(`
        loan_id, borrower_id, agent_id, collection_date, amount_paid,
        payment_method, is_pending, balance_before, balance_after
      `)
      .gte('collection_date', from)
      .lte('collection_date', to);
    if (agentId) colQuery = colQuery.eq('agent_id', agentId);
    const { data: cols, error: colErr } = await colQuery;
    if (colErr) return { success: false, error: friendlyDbError(colErr.message, 'Failed to load monthly collections.') };

    // Group by loan_id
    const byLoan = new Map<string, {
      daysCollected: number; daysPending: number; total: number; cash: number; gpay: number;
      firstDate: string | null; lastDate: string | null;
      firstBalanceBefore: number | null; lastBalanceAfter: number | null;
    }>();

    for (const c of cols ?? []) {
      const prev = byLoan.get(c.loan_id) ?? {
        daysCollected: 0, daysPending: 0, total: 0, cash: 0, gpay: 0,
        firstDate: null, lastDate: null, firstBalanceBefore: null, lastBalanceAfter: null,
      };
      const amount = Number(c.amount_paid ?? 0);
      if (c.is_pending) {
        prev.daysPending++;
      } else {
        prev.daysCollected++;
        prev.total += amount;
        if (c.payment_method === 'GPAY') prev.gpay += amount;
        else prev.cash += amount;
      }
      if (!prev.firstDate || c.collection_date < prev.firstDate) {
        prev.firstDate          = c.collection_date;
        prev.firstBalanceBefore = Number(c.balance_before ?? 0);
      }
      if (!prev.lastDate || c.collection_date > prev.lastDate) {
        prev.lastDate         = c.collection_date;
        prev.lastBalanceAfter = Number(c.balance_after ?? 0);
      }
      byLoan.set(c.loan_id, prev);
    }

    // Fetch loan + borrower + agent details for every loan that had a collection
    const loanIds = [...byLoan.keys()];
    if (loanIds.length === 0) return { success: true, data: [] };

    const { data: loans } = await supabase
      .from('loans')
      .select(`
        id, route_number, status, principal_amount, total_payable, start_date,
        merged_into_loan_id, closed_date,
        borrower:borrowers(name, phone),
        agent:agents(name, alias, route_area)
      `)
      .in('id', loanIds);

    const { data: allLoans } = await supabase
      .from('loans')
      .select('id, route_number, status, merged_into_loan_id, start_date, closed_date');
    const lineageLoans: LineageLoan[] = (allLoans ?? []) as LineageLoan[];

    const rows: MonthlyExportRow[] = (loans ?? []).map(l => {
      const agg      = byLoan.get(l.id)!;
      const borrower = (Array.isArray(l.borrower) ? l.borrower[0] : l.borrower) as { name: string; phone: string | null } | null;
      const agent    = (Array.isArray(l.agent)    ? l.agent[0]    : l.agent)    as { name: string; alias: string | null; route_area: string | null } | null;
      const mergedInto = getMergedIntoRef(l as LineageLoan, lineageLoans);
      return {
        agentRef:        l.route_number,
        borrowerName:    borrower?.name ?? 'Unknown',
        phone:           borrower?.phone ?? null,
        agentName:       agent?.name ?? 'Unknown',
        agentAlias:      agent?.alias ?? null,
        routeArea:       agent?.route_area ?? null,
        loanStatus:      l.status,
        principal:       Number(l.principal_amount ?? 0),
        totalPayable:    Number(l.total_payable ?? 0),
        startDate:       l.start_date,
        mergedIntoRef:   mergedInto ? `#${mergedInto}` : '',
        mergedSources:   getMergedSourceRefs(l as LineageLoan, lineageLoans),
        daysCollected:   agg.daysCollected,
        daysPending:     agg.daysPending,
        totalCollected:  agg.total,
        cashTotal:       agg.cash,
        gpayTotal:       agg.gpay,
        firstCollection: agg.firstDate,
        lastCollection:  agg.lastDate,
        openingBalance:  agg.firstBalanceBefore ?? 0,
        closingBalance:  agg.lastBalanceAfter ?? 0,
      };
    });

    rows.sort((a, b) => (a.agentName.localeCompare(b.agentName)) || ((a.agentRef ?? 0) - (b.agentRef ?? 0)));
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to export monthly report.') };
  }
}

// ============================================================
// EXPORT: WEEKLY REPORT (7-day aggregation, agent-wise breakdown)
// ============================================================

export interface WeeklyExportRow {
  agentRef:         number | null;
  borrowerName:     string;
  phone:            string | null;
  agentName:        string;
  agentAlias:       string | null;
  loanStatus:       string;
  principal:        number;
  totalPayable:     number;
  currentBalance:   number;
  daysCollected:    number;
  daysPending:      number;
  totalCollected:   number;
  cashTotal:        number;
  gpayTotal:        number;
  openingBalance:   number;
  closingBalance:   number;
  mergedIntoRef:    string;
  mergedSources:    string;
}

export interface WeeklyExportSummary {
  weekStart:       string;
  weekEnd:         string;
  totalCollected:  number;
  cashTotal:       number;
  gpayTotal:       number;
  totalBorrowers:  number;
  totalAgents:     number;
}

const WeeklyExportSchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date (YYYY-MM-DD)'),
  agentId:   z.string().uuid().optional(),
});

export async function exportWeeklyReportAction(
  rawInput: z.infer<typeof WeeklyExportSchema>,
): Promise<ActionResult<{ rows: WeeklyExportRow[]; summary: WeeklyExportSummary }>> {
  const parse = WeeklyExportSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const { weekStart, agentId } = parse.data;

  try {
    const supabase = await createClient();

    // Calculate week end (7 days from start)
    const startDate = new Date(weekStart + 'T00:00:00Z');
    const endDate   = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + 6);
    const weekEnd = endDate.toISOString().split('T')[0];

    // Fetch all collections in the week range
    let colQuery = supabase
      .from('collections')
      .select(`
        loan_id, borrower_id, agent_id, collection_date, amount_paid,
        payment_method, is_pending, balance_before, balance_after
      `)
      .gte('collection_date', weekStart)
      .lte('collection_date', weekEnd);
    if (agentId) colQuery = colQuery.eq('agent_id', agentId);
    const { data: cols, error: colErr } = await colQuery;
    if (colErr) return { success: false, error: friendlyDbError(colErr.message, 'Failed to load weekly collections.') };

    // Group by loan_id
    const byLoan = new Map<string, {
      daysCollected: number; daysPending: number; total: number; cash: number; gpay: number;
      firstBalanceBefore: number | null; lastBalanceAfter: number | null;
      firstDate: string | null; lastDate: string | null;
    }>();

    for (const c of cols ?? []) {
      const prev = byLoan.get(c.loan_id) ?? {
        daysCollected: 0, daysPending: 0, total: 0, cash: 0, gpay: 0,
        firstBalanceBefore: null, lastBalanceAfter: null,
        firstDate: null, lastDate: null,
      };
      const amount = Number(c.amount_paid ?? 0);
      if (c.is_pending) {
        prev.daysPending++;
      } else {
        prev.daysCollected++;
        prev.total += amount;
        if (c.payment_method === 'GPAY') prev.gpay += amount;
        else prev.cash += amount;
      }
      if (!prev.firstDate || c.collection_date < prev.firstDate) {
        prev.firstDate          = c.collection_date;
        prev.firstBalanceBefore = Number(c.balance_before ?? 0);
      }
      if (!prev.lastDate || c.collection_date > prev.lastDate) {
        prev.lastDate         = c.collection_date;
        prev.lastBalanceAfter = Number(c.balance_after ?? 0);
      }
      byLoan.set(c.loan_id, prev);
    }

    const loanIds = [...byLoan.keys()];
    if (loanIds.length === 0) {
      return { success: true, data: { rows: [], summary: { weekStart, weekEnd, totalCollected: 0, cashTotal: 0, gpayTotal: 0, totalBorrowers: 0, totalAgents: 0 } } };
    }

    // Fetch loan + borrower + agent details
    const { data: loans } = await supabase
      .from('loans')
      .select(`
        id, route_number, status, principal_amount, total_payable,
        current_balance, start_date, merged_into_loan_id, closed_date,
        borrower:borrowers(name, phone),
        agent:agents(name, alias, route_area)
      `)
      .in('id', loanIds);

    const { data: allLoans } = await supabase
      .from('loans')
      .select('id, route_number, status, merged_into_loan_id, start_date, closed_date');
    const lineageLoans: LineageLoan[] = (allLoans ?? []) as LineageLoan[];

    const agentNames = new Set<string>();
    const rows: WeeklyExportRow[] = (loans ?? []).map(l => {
      const agg      = byLoan.get(l.id)!;
      const borrower = (Array.isArray(l.borrower) ? l.borrower[0] : l.borrower) as { name: string; phone: string | null } | null;
      const agent    = (Array.isArray(l.agent)    ? l.agent[0]    : l.agent)    as { name: string; alias: string | null; route_area: string | null } | null;
      const mergedInto = getMergedIntoRef(l as LineageLoan, lineageLoans);
      const agentName = agent?.name ?? 'Unknown';
      agentNames.add(agentName);

      return {
        agentRef:        l.route_number,
        borrowerName:    borrower?.name ?? 'Unknown',
        phone:           borrower?.phone ?? null,
        agentName,
        agentAlias:      agent?.alias ?? null,
        loanStatus:      l.status,
        principal:       Number(l.principal_amount ?? 0),
        totalPayable:    Number(l.total_payable ?? 0),
        currentBalance:  Number(l.current_balance ?? 0),
        daysCollected:   agg.daysCollected,
        daysPending:     agg.daysPending,
        totalCollected:  agg.total,
        cashTotal:       agg.cash,
        gpayTotal:       agg.gpay,
        openingBalance:  agg.firstBalanceBefore ?? 0,
        closingBalance:  agg.lastBalanceAfter ?? 0,
        mergedIntoRef:   mergedInto ? `#${mergedInto}` : '',
        mergedSources:   getMergedSourceRefs(l as LineageLoan, lineageLoans),
      };
    });

    rows.sort((a, b) => a.agentName.localeCompare(b.agentName) || ((a.agentRef ?? 0) - (b.agentRef ?? 0)));

    const summary: WeeklyExportSummary = {
      weekStart,
      weekEnd,
      totalCollected: rows.reduce((s, r) => s + r.totalCollected, 0),
      cashTotal:      rows.reduce((s, r) => s + r.cashTotal, 0),
      gpayTotal:      rows.reduce((s, r) => s + r.gpayTotal, 0),
      totalBorrowers: rows.length,
      totalAgents:    agentNames.size,
    };

    return { success: true, data: { rows, summary } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to export weekly report.') };
  }
}

// ============================================================
// CSV EXPORT: OVERALL (lifetime snapshot, one row per loan,
// paginated one file per agent)
// ============================================================

export interface OverallExportRow {
  agentRef:         number | null;
  borrowerName:     string;
  phone:            string | null;
  agentName:        string;
  agentAlias:       string | null;
  routeArea:        string | null;
  loanStatus:       string;
  principal:        number;
  totalPayable:     number;
  dailyInstallment: number;
  openingBalance:   number;
  currentBalance:   number;
  startDate:        string;
  endDate:          string | null;
  closedDate:       string | null;
  totalCollected:   number;
  daysActive:       number;
  mergeChain:       string;
  remarks:          string;
}

export interface OverallAgentBucket {
  agentId:    string;
  agentName:  string;
  agentAlias: string | null;
  rows:       OverallExportRow[];
}

export async function exportOverallReportAction(): Promise<
  ActionResult<{ agents: OverallAgentBucket[]; totalLoans: number }>
> {
  try {
    const supabase = await createClient();

    const { data: loans, error: loansErr } = await supabase
      .from('loans')
      .select(`
        id, route_number, status, principal_amount, total_payable,
        daily_installment, opening_balance, current_balance,
        start_date, end_date, closed_date, merged_into_loan_id, remarks,
        agent_id,
        borrower:borrowers(name, phone),
        agent:agents(id, name, alias, route_area)
      `)
      .order('agent_id')
      .order('route_number', { ascending: true, nullsFirst: false });

    if (loansErr) return { success: false, error: friendlyDbError(loansErr.message, 'Failed to load loans.') };

    const { data: allLoans } = await supabase
      .from('loans')
      .select('id, route_number, status, merged_into_loan_id, start_date, closed_date');
    const lineageLoans: LineageLoan[] = (allLoans ?? []) as LineageLoan[];

    // Lifetime collection totals per loan
    const { data: allCols } = await supabase
      .from('collections')
      .select('loan_id, amount_paid, is_pending');
    const collectionTotals = new Map<string, number>();
    for (const c of allCols ?? []) {
      if (c.is_pending) continue;
      collectionTotals.set(c.loan_id, (collectionTotals.get(c.loan_id) ?? 0) + Number(c.amount_paid ?? 0));
    }

    // Bucket per agent
    const bucketsMap = new Map<string, OverallAgentBucket>();
    const today = new Date();
    for (const l of loans ?? []) {
      const agent    = (Array.isArray(l.agent)    ? l.agent[0]    : l.agent)    as { id: string; name: string; alias: string | null; route_area: string | null } | null;
      const borrower = (Array.isArray(l.borrower) ? l.borrower[0] : l.borrower) as { name: string; phone: string | null } | null;
      const lineage  = buildMergeLineage(l as LineageLoan, lineageLoans);

      const startDate = new Date(l.start_date);
      const endCutoff = l.closed_date ? new Date(l.closed_date) : today;
      const daysActive = Math.max(0, Math.round((endCutoff.getTime() - startDate.getTime()) / 86400000));

      const row: OverallExportRow = {
        agentRef:         l.route_number,
        borrowerName:     borrower?.name ?? 'Unknown',
        phone:            borrower?.phone ?? null,
        agentName:        agent?.name ?? 'Unknown',
        agentAlias:       agent?.alias ?? null,
        routeArea:        agent?.route_area ?? null,
        loanStatus:       l.status,
        principal:        Number(l.principal_amount ?? 0),
        totalPayable:     Number(l.total_payable ?? 0),
        dailyInstallment: Number(l.daily_installment ?? 0),
        openingBalance:   Number(l.opening_balance ?? 0),
        currentBalance:   Number(l.current_balance ?? 0),
        startDate:        l.start_date,
        endDate:          l.end_date,
        closedDate:       l.closed_date,
        totalCollected:   collectionTotals.get(l.id) ?? 0,
        daysActive,
        mergeChain:       lineage.chainLabel,
        remarks:          l.remarks ?? '',
      };

      const agentKey = agent?.id ?? 'unassigned';
      const bucket = bucketsMap.get(agentKey) ?? {
        agentId:    agentKey,
        agentName:  agent?.name ?? 'Unassigned',
        agentAlias: agent?.alias ?? null,
        rows:       [],
      };
      bucket.rows.push(row);
      bucketsMap.set(agentKey, bucket);
    }

    const agents = [...bucketsMap.values()].sort((a, b) => a.agentName.localeCompare(b.agentName));
    return {
      success: true,
      data: { agents, totalLoans: (loans ?? []).length },
    };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to export overall report.') };
  }
}

// ============================================================
// EXPORT: OVERALL PENDING BORROWERS (outstanding balance > 0,
// grouped by agent, with full borrower + loan details)
// ============================================================

export interface PendingBorrowerRow {
  agentRef:          number | null;
  borrowerName:      string;
  phone:             string | null;
  address:           string | null;
  agentName:         string;
  agentAlias:        string | null;
  routeArea:         string | null;
  loanStatus:        string;
  principal:         number;
  totalPayable:      number;
  dailyInstallment:  number;
  openingBalance:    number;
  currentBalance:    number;
  totalCollected:    number;
  daysActive:        number;
  lastCollectionDate: string | null;
  lastCollectionAmt:  number;
  startDate:         string;
  mergedIntoRef:     string;
  mergedSources:     string;
  remarks:           string;
}

export interface PendingBorrowerSummary {
  totalBorrowers:    number;
  totalAgents:       number;
  totalOutstanding:  number;
  totalPrincipal:    number;
  totalCollected:    number;
}

export async function exportPendingBorrowersAction(): Promise<ActionResult<{
  rows: PendingBorrowerRow[];
  summary: PendingBorrowerSummary;
}>> {
  try {
    const supabase = await createClient();

    // Fetch all ACTIVE loans with balance > 0
    const { data: loans, error: loansErr } = await supabase
      .from('loans')
      .select(`
        id, route_number, status, principal_amount, total_payable,
        daily_installment, opening_balance, current_balance,
        start_date, remarks, merged_into_loan_id, closed_date,
        borrower:borrowers(id, name, phone, address),
        agent:agents(id, name, alias, route_area)
      `)
      .eq('status', 'ACTIVE')
      .gt('current_balance', 0)
      .order('agent_id')
      .order('route_number', { ascending: true, nullsFirst: false });

    if (loansErr) return { success: false, error: friendlyDbError(loansErr.message, 'Failed to load pending borrowers.') };
    if (!loans || loans.length === 0) return { success: true, data: { rows: [], summary: { totalBorrowers: 0, totalAgents: 0, totalOutstanding: 0, totalPrincipal: 0, totalCollected: 0 } } };

    // Get last collection for each loan
    const loanIds = loans.map(l => l.id);
    const { data: lastCollections } = await supabase
      .from('collections')
      .select('loan_id, collection_date, amount_paid')
      .in('loan_id', loanIds)
      .eq('is_pending', false)
      .order('collection_date', { ascending: false });

    // Build a map: loan_id → latest collection
    const lastColMap = new Map<string, { date: string; amount: number }>();
    for (const c of lastCollections ?? []) {
      if (!lastColMap.has(c.loan_id)) {
        lastColMap.set(c.loan_id, { date: c.collection_date, amount: Number(c.amount_paid ?? 0) });
      }
    }

    // Get total collected per loan
    const { data: colTotals } = await supabase
      .from('collections')
      .select('loan_id, amount_paid')
      .in('loan_id', loanIds)
      .eq('is_pending', false);

    const totalByLoan = new Map<string, number>();
    for (const c of colTotals ?? []) {
      totalByLoan.set(c.loan_id, (totalByLoan.get(c.loan_id) ?? 0) + Number(c.amount_paid ?? 0));
    }

    // Lineage for merge info
    const { data: allLoans } = await supabase
      .from('loans')
      .select('id, route_number, status, merged_into_loan_id, start_date, closed_date');
    const lineageLoans: LineageLoan[] = (allLoans ?? []) as LineageLoan[];

    const agentNames = new Set<string>();
    const today = new Date();

    const rows: PendingBorrowerRow[] = loans.map(l => {
      const borrower = (Array.isArray(l.borrower) ? l.borrower[0] : l.borrower) as { id: string; name: string; phone: string | null; address: string | null } | null;
      const agent    = (Array.isArray(l.agent)    ? l.agent[0]    : l.agent)    as { id: string; name: string; alias: string | null; route_area: string | null } | null;
      const mergedInto = getMergedIntoRef(l as LineageLoan, lineageLoans);
      const agentName = agent?.name ?? 'Unknown';
      agentNames.add(agentName);

      const startD = new Date(l.start_date);
      const daysActive = Math.max(1, Math.floor((today.getTime() - startD.getTime()) / 86400000));
      const lastCol = lastColMap.get(l.id);
      const totalCollected = totalByLoan.get(l.id) ?? 0;

      return {
        agentRef:           l.route_number,
        borrowerName:       borrower?.name ?? 'Unknown',
        phone:              borrower?.phone ?? null,
        address:            borrower?.address ?? null,
        agentName,
        agentAlias:         agent?.alias ?? null,
        routeArea:          agent?.route_area ?? null,
        loanStatus:         l.status,
        principal:          Number(l.principal_amount ?? 0),
        totalPayable:       Number(l.total_payable ?? 0),
        dailyInstallment:   Number(l.daily_installment ?? 0),
        openingBalance:     Number(l.opening_balance ?? 0),
        currentBalance:     Number(l.current_balance ?? 0),
        totalCollected,
        daysActive,
        lastCollectionDate: lastCol?.date ?? null,
        lastCollectionAmt:  lastCol?.amount ?? 0,
        startDate:          l.start_date,
        mergedIntoRef:      mergedInto ? `#${mergedInto}` : '',
        mergedSources:      getMergedSourceRefs(l as LineageLoan, lineageLoans),
        remarks:            l.remarks ?? '',
      };
    });

    rows.sort((a, b) => a.agentName.localeCompare(b.agentName) || ((a.agentRef ?? 0) - (b.agentRef ?? 0)));

    const summary: PendingBorrowerSummary = {
      totalBorrowers:   rows.length,
      totalAgents:      agentNames.size,
      totalOutstanding: rows.reduce((s, r) => s + r.currentBalance, 0),
      totalPrincipal:   rows.reduce((s, r) => s + r.principal, 0),
      totalCollected:   rows.reduce((s, r) => s + r.totalCollected, 0),
    };

    return { success: true, data: { rows, summary } };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to export pending borrowers.') };
  }
}

// ============================================================
// INLINE EDIT: Update borrower quick-edit fields
// ============================================================

const InlineEditSchema = z.object({
  borrowerId: z.string().uuid(),
  name:       z.string().min(2).max(200),
  phone:      z.string().max(50).nullable(),
  address:    z.string().max(500).nullable(),
});

export async function updateBorrowerInlineAction(
  rawInput: z.infer<typeof InlineEditSchema>,
): Promise<ActionResult> {
  const parse = InlineEditSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const userId = await ensureUserProfile(supabase);

    const { data: before } = await supabase
      .from('borrowers')
      .select('id, name, phone, address, agent_id')
      .eq('id', d.borrowerId)
      .maybeSingle();
    if (!before) return { success: false, error: 'Borrower not found.' };

    const { error } = await supabase
      .from('borrowers')
      .update({
        name:       d.name,
        phone:      d.phone,
        address:    d.address,
        updated_at: new Date().toISOString(),
      })
      .eq('id', d.borrowerId);
    if (error) return { success: false, error: friendlyDbError(error.message, 'Failed to update borrower.') };

    await supabase.from('audit_logs').insert({
      user_id:    userId,
      action:     'EDIT_BORROWER_INLINE',
      table_name: 'borrowers',
      record_id:  d.borrowerId,
      old_data:   { name: before.name, phone: before.phone, address: before.address },
      new_data:   { name: d.name, phone: d.phone, address: d.address },
    });

    revalidatePath('/reports/financial');
    revalidatePath(`/borrowers/${d.borrowerId}`);
    revalidatePath('/borrowers');
    return { success: true };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to update borrower.') };
  }
}

// ============================================================
// INLINE EDIT: Reassign borrower to a different agent
// ============================================================

const ReassignSchema = z.object({
  borrowerId: z.string().uuid(),
  newAgentId: z.string().uuid(),
});

export async function reassignBorrowerAgentAction(
  rawInput: z.infer<typeof ReassignSchema>,
): Promise<ActionResult> {
  const parse = ReassignSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const userId = await ensureUserProfile(supabase);

    // Verify target agent exists
    const { data: agent } = await supabase
      .from('agents')
      .select('id, name, is_active')
      .eq('id', d.newAgentId)
      .maybeSingle();
    if (!agent) return { success: false, error: 'Target agent not found.' };
    if (!agent.is_active) return { success: false, error: 'Target agent is deactivated.' };

    // Check if borrower has multiple active loans — block reassignment
    const { data: activeLoans } = await supabase
      .from('loans')
      .select('id, route_number, agent_id')
      .eq('borrower_id', d.borrowerId)
      .eq('status', 'ACTIVE');
    if ((activeLoans ?? []).length > 1) {
      return { success: false, error: 'Close or merge extra active loans before reassigning agent.' };
    }

    // If one active loan, route number must not collide at target
    if (activeLoans && activeLoans.length === 1 && activeLoans[0].route_number !== null) {
      const { data: clash } = await supabase
        .from('loans')
        .select('id')
        .eq('agent_id', d.newAgentId)
        .eq('route_number', activeLoans[0].route_number)
        .eq('status', 'ACTIVE')
        .maybeSingle();
      if (clash) {
        return { success: false, error: `Route #${activeLoans[0].route_number} already exists at target agent. Change route # first.` };
      }
    }

    // Update borrower + their single active loan (if any)
    const { data: before } = await supabase
      .from('borrowers')
      .select('id, agent_id')
      .eq('id', d.borrowerId)
      .maybeSingle();

    const { error: bErr } = await supabase
      .from('borrowers')
      .update({ agent_id: d.newAgentId, updated_at: new Date().toISOString() })
      .eq('id', d.borrowerId);
    if (bErr) return { success: false, error: friendlyDbError(bErr.message, 'Failed to reassign borrower.') };

    if (activeLoans && activeLoans.length === 1) {
      await supabase
        .from('loans')
        .update({ agent_id: d.newAgentId, updated_at: new Date().toISOString() })
        .eq('id', activeLoans[0].id);
    }

    await supabase.from('audit_logs').insert({
      user_id:    userId,
      action:     'REASSIGN_BORROWER_AGENT',
      table_name: 'borrowers',
      record_id:  d.borrowerId,
      old_data:   { agent_id: before?.agent_id ?? null },
      new_data:   { agent_id: d.newAgentId, new_agent_name: agent.name },
    });

    revalidatePath('/reports/financial');
    revalidatePath('/borrowers');
    revalidatePath(`/borrowers/${d.borrowerId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to reassign agent.') };
  }
}

// ============================================================
// INLINE EDIT: Update loan route # (quick edit)
// ============================================================

const UpdateRouteSchema = z.object({
  loanId:      z.string().uuid(),
  routeNumber: z.number().int().min(1).max(9999).nullable(),
});

export async function updateLoanRouteAction(
  rawInput: z.infer<typeof UpdateRouteSchema>,
): Promise<ActionResult> {
  const parse = UpdateRouteSchema.safeParse(rawInput);
  if (!parse.success) return { success: false, error: parse.error.issues[0].message };
  const d = parse.data;

  try {
    const supabase = await createClient();
    const userId = await ensureUserProfile(supabase);

    const { data: before } = await supabase
      .from('loans')
      .select('id, route_number, agent_id, status')
      .eq('id', d.loanId)
      .maybeSingle();
    if (!before) return { success: false, error: 'Loan not found.' };

    // Check route uniqueness per agent (only against ACTIVE loans)
    if (d.routeNumber !== null && before.status === 'ACTIVE') {
      const { data: clash } = await supabase
        .from('loans')
        .select('id')
        .eq('agent_id', before.agent_id)
        .eq('route_number', d.routeNumber)
        .eq('status', 'ACTIVE')
        .neq('id', d.loanId)
        .maybeSingle();
      if (clash) return { success: false, error: `Route #${d.routeNumber} already assigned at this agent.` };
    }

    const { error } = await supabase
      .from('loans')
      .update({ route_number: d.routeNumber, updated_at: new Date().toISOString() })
      .eq('id', d.loanId);
    if (error) return { success: false, error: friendlyDbError(error.message, 'Failed to update route.') };

    await supabase.from('audit_logs').insert({
      user_id:    userId,
      action:     'EDIT_LOAN_ROUTE',
      table_name: 'loans',
      record_id:  d.loanId,
      old_data:   { route_number: before.route_number },
      new_data:   { route_number: d.routeNumber },
    });

    revalidatePath('/reports/financial');
    revalidatePath('/loans');
    revalidatePath(`/loans/${d.loanId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: friendlyError(err, 'Failed to update route.') };
  }
}
