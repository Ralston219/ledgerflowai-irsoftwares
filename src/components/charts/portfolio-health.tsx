'use client';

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


import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend,
} from 'recharts';
import { Activity } from 'lucide-react';
import type { PortfolioHealthPoint } from '@/lib/analytics-actions';

interface Props {
  data:   PortfolioHealthPoint[];
  title?: string;
}

const STATUS_COLORS: Record<PortfolioHealthPoint['status'], string> = {
  ACTIVE:        '#10b981',   // emerald
  CLOSED:        '#94a3b8',   // slate
  MERGED_CLOSED: '#3b82f6',   // blue
  DEFAULTED:     '#ef4444',   // red
};

const STATUS_LABEL: Record<PortfolioHealthPoint['status'], string> = {
  ACTIVE:        'Active',
  CLOSED:        'Closed',
  MERGED_CLOSED: 'Merged',
  DEFAULTED:     'Defaulted',
};

function compactINR(n: number): string {
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000)   return `₹${(n / 1000).toFixed(1)}k`;
  return `₹${n}`;
}

export function PortfolioHealthChart({ data, title = 'Portfolio Health' }: Props) {
  const totalCount = data.reduce((s, d) => s + d.count, 0);
  const hasData = totalCount > 0;

  const chartData = data.map(d => ({
    ...d,
    label: STATUS_LABEL[d.status],
    color: STATUS_COLORS[d.status],
  }));

  return (
    <div className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center gap-2">
        <Activity size={14} className="text-primary" />
        <h3 className="font-bold text-xs uppercase tracking-widest text-primary">{title}</h3>
      </div>
      <div className="p-5">
        {!hasData ? (
          <div className="flex items-center justify-center h-[240px] text-muted-foreground text-sm">
            No loans yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={chartData}
                  dataKey="count"
                  nameKey="label"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={2}
                  stroke="var(--card)"
                  strokeWidth={2}
                >
                  {chartData.map((d, i) => <Cell key={i} fill={d.color} />)}
                </Pie>
                <Tooltip
                  formatter={(v, _name, entry) => {
                    const p = entry.payload as PortfolioHealthPoint & { color: string; label: string };
                    return [`${Number(v)} loans · ${compactINR(p.balance)}`, p.label];
                  }}
                  contentStyle={{
                    background: 'var(--card)',
                    border: '1px solid var(--border)',
                    borderRadius: 0,
                    fontSize: 12,
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: 11 }}
                  formatter={value => <span style={{ color: 'var(--muted-foreground)' }}>{value}</span>}
                />
              </PieChart>
            </ResponsiveContainer>

            {/* Breakdown table */}
            <div className="space-y-2">
              {chartData.map(d => {
                const pct = totalCount > 0 ? (d.count / totalCount) * 100 : 0;
                return (
                  <div key={d.status}>
                    <div className="flex justify-between items-center text-xs mb-1">
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <span className="w-2 h-2 rounded-full" style={{ background: d.color }} />
                        <span className="font-semibold text-foreground">{d.label}</span>
                      </span>
                      <span className="font-mono tabular-nums">
                        {d.count} · {compactINR(d.balance)}
                      </span>
                    </div>
                    <div className="h-1 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, background: d.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
