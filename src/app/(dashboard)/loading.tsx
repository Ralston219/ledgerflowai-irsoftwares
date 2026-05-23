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
// Shared loading skeleton for all dashboard routes.
// Next.js shows this instantly while the server renders the
// real page, so navigation feels snappy even on slow queries.
// ============================================================

export default function DashboardLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Header skeleton */}
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-48 bg-muted rounded" />
          <div className="h-3 w-64 bg-muted/60 rounded" />
        </div>
        <div className="h-9 w-32 bg-muted rounded" />
      </div>

      {/* KPI row skeleton (4 cards) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="bg-card border border-border p-5 space-y-3">
            <div className="h-3 w-20 bg-muted rounded" />
            <div className="h-8 w-32 bg-muted/80 rounded" />
            <div className="h-3 w-24 bg-muted/40 rounded" />
          </div>
        ))}
      </div>

      {/* Chart / table area skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-card border border-border h-[260px] rounded-none" />
        <div className="bg-card border border-border h-[260px] rounded-none" />
      </div>

      {/* Long content skeleton */}
      <div className="bg-card border border-border rounded-none">
        <div className="h-12 border-b border-border bg-muted/30" />
        <div className="divide-y divide-border">
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} className="h-14 px-5 flex items-center gap-4">
              <div className="h-3 w-32 bg-muted rounded" />
              <div className="h-3 w-24 bg-muted/60 rounded" />
              <div className="h-3 w-20 bg-muted/60 rounded ml-auto" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
