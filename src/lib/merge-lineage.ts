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
// LedgerFlow — Merge Lineage Helper
// src/lib/merge-lineage.ts
//
// Walks the loans.merged_into_loan_id chain in both directions
// so reports can show the complete merge history for any loan.
//
// Used by the financial report page (UI badges) and all CSV
// exports (merge chain columns).
// ============================================================

export interface LineageLoan {
  id:                   string;
  route_number:         number | null;
  status:               string;
  merged_into_loan_id:  string | null;
  start_date?:          string;
  closed_date?:         string | null;
}

export interface MergeLink {
  loanId:      string;
  routeNumber: number | null;
  date:        string | null;
  status:      string;
}

export interface MergeLineage {
  /** Loans that eventually point AT this loan (ancestors that got merged in). */
  sources:          MergeLink[];
  /** Chain from this loan forward — follows merged_into_loan_id until it ends. */
  mergedIntoChain:  MergeLink[];
  /** Pretty string for CSV: "#5 → #8 → #12 (current)". */
  chainLabel:       string;
  /** True if this loan was absorbed by another. */
  isMergedAway:     boolean;
  /** True if any loan was merged into this one. */
  hasAbsorbed:      boolean;
}

/**
 * Build the complete merge lineage for a single loan.
 *
 * - `sources`: recursively walks BACKWARD. If loan B was merged into A, and
 *   C was merged into B, then A.sources = [B, C] (full ancestry).
 * - `mergedIntoChain`: walks FORWARD via merged_into_loan_id. If this loan
 *   was merged into X, and X was later merged into Y, chain = [X, Y].
 * - `chainLabel`: human-readable arrow chain for CSV output.
 *
 * Handles cycles defensively (shouldn't happen but we guard anyway).
 */
export function buildMergeLineage(
  loan:     LineageLoan,
  allLoans: LineageLoan[],
): MergeLineage {
  // Build index once — O(n) instead of repeated scans
  const byId = new Map<string, LineageLoan>();
  const byMergedInto = new Map<string, LineageLoan[]>();
  for (const l of allLoans) {
    byId.set(l.id, l);
    if (l.merged_into_loan_id) {
      const arr = byMergedInto.get(l.merged_into_loan_id) ?? [];
      arr.push(l);
      byMergedInto.set(l.merged_into_loan_id, arr);
    }
  }

  // ── Forward walk: this loan → target → target's target → ...
  const mergedIntoChain: MergeLink[] = [];
  const visited = new Set<string>([loan.id]);
  let cursor: LineageLoan | undefined = loan;
  while (cursor?.merged_into_loan_id && !visited.has(cursor.merged_into_loan_id)) {
    visited.add(cursor.merged_into_loan_id);
    const next = byId.get(cursor.merged_into_loan_id);
    if (!next) break;
    mergedIntoChain.push({
      loanId:      next.id,
      routeNumber: next.route_number,
      date:        cursor.closed_date ?? null,
      status:      next.status,
    });
    cursor = next;
  }

  // ── Backward walk: find all loans that ultimately flow INTO this loan
  const sources: MergeLink[] = [];
  const sourceVisited = new Set<string>([loan.id]);
  function walkBackward(targetId: string): void {
    const children = byMergedInto.get(targetId) ?? [];
    for (const child of children) {
      if (sourceVisited.has(child.id)) continue;
      sourceVisited.add(child.id);
      sources.push({
        loanId:      child.id,
        routeNumber: child.route_number,
        date:        child.closed_date ?? null,
        status:      child.status,
      });
      walkBackward(child.id);
    }
  }
  walkBackward(loan.id);

  // ── Build pretty chain label for CSV
  // Example: "#5 + #7 → #12 → #20 (current)"
  const sourceRefs   = sources.map(s => `#${s.routeNumber ?? '?'}`);
  const forwardRefs  = mergedIntoChain.map(m => `#${m.routeNumber ?? '?'}`);
  const currentRef   = `#${loan.route_number ?? '?'}`;

  let chainLabel = '';
  if (sourceRefs.length > 0 && forwardRefs.length > 0) {
    chainLabel = `${sourceRefs.join(' + ')} → ${currentRef} → ${forwardRefs.join(' → ')} (current)`;
  } else if (sourceRefs.length > 0) {
    chainLabel = `${sourceRefs.join(' + ')} → ${currentRef} (current)`;
  } else if (forwardRefs.length > 0) {
    chainLabel = `${currentRef} → ${forwardRefs.join(' → ')} (current)`;
  } else {
    chainLabel = currentRef;
  }

  return {
    sources,
    mergedIntoChain,
    chainLabel,
    isMergedAway: mergedIntoChain.length > 0,
    hasAbsorbed:  sources.length > 0,
  };
}

/** Convenience: get the route number of the loan this one was merged into (immediate parent only). */
export function getMergedIntoRef(loan: LineageLoan, allLoans: LineageLoan[]): number | null {
  if (!loan.merged_into_loan_id) return null;
  const target = allLoans.find(l => l.id === loan.merged_into_loan_id);
  return target?.route_number ?? null;
}

/** Convenience: get comma-separated route numbers of loans that got merged into this one. */
export function getMergedSourceRefs(loan: LineageLoan, allLoans: LineageLoan[]): string {
  const sources = allLoans.filter(l => l.merged_into_loan_id === loan.id);
  return sources.map(s => `#${s.route_number ?? '?'}`).join('; ');
}
