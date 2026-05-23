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

// Financial report has heavier queries (joins across 4 tables + lineage walk),
// so it gets a more detailed skeleton.

export default function FinancialReportLoading() {
  return (
    <div className="space-y-5 animate-pulse">
      {/* Header */}
      <div className="h-8 w-56 bg-muted rounded" />

      {/* Filter bar */}
      <div className="bg-card border border-border p-4">
        <div className="flex flex-wrap gap-3 items-end">
          {[140, 120, 100, 100, 100, 80].map((w, i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 w-12 bg-muted/60 rounded" />
              <div className="h-8 bg-muted rounded-sm" style={{ width: w }} />
            </div>
          ))}
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="bg-card border border-border p-4 space-y-2">
            <div className="h-3 w-24 bg-muted/60 rounded" />
            <div className="h-7 w-32 bg-muted rounded" />
          </div>
        ))}
      </div>

      {/* Export bar */}
      <div className="flex flex-wrap gap-2">
        {[120, 140, 100, 100].map((w, i) => (
          <div key={i} className="h-8 bg-muted rounded-sm" style={{ width: w }} />
        ))}
      </div>

      {/* Table skeleton */}
      <div className="bg-card border border-border">
        <div className="h-12 border-b border-border bg-muted/30" />
        <div className="divide-y divide-border">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-12 px-3 flex items-center gap-3">
              <div className="h-3 w-12 bg-muted/60 rounded" />
              <div className="h-3 w-32 bg-muted rounded" />
              <div className="h-3 w-24 bg-muted/60 rounded" />
              <div className="h-3 w-20 bg-muted/60 rounded" />
              <div className="h-3 w-24 bg-muted/60 rounded ml-auto" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
