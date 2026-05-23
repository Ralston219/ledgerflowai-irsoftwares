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

import { createClient } from "@/db/supabase/server";
import {
  Users, Banknote, Clock, Wallet, ArrowRight, CheckCircle2, AlertTriangle,
  TrendingUp, TrendingDown, Upload, UserPlus, Bell,
} from "lucide-react";
import Link from "next/link";
import {
  getCollectionTrendAction,
  getAgentPerformanceAction,
  getPortfolioHealthAction,
  getWeekComparisonAction,
  getTopPendingBorrowersAction,
  getDashboardAnalyticsAction,
} from "@/lib/analytics-actions";
import { CollectionTrendChart }  from "@/components/charts/collection-trend";
import { AgentPerformanceChart } from "@/components/charts/agent-performance";
import { PortfolioHealthChart }  from "@/components/charts/portfolio-health";

export const dynamic = "force-dynamic";

function inr(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const today    = new Date().toISOString().split("T")[0];

  const [
    borrowersRes, loansRes, alertsRes, collectionsRes, reportsRes,
    analyticsRes,
  ] = await Promise.all([
    supabase.from("borrowers").select("id", { count: "exact", head: true }).eq("is_active", true),
    supabase.from("loans").select("id, current_balance").eq("status", "ACTIVE"),
    supabase.from("pending_alerts").select("id, type, severity, message, loan_id, borrower_id").eq("is_resolved", false).order("created_at", { ascending: false }).limit(6),
    supabase.from("collections").select("id, amount_paid, payment_method, collection_date, is_pending, loan:loans(id, route_number), borrower:borrowers(id, name), agent:agents(id, name)").eq("collection_date", today).order("created_at", { ascending: false }).limit(8),
    supabase.from("daily_reports").select("total_collected, collected_count, total_borrowers, pending_count, agent:agents(name)").eq("report_date", today),
    getDashboardAnalyticsAction(),
  ]);

  const totalBorrowers  = borrowersRes.count ?? 0;
  const activeLoans     = loansRes.data ?? [];
  const totalPortfolio  = activeLoans.reduce((s, l) => s + (l.current_balance ?? 0), 0);
  const pendingAlerts   = alertsRes.data ?? [];
  const recentCols      = collectionsRes.data ?? [];
  const todayReports    = reportsRes.data ?? [];
  const todayCollected  = todayReports.reduce((s, r) => s + (r.total_collected ?? 0), 0);
  const todayMet        = todayReports.reduce((s, r) => s + (r.collected_count ?? 0), 0);
  const todayTotal      = todayReports.reduce((s, r) => s + (r.total_borrowers ?? 0), 0);
  const todayPending    = todayReports.reduce((s, r) => s + (r.pending_count ?? 0), 0);

  const analytics  = analyticsRes.success && analyticsRes.data ? analyticsRes.data : null;
  const trend      = analytics?.trend      ?? [];
  const agentPerf  = analytics?.agentPerf  ?? [];
  const portfolio  = analytics?.portfolio  ?? [];
  const week       = analytics?.week       ?? null;
  const topPending = analytics?.topPending ?? [];

  const kpis = [
    { label: "Total Borrowers",     value: totalBorrowers.toLocaleString(),               sub: "Active accounts",                               icon: Users,    color: "chart-1" },
    { label: "Today's Collections", value: inr(todayCollected),                            sub: `${todayMet}/${todayTotal} collected`,           icon: Banknote, color: "chart-3" },
    { label: "Pending Today",       value: todayPending.toLocaleString(),                  sub: "Not yet collected",                             icon: Clock,    color: "destructive" },
    { label: "Active Loans",        value: activeLoans.length.toLocaleString(),            sub: `Portfolio ${inr(Math.round(totalPortfolio))}`,  icon: Wallet,   color: "chart-2" },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">Overview</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {new Date().toLocaleDateString("en-IN", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
          </p>
        </div>

        {/* Quick actions */}
        <div className="flex flex-wrap gap-2">
          <Link href="/import" className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-secondary text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors">
            <Upload size={13} /> Import Report
          </Link>
          <Link href="/borrowers/new" className="flex items-center gap-2 px-4 py-2 border border-border text-muted-foreground hover:text-primary hover:border-primary text-xs font-bold uppercase tracking-widest rounded-sm transition-colors">
            <UserPlus size={13} /> Add Borrower
          </Link>
          <Link href="/alerts" className="flex items-center gap-2 px-4 py-2 border border-border text-muted-foreground hover:text-primary hover:border-primary text-xs font-bold uppercase tracking-widest rounded-sm transition-colors">
            <Bell size={13} /> Alerts
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(kpi => (
          <div key={kpi.label} className="bg-card p-5 rounded-none border border-border shadow-sm flex items-start justify-between relative overflow-hidden group">
            <div className={`absolute left-0 top-0 bottom-0 w-1 bg-${kpi.color}`} />
            <div>
              <p className="text-[11px] text-muted-foreground uppercase font-bold mb-1 tracking-widest">{kpi.label}</p>
              <h3 className={`text-3xl font-black text-${kpi.color === "destructive" ? "destructive" : "primary"} tracking-tight tabular-nums`}>{kpi.value}</h3>
              <p className="text-[11px] text-muted-foreground font-semibold mt-2">{kpi.sub}</p>
            </div>
            <div className={`bg-${kpi.color}/10 p-2 rounded-sm group-hover:scale-110 transition-transform`}>
              <kpi.icon size={18} className={`text-${kpi.color}`} />
            </div>
          </div>
        ))}
      </div>

      {/* Week comparison */}
      {week && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <WeekCard label="This Week"  value={week.thisWeekTotal} count={week.thisWeekCount} accent="text-primary" />
          <WeekCard label="Last Week"  value={week.lastWeekTotal} count={week.lastWeekCount} accent="text-muted-foreground" />
          <div className="bg-card border border-border p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-muted-foreground uppercase font-bold mb-1 tracking-widest">Delta</p>
              <div className="flex items-baseline gap-2">
                <h3 className={`text-3xl font-black tabular-nums ${week.deltaPct >= 0 ? "text-emerald-400" : "text-destructive"}`}>
                  {week.deltaPct >= 0 ? "+" : ""}{week.deltaPct.toFixed(1)}%
                </h3>
                {week.deltaPct >= 0
                  ? <TrendingUp size={20} className="text-emerald-400" />
                  : <TrendingDown size={20} className="text-destructive" />}
              </div>
              <p className="text-[11px] text-muted-foreground font-semibold mt-2">
                vs last week ({inr(week.lastWeekTotal)})
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <CollectionTrendChart data={trend} />
        </div>
        <PortfolioHealthChart data={portfolio} />
      </div>

      <AgentPerformanceChart data={agentPerf} />

      {/* Bottom row: Today's Collections + Alerts + Top Pending */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Collections */}
        <div className="lg:col-span-2 bg-card rounded-none shadow-sm overflow-hidden border border-border">
          <div className="px-5 py-4 border-b border-border flex justify-between items-center bg-muted/30">
            <h3 className="font-bold text-sm tracking-wide text-primary uppercase">Today&apos;s Collections</h3>
            <Link href="/import" className="text-secondary font-bold text-[12px] hover:text-primary transition-colors flex items-center gap-1 uppercase tracking-wider">
              Import <ArrowRight size={14} />
            </Link>
          </div>
          <div className="overflow-x-auto">
            {recentCols.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <Banknote size={40} className="mb-3 stroke-1 opacity-30" />
                <p className="text-sm">No collections recorded today.</p>
                <Link href="/import" className="mt-3 text-xs text-secondary underline">Import WhatsApp report →</Link>
              </div>
            ) : (
              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-muted/50 text-[11px] uppercase tracking-widest text-muted-foreground font-bold">
                  <tr>
                    <th className="px-5 py-3 border-b border-border">Borrower</th>
                    <th className="px-5 py-3 border-b border-border">Agent</th>
                    <th className="px-5 py-3 border-b border-border text-right">Amount</th>
                    <th className="px-5 py-3 border-b border-border text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentCols.map(col => {
                    const borrower = col.borrower as { name?: string } | null;
                    const agent    = col.agent    as { name?: string } | null;
                    const loan     = col.loan     as { route_number?: number } | null;
                    return (
                      <tr key={col.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-primary">{borrower?.name ?? "—"}</p>
                          <p className="text-[10px] text-muted-foreground font-mono">Route #{loan?.route_number}</p>
                        </td>
                        <td className="px-5 py-3 text-sm text-muted-foreground">{agent?.name ?? "—"}</td>
                        <td className="px-5 py-3 font-mono text-right font-semibold">
                          {col.is_pending
                            ? <span className="text-amber-500 text-xs">PENDING</span>
                            : inr(col.amount_paid ?? 0)}
                        </td>
                        <td className="px-5 py-3 text-center">
                          {col.is_pending ? (
                            <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold text-amber-600 bg-amber-50 px-2 py-1 rounded-sm"><Clock size={10} /> Pending</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-sm"><CheckCircle2 size={10} /> Collected</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Alerts Panel */}
        <div className="bg-card rounded-none shadow-sm border border-border flex flex-col">
          <div className="px-5 py-4 border-b border-border flex justify-between items-center bg-muted/30">
            <h3 className="font-bold text-sm tracking-wide text-primary uppercase">Action Required</h3>
            {pendingAlerts.length > 0 && (
              <span className="bg-destructive text-white text-[10px] px-2 py-0.5 rounded-sm font-bold tracking-widest">
                {pendingAlerts.length} ALERTS
              </span>
            )}
          </div>
          <div className="divide-y divide-border flex-1">
            {pendingAlerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <CheckCircle2 size={36} className="mb-3 stroke-1 text-emerald-400 opacity-60" />
                <p className="text-sm">All clear — no pending alerts.</p>
              </div>
            ) : pendingAlerts.map(alert => (
              <div key={alert.id} className="p-4 hover:bg-muted/20 transition-colors">
                <div className="flex justify-between items-start mb-1">
                  <span className={`text-[10px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded-sm ${
                    alert.severity === "critical" || alert.severity === "high" ? "bg-destructive/10 text-destructive" :
                    alert.severity === "medium" ? "bg-amber-100 text-amber-700" : "bg-muted text-muted-foreground"
                  }`}>{alert.type.replace(/_/g, " ")}</span>
                  <span className={`w-2 h-2 rounded-full mt-1 ${
                    alert.severity === "critical" ? "bg-red-500" :
                    alert.severity === "high" ? "bg-orange-500" :
                    alert.severity === "medium" ? "bg-amber-500" : "bg-muted-foreground"
                  }`} />
                </div>
                <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{alert.message}</p>
              </div>
            ))}
          </div>
          {pendingAlerts.length > 0 && (
            <div className="p-4 border-t border-border bg-muted/10">
              <Link href="/alerts" className="w-full block py-2 text-center bg-primary hover:bg-secondary text-primary-foreground text-xs font-bold uppercase tracking-widest rounded-sm transition-colors flex items-center justify-center gap-2">
                <AlertTriangle size={12} /> Review All Alerts
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Top Pending Borrowers */}
      {topPending.length > 0 && (
        <div className="bg-card rounded-none shadow-sm border border-border overflow-hidden">
          <div className="px-5 py-4 border-b border-border bg-muted/30 flex justify-between items-center">
            <h3 className="font-bold text-sm tracking-wide text-primary uppercase">
              Top 5 Pending Borrowers (by balance)
            </h3>
            <Link href="/loans?status=ACTIVE" className="text-secondary font-bold text-[12px] hover:text-primary flex items-center gap-1 uppercase tracking-wider">
              All Loans <ArrowRight size={14} />
            </Link>
          </div>
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-muted/50 text-[11px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-5 py-3 border-b border-border">Borrower</th>
                <th className="px-5 py-3 border-b border-border">Route</th>
                <th className="px-5 py-3 border-b border-border">Agent</th>
                <th className="px-5 py-3 border-b border-border text-right">Outstanding</th>
                <th className="px-5 py-3 border-b border-border text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {topPending.map(t => (
                <tr key={t.loanId} className="hover:bg-muted/20 transition-colors">
                  <td className="px-5 py-3">
                    <Link href={`/borrowers/${t.borrowerId}`} className="font-semibold text-primary hover:underline">
                      {t.borrowerName}
                    </Link>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs">#{t.routeNumber ?? "—"}</td>
                  <td className="px-5 py-3 text-xs text-muted-foreground">{t.agentName ?? "—"}</td>
                  <td className="px-5 py-3 text-right font-mono font-bold text-destructive">{inr(t.balance)}</td>
                  <td className="px-5 py-3 text-center">
                    <Link
                      href={`/loans/${t.loanId}`}
                      className="text-[10px] uppercase tracking-widest font-bold text-secondary hover:text-primary border border-secondary/30 hover:border-primary rounded-sm px-2.5 py-1"
                    >
                      View Loan
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function WeekCard({
  label, value, count, accent,
}: { label: string; value: number; count: number; accent: string }) {
  return (
    <div className="bg-card border border-border p-5">
      <p className="text-[11px] text-muted-foreground uppercase font-bold mb-1 tracking-widest">{label}</p>
      <h3 className={`text-3xl font-black tracking-tight tabular-nums ${accent}`}>{inr(value)}</h3>
      <p className="text-[11px] text-muted-foreground font-semibold mt-2">{count} collections</p>
    </div>
  );
}
