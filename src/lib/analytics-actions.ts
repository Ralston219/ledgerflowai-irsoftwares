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
// LedgerFlow — Analytics Server Actions
// src/lib/analytics-actions.ts
//
// All read-only aggregations that feed the dashboard charts
// and the monthly reports view. Keeps the heavy queries off
// the main dashboard page so the critical path stays snappy.
// ============================================================

import { createClient } from '@/db/supabase/server';
import type { ActionResult } from '@/types';

// ----------------------------------------------------------------
// Date helpers (UTC to avoid DST/time-zone drift)
// ----------------------------------------------------------------
function toISODate(d: Date): string {
  return d.toISOString().split('T')[0];
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function startOfDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

// ============================================================
// COLLECTION TREND (last N days)
// ============================================================

export interface CollectionTrendPoint {
  date:       string;   // yyyy-mm-dd
  label:      string;   // short label for axis (e.g. "Mon 12")
  cash:       number;
  gpay:       number;
  total:      number;
}

export async function getCollectionTrendAction(
  days: number = 30,
): Promise<ActionResult<CollectionTrendPoint[]>> {
  try {
    const supabase = await createClient();
    const today = startOfDay(new Date());
    const start = addDays(today, -(days - 1));

    const { data, error } = await supabase
      .from('daily_reports')
      .select('report_date, cash_total, gpay_total, total_collected')
      .gte('report_date', toISODate(start))
      .lte('report_date', toISODate(today));

    if (error) return { success: false, error: error.message };

    // Aggregate per-day across agents
    const byDate = new Map<string, { cash: number; gpay: number; total: number }>();
    for (const row of data ?? []) {
      const key  = row.report_date;
      const prev = byDate.get(key) ?? { cash: 0, gpay: 0, total: 0 };
      byDate.set(key, {
        cash:  prev.cash  + Number(row.cash_total      ?? 0),
        gpay:  prev.gpay  + Number(row.gpay_total      ?? 0),
        total: prev.total + Number(row.total_collected ?? 0),
      });
    }

    // Walk the date range forward so missing days show as zeros
    const points: CollectionTrendPoint[] = [];
    for (let i = 0; i < days; i++) {
      const d = addDays(start, i);
      const iso = toISODate(d);
      const v   = byDate.get(iso) ?? { cash: 0, gpay: 0, total: 0 };
      points.push({
        date:  iso,
        label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        cash:  v.cash,
        gpay:  v.gpay,
        total: v.total,
      });
    }

    return { success: true, data: points };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// AGENT PERFORMANCE (this month by default)
// ============================================================

export interface AgentPerformancePoint {
  agentId:   string;
  name:      string;
  alias:     string | null;
  total:     number;
  cash:      number;
  gpay:      number;
  collected: number;
  pending:   number;
}

export async function getAgentPerformanceAction(
  monthISO?: string,   // 'yyyy-mm' — defaults to current month
): Promise<ActionResult<AgentPerformancePoint[]>> {
  try {
    const supabase = await createClient();
    const now   = new Date();
    const ym    = monthISO ?? `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const match = /^(\d{4})-(\d{2})$/.exec(ym);
    if (!match) return { success: false, error: 'Invalid month (expected yyyy-mm)' };

    const year  = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    const from  = toISODate(new Date(Date.UTC(year, month, 1)));
    const to    = toISODate(new Date(Date.UTC(year, month + 1, 0)));

    const { data: agentsData, error: agentsError } = await supabase
      .from('agents')
      .select('id, name, alias')
      .eq('is_active', true);

    if (agentsError) return { success: false, error: agentsError.message };

    const byAgent = new Map<string, AgentPerformancePoint>();
    
    // Initialize all active agents with 0
    for (const agent of agentsData ?? []) {
      byAgent.set(agent.id, {
        agentId:   agent.id,
        name:      agent.name,
        alias:     agent.alias,
        total:     0,
        cash:      0,
        gpay:      0,
        collected: 0,
        pending:   0,
      });
    }

    const { data, error } = await supabase
      .from('daily_reports')
      .select(`
        agent_id,
        total_collected, cash_total, gpay_total,
        collected_count, pending_count,
        agent:agents(id, name, alias)
      `)
      .gte('report_date', from)
      .lte('report_date', to);

    if (error) return { success: false, error: error.message };

    for (const row of data ?? []) {
      if (!row.agent_id) continue;
      
      const agent = (Array.isArray(row.agent) ? row.agent[0] : row.agent) as
        { id: string; name: string; alias: string | null } | null;
        
      const prev = byAgent.get(row.agent_id) ?? {
        agentId:   row.agent_id,
        name:      agent?.name  ?? 'Unknown',
        alias:     agent?.alias ?? null,
        total:     0,
        cash:      0,
        gpay:      0,
        collected: 0,
        pending:   0,
      };
      prev.total     += Number(row.total_collected ?? 0);
      prev.cash      += Number(row.cash_total      ?? 0);
      prev.gpay      += Number(row.gpay_total      ?? 0);
      prev.collected += row.collected_count ?? 0;
      prev.pending   += row.pending_count   ?? 0;
      byAgent.set(row.agent_id, prev);
    }

    const points = [...byAgent.values()].sort((a, b) => b.total - a.total);
    return { success: true, data: points };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// PORTFOLIO HEALTH (loan status distribution + value)
// ============================================================

export interface PortfolioHealthPoint {
  status:   'ACTIVE' | 'CLOSED' | 'MERGED_CLOSED' | 'DEFAULTED';
  count:    number;
  balance:  number;
}

export async function getPortfolioHealthAction(): Promise<ActionResult<PortfolioHealthPoint[]>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('loans')
      .select('status, current_balance, total_payable');

    if (error) return { success: false, error: error.message };

    const buckets = new Map<string, PortfolioHealthPoint>();
    for (const row of data ?? []) {
      const status = row.status as PortfolioHealthPoint['status'];
      const prev   = buckets.get(status) ?? { status, count: 0, balance: 0 };
      prev.count   += 1;
      // For active loans use current balance; for closed/merged use the historical total.
      prev.balance += Number(
        status === 'ACTIVE' || status === 'DEFAULTED'
          ? row.current_balance
          : row.total_payable
          ?? 0,
      );
      buckets.set(status, prev);
    }

    const order: PortfolioHealthPoint['status'][] = ['ACTIVE', 'DEFAULTED', 'CLOSED', 'MERGED_CLOSED'];
    const points = order
      .map(s => buckets.get(s))
      .filter((p): p is PortfolioHealthPoint => !!p);
    return { success: true, data: points };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// WEEK-OVER-WEEK COMPARISON (dashboard KPI)
// ============================================================

export interface WeekComparison {
  thisWeekTotal:    number;
  lastWeekTotal:    number;
  deltaPct:         number;     // positive = growth
  thisWeekCount:    number;
  lastWeekCount:    number;
}

export async function getWeekComparisonAction(): Promise<ActionResult<WeekComparison>> {
  try {
    const supabase = await createClient();
    const today    = startOfDay(new Date());
    const weekAgo  = addDays(today, -6);   // 7-day window including today
    const twoWeeks = addDays(today, -13);

    const { data, error } = await supabase
      .from('daily_reports')
      .select('report_date, total_collected, collected_count')
      .gte('report_date', toISODate(twoWeeks))
      .lte('report_date', toISODate(today));

    if (error) return { success: false, error: error.message };

    const weekAgoISO = toISODate(weekAgo);
    let thisWeekTotal = 0;
    let lastWeekTotal = 0;
    let thisWeekCount = 0;
    let lastWeekCount = 0;
    for (const r of data ?? []) {
      const amt  = Number(r.total_collected ?? 0);
      const cnt  = r.collected_count ?? 0;
      if (r.report_date >= weekAgoISO) {
        thisWeekTotal += amt;
        thisWeekCount += cnt;
      } else {
        lastWeekTotal += amt;
        lastWeekCount += cnt;
      }
    }

    const deltaPct = lastWeekTotal === 0
      ? (thisWeekTotal > 0 ? 100 : 0)
      : ((thisWeekTotal - lastWeekTotal) / lastWeekTotal) * 100;

    return {
      success: true,
      data: { thisWeekTotal, lastWeekTotal, deltaPct, thisWeekCount, lastWeekCount },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// TOP PENDING BORROWERS (largest outstanding balances)
// ============================================================

export interface TopPendingBorrower {
  borrowerId:   string;
  borrowerName: string;
  loanId:       string;
  routeNumber:  number | null;
  balance:      number;
  agentName:    string | null;
}

export async function getTopPendingBorrowersAction(
  limit: number = 5,
): Promise<ActionResult<TopPendingBorrower[]>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('loans')
      .select(`
        id, route_number, current_balance,
        borrower:borrowers(id, name),
        agent:agents(name)
      `)
      .eq('status', 'ACTIVE')
      .gt('current_balance', 0)
      .order('current_balance', { ascending: false })
      .limit(limit);

    if (error) return { success: false, error: error.message };

    const rows: TopPendingBorrower[] = (data ?? []).map(r => {
      const b = Array.isArray(r.borrower) ? r.borrower[0] : r.borrower;
      const a = Array.isArray(r.agent)    ? r.agent[0]    : r.agent;
      return {
        borrowerId:   b?.id ?? '',
        borrowerName: b?.name ?? 'Unknown',
        loanId:       r.id,
        routeNumber:  r.route_number,
        balance:      Number(r.current_balance ?? 0),
        agentName:    a?.name ?? null,
      };
    });
    return { success: true, data: rows };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// MONTHLY SUMMARY (for /reports/monthly)
// ============================================================

export interface MonthlySummary {
  monthISO:          string;        // yyyy-mm
  totalCollected:    number;
  cashTotal:         number;
  gpayTotal:         number;
  fuelTotal:         number;
  netCashTotal:      number;
  collectedCount:    number;
  pendingCount:      number;
  reportsCount:      number;
  byDay:             Array<{ date: string; total: number }>;
  byAgent:           AgentPerformancePoint[];
}

export async function getMonthlySummaryAction(
  monthISO?: string,
): Promise<ActionResult<MonthlySummary>> {
  try {
    const supabase = await createClient();
    const now  = new Date();
    const ym   = monthISO ?? `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const match = /^(\d{4})-(\d{2})$/.exec(ym);
    if (!match) return { success: false, error: 'Invalid month (expected yyyy-mm)' };

    const year  = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    const from  = toISODate(new Date(Date.UTC(year, month,     1)));
    const to    = toISODate(new Date(Date.UTC(year, month + 1, 0)));

    const { data, error } = await supabase
      .from('daily_reports')
      .select(`
        id, report_date, agent_id,
        total_collected, cash_total, gpay_total, fuel_expense, net_cash_balance,
        collected_count, pending_count, total_borrowers,
        agent:agents(id, name, alias)
      `)
      .gte('report_date', from)
      .lte('report_date', to);

    if (error) return { success: false, error: error.message };

    const rows = data ?? [];
    const totalCollected = rows.reduce((s, r) => s + Number(r.total_collected   ?? 0), 0);
    const cashTotal      = rows.reduce((s, r) => s + Number(r.cash_total        ?? 0), 0);
    const gpayTotal      = rows.reduce((s, r) => s + Number(r.gpay_total        ?? 0), 0);
    const fuelTotal      = rows.reduce((s, r) => s + Number(r.fuel_expense      ?? 0), 0);
    const netCashTotal   = rows.reduce((s, r) => s + Number(r.net_cash_balance  ?? 0), 0);
    const collectedCount = rows.reduce((s, r) => s + (r.collected_count ?? 0), 0);
    const pendingCount   = rows.reduce((s, r) => s + (r.pending_count   ?? 0), 0);

    // By-day breakdown for the line chart
    const byDateMap = new Map<string, number>();
    for (const r of rows) {
      byDateMap.set(r.report_date, (byDateMap.get(r.report_date) ?? 0) + Number(r.total_collected ?? 0));
    }
    const byDay: MonthlySummary['byDay'] = [];
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    for (let day = 1; day <= lastDay; day++) {
      const iso = toISODate(new Date(Date.UTC(year, month, day)));
      byDay.push({ date: iso, total: byDateMap.get(iso) ?? 0 });
    }

    // By-agent breakdown — reuse the same shape as the agent performance chart
    const { data: agentsData } = await supabase.from('agents').select('id, name, alias').eq('is_active', true);
    const byAgentMap = new Map<string, AgentPerformancePoint>();
    
    // Initialize all active agents with 0
    for (const agent of agentsData ?? []) {
      byAgentMap.set(agent.id, {
        agentId:   agent.id,
        name:      agent.name,
        alias:     agent.alias,
        total:     0,
        cash:      0,
        gpay:      0,
        collected: 0,
        pending:   0,
      });
    }

    for (const r of rows) {
      if (!r.agent_id) continue;
      const agent = (Array.isArray(r.agent) ? r.agent[0] : r.agent) as
        { id: string; name: string; alias: string | null } | null;
      const prev = byAgentMap.get(r.agent_id) ?? {
        agentId:   r.agent_id,
        name:      agent?.name  ?? 'Unknown',
        alias:     agent?.alias ?? null,
        total:     0,
        cash:      0,
        gpay:      0,
        collected: 0,
        pending:   0,
      };
      prev.total     += Number(r.total_collected ?? 0);
      prev.cash      += Number(r.cash_total      ?? 0);
      prev.gpay      += Number(r.gpay_total      ?? 0);
      prev.collected += r.collected_count ?? 0;
      prev.pending   += r.pending_count   ?? 0;
      byAgentMap.set(r.agent_id, prev);
    }
    const byAgent = [...byAgentMap.values()].sort((a, b) => b.total - a.total);

    return {
      success: true,
      data: {
        monthISO:       ym,
        totalCollected,
        cashTotal,
        gpayTotal,
        fuelTotal,
        netCashTotal,
        collectedCount,
        pendingCount,
        reportsCount:   rows.length,
        byDay,
        byAgent,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

// ============================================================
// COMBINED DASHBOARD DATA (single client, parallel queries)
//
// Reduces the number of Supabase client instantiations from 5
// (one per analytics action) to 1. The dashboard page calls
// this single action instead of 5 separate ones.
// ============================================================

export interface DashboardAnalytics {
  trend:       CollectionTrendPoint[];
  agentPerf:   AgentPerformancePoint[];
  portfolio:   PortfolioHealthPoint[];
  week:        WeekComparison | null;
  topPending:  TopPendingBorrower[];
}

export async function getDashboardAnalyticsAction(): Promise<ActionResult<DashboardAnalytics>> {
  try {
    const supabase = await createClient();
    const today    = startOfDay(new Date());
    const start30  = addDays(today, -29);
    const twoWeeks = addDays(today, -13);
    const weekAgo  = addDays(today, -6);
    const now      = new Date();
    const ym       = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const monthMatch = /^(\d{4})-(\d{2})$/.exec(ym)!;
    const year     = parseInt(monthMatch[1], 10);
    const month    = parseInt(monthMatch[2], 10) - 1;
    const monthFrom = toISODate(new Date(Date.UTC(year, month, 1)));
    const monthTo   = toISODate(new Date(Date.UTC(year, month + 1, 0)));

    // Fire all queries in parallel using the SAME client
    const [trendRes, agentRes, portfolioRes, weekRes, topRes] = await Promise.all([
      // Trend (30 days)
      supabase
        .from('daily_reports')
        .select('report_date, cash_total, gpay_total, total_collected')
        .gte('report_date', toISODate(start30))
        .lte('report_date', toISODate(today)),

      // Agent performance (this month)
      supabase
        .from('daily_reports')
        .select('agent_id, total_collected, cash_total, gpay_total, collected_count, pending_count, agent:agents(id, name, alias)')
        .gte('report_date', monthFrom)
        .lte('report_date', monthTo),

      // Portfolio health
      supabase
        .from('loans')
        .select('status, current_balance, total_payable'),

      // Week comparison (14 days)
      supabase
        .from('daily_reports')
        .select('report_date, total_collected, collected_count')
        .gte('report_date', toISODate(twoWeeks))
        .lte('report_date', toISODate(today)),

      // Top pending
      supabase
        .from('loans')
        .select('id, route_number, current_balance, borrower:borrowers(id, name), agent:agents(name)')
        .eq('status', 'ACTIVE')
        .gt('current_balance', 0)
        .order('current_balance', { ascending: false })
        .limit(5),
    ]);

    // ── Process trend ──
    const byDate = new Map<string, { cash: number; gpay: number; total: number }>();
    for (const row of trendRes.data ?? []) {
      const key = row.report_date;
      const prev = byDate.get(key) ?? { cash: 0, gpay: 0, total: 0 };
      byDate.set(key, {
        cash:  prev.cash  + Number(row.cash_total ?? 0),
        gpay:  prev.gpay  + Number(row.gpay_total ?? 0),
        total: prev.total + Number(row.total_collected ?? 0),
      });
    }
    const trend: CollectionTrendPoint[] = [];
    for (let i = 0; i < 30; i++) {
      const d = addDays(start30, i);
      const iso = toISODate(d);
      const v = byDate.get(iso) ?? { cash: 0, gpay: 0, total: 0 };
      trend.push({ date: iso, label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), ...v });
    }

    // ── Process agent performance ──
    const byAgent = new Map<string, AgentPerformancePoint>();
    for (const row of agentRes.data ?? []) {
      if (!row.agent_id) continue;
      const agent = (Array.isArray(row.agent) ? row.agent[0] : row.agent) as { id: string; name: string; alias: string | null } | null;
      const prev = byAgent.get(row.agent_id) ?? { agentId: row.agent_id, name: agent?.name ?? 'Unknown', alias: agent?.alias ?? null, total: 0, cash: 0, gpay: 0, collected: 0, pending: 0 };
      prev.total     += Number(row.total_collected ?? 0);
      prev.cash      += Number(row.cash_total ?? 0);
      prev.gpay      += Number(row.gpay_total ?? 0);
      prev.collected += row.collected_count ?? 0;
      prev.pending   += row.pending_count ?? 0;
      byAgent.set(row.agent_id, prev);
    }
    const agentPerf = [...byAgent.values()].sort((a, b) => b.total - a.total);

    // ── Process portfolio ──
    const buckets = new Map<string, PortfolioHealthPoint>();
    for (const row of portfolioRes.data ?? []) {
      const status = row.status as PortfolioHealthPoint['status'];
      const prev = buckets.get(status) ?? { status, count: 0, balance: 0 };
      prev.count += 1;
      prev.balance += Number(status === 'ACTIVE' || status === 'DEFAULTED' ? row.current_balance : row.total_payable ?? 0);
      buckets.set(status, prev);
    }
    const order: PortfolioHealthPoint['status'][] = ['ACTIVE', 'DEFAULTED', 'CLOSED', 'MERGED_CLOSED'];
    const portfolio = order.map(s => buckets.get(s)).filter((p): p is PortfolioHealthPoint => !!p);

    // ── Process week comparison ──
    const weekAgoISO = toISODate(weekAgo);
    let thisWeekTotal = 0, lastWeekTotal = 0, thisWeekCount = 0, lastWeekCount = 0;
    for (const r of weekRes.data ?? []) {
      const amt = Number(r.total_collected ?? 0);
      const cnt = r.collected_count ?? 0;
      if (r.report_date >= weekAgoISO) { thisWeekTotal += amt; thisWeekCount += cnt; }
      else { lastWeekTotal += amt; lastWeekCount += cnt; }
    }
    const deltaPct = lastWeekTotal === 0 ? (thisWeekTotal > 0 ? 100 : 0) : ((thisWeekTotal - lastWeekTotal) / lastWeekTotal) * 100;
    const week: WeekComparison = { thisWeekTotal, lastWeekTotal, deltaPct, thisWeekCount, lastWeekCount };

    // ── Process top pending ──
    const topPending: TopPendingBorrower[] = (topRes.data ?? []).map(r => {
      const b = Array.isArray(r.borrower) ? r.borrower[0] : r.borrower;
      const a = Array.isArray(r.agent) ? r.agent[0] : r.agent;
      return { borrowerId: b?.id ?? '', borrowerName: b?.name ?? 'Unknown', loanId: r.id, routeNumber: r.route_number, balance: Number(r.current_balance ?? 0), agentName: a?.name ?? null };
    });

    return { success: true, data: { trend, agentPerf, portfolio, week, topPending } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}
