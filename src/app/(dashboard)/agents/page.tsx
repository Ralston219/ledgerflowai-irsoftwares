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
import { Badge, Plus } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AgentsPage() {
  const supabase = await createClient();
  const today    = new Date().toISOString().split("T")[0];

  const { data: agents } = await supabase
    .from("agents")
    .select(`
      id, name, alias, route_area, phone, is_active, created_at,
      loans:loans(id, status, current_balance),
      daily_reports:daily_reports(id, report_date, total_collected, collected_count, pending_count)
    `)
    .eq("is_active", true)
    .order("name");

  const list = agents ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">Team Management</h1>
          <p className="text-sm text-muted-foreground mt-1">{list.length} active collection agents</p>
        </div>
        <Link href="/agents/new" className="flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-secondary text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors">
          <Plus size={14} /> Add Agent
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {list.length === 0 ? (
          <div className="col-span-3 flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Badge size={48} className="mb-4 stroke-1 opacity-30" />
            <p>No agents found. Add agents to get started.</p>
          </div>
        ) : list.map((agent) => {
          type LoanRow   = { id: string; status: string; current_balance: number };
          type ReportRow = { id: string; report_date: string; total_collected: number; collected_count: number; pending_count: number };
          const activeLoans = (agent.loans as LoanRow[]).filter(l => l.status === "ACTIVE");
          const portfolio   = activeLoans.reduce((s, l) => s + (l.current_balance ?? 0), 0);
          const todayReport = (agent.daily_reports as ReportRow[]).find(r => r.report_date === today);
          const initials    = agent.name.split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase();
          const totalToday  = todayReport ? todayReport.collected_count + todayReport.pending_count : 0;
          const pct         = totalToday > 0 ? Math.round((todayReport!.collected_count / totalToday) * 100) : 0;

          return (
            <div key={agent.id} className="bg-card border border-border rounded-none p-6 space-y-5 relative overflow-hidden">
              <div className="absolute right-0 top-0 bottom-0 w-1 bg-chart-2" />
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-linear-to-br from-primary to-secondary text-white flex items-center justify-center font-black text-sm">{initials}</div>
                <div>
                  <h3 className="font-bold text-foreground">{agent.name}</h3>
                  <p className="text-[11px] text-muted-foreground">{agent.alias && <span className="font-mono mr-2">@{agent.alias}</span>}{agent.route_area}</p>
                  {agent.phone && <p className="text-[11px] text-muted-foreground font-mono">{agent.phone}</p>}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-muted/40 rounded-sm p-3 text-center">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Loans</p>
                  <p className="text-xl font-black text-primary">{activeLoans.length}</p>
                </div>
                <div className="bg-muted/40 rounded-sm p-3 text-center">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Portfolio</p>
                  <p className="text-sm font-black text-chart-3">₹{(portfolio/1000).toFixed(0)}K</p>
                </div>
                <div className="bg-muted/40 rounded-sm p-3 text-center">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Today</p>
                  <p className="text-sm font-black text-emerald-400">{todayReport ? `₹${(todayReport.total_collected/1000).toFixed(0)}K` : "—"}</p>
                </div>
              </div>
              {todayReport && (
                <div>
                  <div className="flex justify-between text-[10px] text-muted-foreground mb-1">
                    <span>{todayReport.collected_count} collected · {todayReport.pending_count} pending</span>
                    <span>{pct}%</span>
                  </div>
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div className="h-full bg-linear-to-r from-chart-2 to-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              )}
              <div className="flex gap-2">
                <Link href={`/import?agentId=${agent.id}`} className="flex-1 text-center text-[10px] uppercase tracking-widest font-bold py-2 bg-primary/10 border border-primary/20 text-primary hover:bg-primary hover:text-white rounded-sm transition-colors">
                  Import Report
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
