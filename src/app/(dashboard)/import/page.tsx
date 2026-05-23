"use client";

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


import { useState, useTransition, useRef, useEffect, useCallback, Fragment } from "react";
import {
  MessageSquare, UploadCloud, ArrowRight, Save, Trash2,
  CheckCircle2, AlertTriangle, Clock, ChevronDown, RefreshCw, FileClock, X, UserPlus, Loader2
} from "lucide-react";
import {
  parseWhatsAppActionAI,
  saveImportAction,
  commitImportWithResolutionsAction,
  getAgentsAction,
  getDraftImportsAction,
  loadDraftImportAction,
  discardDraftImportAction,
  recordMatchCorrectionAction,
  bulkCreateFromParsedRowsAction,
  getImportRowIdsAction,
  type DraftImportSummary,
} from "@/lib/actions";
import type { VerificationRow, ParsedWhatsAppReport, DbLoan, RowStatus } from "@/types";
import { buildLoanLookup, matchAllLines } from "@/lib/matcher";
import { computeParsedTotals } from "@/lib/whatsapp-parser";
import { useSearchParams } from "next/navigation";
import { BulkCreatePreviewModal, type BulkCreateRow } from "./bulk-create-modal";



type Step = "paste" | "verify" | "done";

interface AgentOption { id: string; name: string; alias: string | null; }

// ── Row resolution: how to handle an unmatched row at commit time ──
type ResolutionState =
  | { type: 'match'; targetLoanId: string }
  | { type: 'create'; name: string; phone: string; routeNumber: string; principal: string }
  | { type: 'skip' };

// Parse "#NN Some Name" → { routeNumber, name }. routeNumber may be null.
function splitRouteName(parsedRouteName: string): { routeNumber: number | null; name: string } {
  const m = /^#(\S+)\s+(.+)$/.exec(parsedRouteName);
  if (!m) return { routeNumber: null, name: parsedRouteName.trim() };
  const routeStr = m[1];
  const name     = m[2].trim();
  const route    = /^\d+$/.test(routeStr) ? parseInt(routeStr, 10) : null;
  return { routeNumber: route, name };
}

// Decide a sensible default resolution for an unmatched row.
function defaultResolutionFor(row: VerificationRow, agentLoans: DbLoan[]): ResolutionState {
  const { routeNumber, name } = splitRouteName(row.parsedRouteName);
  const routeExists = routeNumber !== null
    && agentLoans.some(l => l.route_number === routeNumber);

  if (routeNumber !== null && !routeExists) {
    return {
      type:        'create',
      name:        name || '',
      phone:       '',
      routeNumber: String(routeNumber),
      principal:   '',
    };
  }
  return { type: 'skip' };
}

export default function ImportPage() {
  const searchParams = useSearchParams();
  const resumeId     = searchParams.get('resume');
  const [step, setStep]               = useState<Step>("paste");
  const [rawText, setRawText]         = useState("");
  const [agents, setAgents]           = useState<AgentOption[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [reports, setReports]         = useState<ParsedWhatsAppReport[]>([]);
  const [agentLoans, setAgentLoans]   = useState<DbLoan[]>([]);
  const [rows, setRows]               = useState<VerificationRow[]>([]);
  const [activeReport, setActiveReport] = useState(0);
  const [importId, setImportId]       = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<{total: number; pending: number} | null>(null);
  const [error, setError]             = useState<string | null>(null);
  const [isParsing, startParse]       = useTransition();
  const [isSaving, startSave]         = useTransition();
  const [isCommitting, startCommit]   = useTransition();
  const [drafts, setDrafts]           = useState<DraftImportSummary[]>([]);
  const [isLoadingDraft, startLoadDraft] = useTransition();
  const [isDiscardingDraft, startDiscardDraft] = useTransition();
  const [isBulkCreating, startBulkCreate] = useTransition();
  const [bulkCreateResult, setBulkCreateResult] = useState<{ created: number; skipped: number; errors: number } | null>(null);
  const [showBulkModal, setShowBulkModal] = useState(false);

  // ── Row resolutions for unmatched rows (keyed by lineNumber) ──
  const [resolutions, setResolutions] = useState<Record<number, ResolutionState>>({});
  // ── DB row IDs (import_rows.id) keyed by lineNumber, populated after Save Draft ──
  const [rowDbIds, setRowDbIds] = useState<Record<number, string>>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // ── Fetch agents + drafts on mount ─────────────────────────
  const refreshDrafts = useCallback(async () => {
    const res = await getDraftImportsAction();
    if (res.success && res.data) setDrafts(res.data);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [agentsRes] = await Promise.all([getAgentsAction(), refreshDrafts()]);
      if (cancelled) return;
      if (agentsRes.success && agentsRes.data) {
        setAgents(agentsRes.data);
      } else if (agentsRes.error) {
        setError(agentsRes.error);
      }
      setAgentsLoading(false);
    })();
    return () => { cancelled = true; };
  }, [refreshDrafts]);

  // ── Auto-seed / prune resolutions when the row set or agentLoans change ──
  useEffect(() => {
    setResolutions(prev => {
      const next: Record<number, ResolutionState> = {};
      for (const row of rows) {
        if (row.status !== 'unmatched') continue;
        // Preserve any user-edited resolution for this row
        next[row.lineNumber] = prev[row.lineNumber] ?? defaultResolutionFor(row, agentLoans);
      }
      return next;
    });
  }, [rows, agentLoans]);

  // ── Auto-resume from ?resume=[importId] (linked from Import History) ─
  useEffect(() => {
    if (!resumeId || agentsLoading) return;
    handleResumeDraft(resumeId);
    // Only fire once — when agents finish loading and resumeId is present
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentsLoading]);


  // ── Auto-match detected alias → DB agent ───────────────────
  function findAgentByAlias(alias: string | undefined | null): AgentOption | undefined {
    if (!alias) return undefined;
    const needle = alias.trim().toLowerCase();
    if (!needle) return undefined;
    return agents.find(a =>
      (a.alias ?? "").trim().toLowerCase() === needle ||
      a.name.trim().toLowerCase() === needle ||
      (a.alias ?? "").trim().toLowerCase().startsWith(needle) ||
      a.name.trim().toLowerCase().startsWith(needle)
    );
  }

  // ── Step 1: Parse ──────────────────────────────────────────
  function handleParse() {
    if (!rawText.trim()) return;
    setError(null);
    startParse(async () => {
      const res = await parseWhatsAppActionAI({ rawText, agentId: selectedAgentId || undefined });
      if (!res.success || !res.data) { setError(res.error ?? "Parse failed"); return; }

      const { reports: parsed, agentLoans: loans } = res.data;
      setReports(parsed);
      setAgentLoans(loans);
      setActiveReport(0);

      // Auto-match detected agent alias when nothing is selected yet
      if (!selectedAgentId && parsed[0]?.agentAlias) {
        const match = findAgentByAlias(parsed[0].agentAlias);
        if (match) setSelectedAgentId(match.id);
      }

      const lookup = buildLoanLookup(loans);
      const allRows = parsed.flatMap(r => matchAllLines(r.lines, lookup));
      setRows(allRows);
      setStep("verify");
    });
  }

  // ── Resume Draft: load saved rows + rebuild view ───────────
  function handleResumeDraft(draftImportId: string) {
    setError(null);
    startLoadDraft(async () => {
      const res = await loadDraftImportAction(draftImportId);
      if (!res.success || !res.data) { setError(res.error ?? "Failed to load draft"); return; }

      const d = res.data;
      setSelectedAgentId(d.agentId);
      setRawText(d.rawText);
      setImportId(d.importId);
      setAgentLoans(d.agentLoans);

      // Rebuild a "virtual report" so the verify UI's tabs/totals work
      const virtualReport: ParsedWhatsAppReport = {
        agentAlias:  d.agentAlias ?? d.agentName,
        reportDate:  d.reportDate,
        fuelExpense: 0,
        totalCash:   0,
        totalGpay:   0,
        reportedTotal:   0,
        reportedBalance: 0,
        rawText:     d.rawText,
        rawDateStr:  null,
        lines:       d.rows.map(r => ({
          lineNumber:    r.lineNumber,
          rawLine:       r.rawLine,
          routeNumber:   r.parsedRouteNumber,
          name:          r.parsedName,
          amount:        r.parsedAmount,
          isPending:     r.isPending,
          paymentMethod: r.paymentMethod,
        })),
      };
      setReports([virtualReport]);
      setActiveReport(0);

      // Reconstitute VerificationRows using saved matched_loan_id (not re-matched)
      const loanById = new Map<string, DbLoan>();
      for (const loan of d.agentLoans) loanById.set(loan.id, loan);

      const reconstructed: VerificationRow[] = d.rows.map(r => {
        const matchedLoan =
          (r.overrideLoanId && loanById.get(r.overrideLoanId)) ||
          (r.matchedLoanId && loanById.get(r.matchedLoanId)) ||
          null;
        return {
          lineNumber:       r.lineNumber,
          rawLine:          r.rawLine,
          parsedRouteName:  `#${r.parsedRouteNumber ?? '?'} ${r.parsedName}`,
          parsedAmount:     r.parsedAmount,
          isPending:        r.isPending,
          paymentMethod:    r.paymentMethod,
          matchedLoan:      matchedLoan ?? null,
          matchedBorrower:  matchedLoan?.borrower ?? null,
          confidenceScore:  r.confidenceScore,
          status:           r.status as RowStatus,
          errorMessage:     r.errorMessage,
          overrideAmount:   r.overrideAmount,
          overrideLoanId:   r.overrideLoanId,
        };
      });

      setRows(reconstructed);
      // Capture DB row IDs so we can commit with resolutions later
      setRowDbIds(Object.fromEntries(d.rows.map(r => [r.lineNumber, r.id])));
      setStep("verify");
    });
  }

  function handleDiscardDraft(draftImportId: string) {
    if (!confirm("Discard this draft? The parsed rows will be deleted.")) return;
    setError(null);
    startDiscardDraft(async () => {
      const res = await discardDraftImportAction(draftImportId);
      if (!res.success) { setError(res.error ?? "Failed to discard draft"); return; }
      await refreshDrafts();
    });
  }

  // ── Bulk Create: auto-create borrowers + loans ──
  // Opens a preview modal where user can edit names/routes/principals before confirming.
  function handleBulkCreate() {
    // Resolve the agent ID (same logic as Save Draft)
    let agentIdToUse = selectedAgentId;
    if (!agentIdToUse && reports[0]?.agentAlias) {
      const match = findAgentByAlias(reports[0].agentAlias);
      if (match) {
        agentIdToUse = match.id;
        setSelectedAgentId(match.id);
      }
    }
    if (!agentIdToUse) { setError("Select an agent first."); return; }

    const unmatchedRows = rows.filter(r => r.status === "unmatched");
    if (unmatchedRows.length === 0) {
      setError("No unmatched rows to process.");
      return;
    }

    // Open the preview modal
    setShowBulkModal(true);
  }

  // Get the preview rows for the modal
  function getBulkPreviewRows(): BulkCreateRow[] {
    return rows
      .filter(r => r.status === "unmatched")
      .map(r => {
        const match = /^#(\S+)\s+(.+)$/.exec(r.parsedRouteName);
        const routeStr = match?.[1];
        const name     = match?.[2] ?? r.parsedRouteName;
        const routeNumber = routeStr && /^\d+$/.test(routeStr) ? parseInt(routeStr, 10) : null;
        return {
          lineNumber:  r.lineNumber,
          name:        name.trim(),
          routeNumber,
          amount:      0,
          rawLine:     r.rawLine,
        };
      });
  }

  // Called when user confirms from the preview modal
  function handleBulkConfirm(confirmedRows: BulkCreateRow[]) {
    let agentIdToUse = selectedAgentId;
    if (!agentIdToUse && reports[0]?.agentAlias) {
      const match = findAgentByAlias(reports[0].agentAlias);
      if (match) {
        agentIdToUse = match.id;
        setSelectedAgentId(match.id);
      }
    }
    if (!agentIdToUse) { setError("Select an agent first."); setShowBulkModal(false); return; }

    setError(null);
    setBulkCreateResult(null);
    startBulkCreate(async () => {
      const payload = confirmedRows.map(r => ({
        lineNumber:  r.lineNumber,
        routeNumber: r.routeNumber,
        name:        r.name.trim(),
        amount:      r.amount,
      }));

      const res = await bulkCreateFromParsedRowsAction({
        agentId: agentIdToUse,
        rows:    payload,
        defaultPrincipal: 0, // Each row has its own amount; server uses row.amount if > 0
      });

      if (!res.success || !res.data) {
        setError(res.error ?? "Bulk create failed.");
        setShowBulkModal(false);
        return;
      }

      setBulkCreateResult({
        created: res.data.created,
        skipped: res.data.skipped,
        errors:  res.data.errors.length,
      });
      setShowBulkModal(false);

      // Re-parse so the newly-created loans appear in the matcher's agent loans
      if (res.data.created > 0) {
        const reparse = await parseWhatsAppActionAI({ rawText, agentId: agentIdToUse });
        if (reparse.success && reparse.data) {
          const { reports: parsed, agentLoans: loans } = reparse.data;
          setReports(parsed);
          setAgentLoans(loans);
          const lookup = buildLoanLookup(loans);
          const allRows = parsed.flatMap(r => matchAllLines(r.lines, lookup));
          setRows(allRows);
        }
      }
    });
  }

  // ── Row override handlers ──────────────────────────────────
  function overrideAmount(lineNumber: number, val: string) {
    const num = parseFloat(val.replace(/,/g, "")) || 0;
    setRows(prev => prev.map(r => r.lineNumber === lineNumber ? { ...r, overrideAmount: num } : r));
  }
  function removeRow(lineNumber: number) {
    setRows(prev => prev.map(r => r.lineNumber === lineNumber ? { ...r, status: "skipped" as const } : r));
  }
  function restoreRow(lineNumber: number) {
    setRows(prev => prev.map(r => r.lineNumber === lineNumber ? { ...r, status: r.matchedLoan ? "matched" : "unmatched" } : r));
  }

  // Manager picks a different loan from the dropdown → override match
  function overrideLoan(lineNumber: number, loanId: string) {
    if (!loanId) {
      // Cleared override → revert to original match (if any)
      setRows(prev => prev.map(r => r.lineNumber === lineNumber
        ? { ...r, overrideLoanId: null }
        : r));
      return;
    }
    const loan = agentLoans.find(l => l.id === loanId);
    if (!loan) return;
    setRows(prev => prev.map(r => r.lineNumber === lineNumber
      ? {
          ...r,
          overrideLoanId:  loan.id,
          matchedLoan:     loan,
          matchedBorrower: loan.borrower ?? null,
          status:          "verified",
          confidenceScore: 100,
          errorMessage:    null,
        }
      : r));
  }

  // "Teach the AI" — persist parsed name as alias on the corrected borrower
  async function teachAlias(row: VerificationRow) {
    const loanId = row.overrideLoanId ?? row.matchedLoan?.id;
    if (!loanId) {
      setError("Select a borrower before teaching the AI.");
      return;
    }
    // parsedRouteName looks like "#51 Sabin Das" — strip the "#NN " prefix
    const parsedName = row.parsedRouteName.replace(/^#\S+\s*/, "").trim();
    if (!parsedName) return;

    const ok = confirm(
      `Save "${parsedName}" as an alias for this borrower?\n\n` +
      `Next time this name appears, the matcher will recognise it automatically.`,
    );
    if (!ok) return;

    const res = await recordMatchCorrectionAction({ parsedName, correctedLoanId: loanId });
    if (!res.success) {
      setError(res.error ?? "Failed to save alias.");
      return;
    }
    setRows(prev => prev.map(r => r.lineNumber === row.lineNumber
      ? { ...r, status: "verified", confidenceScore: 100 }
      : r));
  }

  // ── Step 2: Save draft ─────────────────────────────────────
  function handleSave() {
    // Try one last auto-match before failing
    let agentIdToUse = selectedAgentId;
    if (!agentIdToUse && reports[0]?.agentAlias) {
      const match = findAgentByAlias(reports[0].agentAlias);
      if (match) {
        agentIdToUse = match.id;
        setSelectedAgentId(match.id);
      }
    }
    if (!agentIdToUse) { setError("Select an agent first."); return; }
    if (reports.length === 0) { setError("Nothing to save — parse a message first."); return; }
    setError(null);
    const rep = reports[activeReport];
    startSave(async () => {
      const payload = {
        agentId:       agentIdToUse,
        reportDate:    rep.reportDate,
        rawText:       rep.rawText,
        fuelExpense:   rep.fuelExpense ?? 0,
        reportedGpay:  rep.totalGpay ?? 0,
        reportedTotal: rep.reportedTotal ?? 0,
        rows: rows.filter(r => r.status !== "skipped").map(r => ({
          lineNumber:        r.lineNumber,
          rawLine:           r.rawLine,
          parsedRouteName:   r.parsedRouteName,
          parsedAmount:      r.parsedAmount,
          isPending:         r.isPending,
          paymentMethod:     r.paymentMethod,
          matchedLoanId:     r.matchedLoan?.id ?? null,
          matchedBorrowerId: r.matchedBorrower?.id ?? null,
          confidenceScore:   r.confidenceScore,
          status:            r.status,
          errorMessage:      r.errorMessage,
          overrideAmount:    r.overrideAmount,
          overrideLoanId:    r.overrideLoanId,
        })),
      };
      const res = await saveImportAction(payload);
      if (!res.success || !res.data) { setError(res.error ?? "Save failed"); return; }
      setImportId(res.data.importId);
      // Reconcile in-memory rows with their DB UUIDs (needed for commit-with-resolutions)
      const idsRes = await getImportRowIdsAction(res.data.importId);
      if (idsRes.success && idsRes.data) {
        setRowDbIds(Object.fromEntries(idsRes.data.map(r => [r.lineNumber, r.id])));
      }
      await refreshDrafts();
    });
  }

  // ── Resolution helpers ────────────────────────────────────
  function setResolution(lineNumber: number, next: ResolutionState) {
    setResolutions(prev => ({ ...prev, [lineNumber]: next }));
  }

  function patchCreate(lineNumber: number, patch: Partial<Extract<ResolutionState, { type: 'create' }>>) {
    setResolutions(prev => {
      const cur = prev[lineNumber];
      if (!cur || cur.type !== 'create') return prev;
      return { ...prev, [lineNumber]: { ...cur, ...patch } };
    });
  }

  // Counts used by the commit banner
  const matchedReadyCount = rows.filter(r =>
    r.status === 'matched' || r.status === 'verified'
  ).length;

  const resolvedMatchCount = rows.filter(r =>
    r.status === 'unmatched' && resolutions[r.lineNumber]?.type === 'match'
  ).length;

  const resolvedCreateCount = rows.filter(r =>
    r.status === 'unmatched' && resolutions[r.lineNumber]?.type === 'create'
  ).length;

  const resolvedSkipCount = rows.filter(r =>
    r.status === 'unmatched' && (resolutions[r.lineNumber]?.type ?? 'skip') === 'skip'
  ).length + rows.filter(r => r.status === 'skipped').length;

  const willRecordCount = matchedReadyCount + resolvedMatchCount + resolvedCreateCount;

  // ── Step 3: Commit (with inline resolutions) ───────────────
  function handleCommit() {
    if (!importId) { setError("Save the import first."); return; }
    setError(null);

    // Build resolutions payload only for rows that have a DB id (saved rows).
    const payload: Parameters<typeof commitImportWithResolutionsAction>[0]['resolutions'] = [];
    for (const row of rows) {
      if (row.status !== 'unmatched') continue;
      const dbId = rowDbIds[row.lineNumber];
      if (!dbId) continue; // not yet persisted; skip
      const r = resolutions[row.lineNumber] ?? { type: 'skip' as const };
      if (r.type === 'match') {
        if (!r.targetLoanId) {
          setError(`Line ${row.lineNumber}: pick a loan to match against, or choose Skip.`);
          return;
        }
        payload.push({ rowId: dbId, type: 'match', targetLoanId: r.targetLoanId });
      } else if (r.type === 'create') {
        const name = r.name.trim();
        if (name.length < 2) {
          setError(`Line ${row.lineNumber}: enter a borrower name (min 2 characters).`);
          return;
        }
        const route = r.routeNumber.trim() === '' ? null : parseInt(r.routeNumber, 10);
        if (route !== null && (!Number.isFinite(route) || route < 1 || route > 9999)) {
          setError(`Line ${row.lineNumber}: route number must be between 1 and 9999.`);
          return;
        }
        const principal = r.principal.trim() === '' ? 0 : parseFloat(r.principal.replace(/,/g, ''));
        if (!Number.isFinite(principal) || principal < 0) {
          setError(`Line ${row.lineNumber}: principal must be a non-negative number.`);
          return;
        }
        payload.push({
          rowId:            dbId,
          type:             'create',
          newBorrowerName:  name,
          newBorrowerPhone: r.phone.trim() || undefined,
          newRouteNumber:   route,
          newPrincipal:     principal,
        });
      } else {
        payload.push({ rowId: dbId, type: 'skip' });
      }
    }

    startCommit(async () => {
      const res = await commitImportWithResolutionsAction({ importId, resolutions: payload });
      if (!res.success || !res.data) { setError(res.error ?? "Commit failed"); return; }
      setCommitResult({ total: res.data.totalCollected, pending: res.data.pendingCount });
      setStep("done");
      await refreshDrafts();
    });
  }

  // ── Totals for active report ───────────────────────────────
  const activeRows = rows.filter(r => r.status !== "skipped");
  const totals = computeParsedTotals(activeRows.map(r => ({
    lineNumber:    r.lineNumber,
    rawLine:       r.rawLine,
    routeNumber:   null,
    name:          r.parsedRouteName,
    amount:        r.overrideAmount ?? r.parsedAmount,
    isPending:     r.isPending,
    paymentMethod: r.paymentMethod,
  })));

  const matchedCount   = activeRows.filter(r => r.status === "matched" || r.status === "verified").length;
  const unmatchedCount = activeRows.filter(r => r.status === "unmatched").length;
  const skippedCount   = rows.filter(r => r.status === "skipped").length;

  // Resolution counts (for all unmatched rows)
  const resolveCounts = (() => {
    let toCreate = 0, toMatch = 0, toSkip = 0, unresolved = 0;
    for (const row of rows) {
      if (row.status !== 'unmatched') continue;
      const r = resolutions[row.lineNumber];
      if (!r || r.type === 'skip') toSkip++;
      else if (r.type === 'create') {
        if (r.name.trim().length >= 2) toCreate++;
        else unresolved++;
      } else if (r.type === 'match') {
        if (r.targetLoanId) toMatch++;
        else unresolved++;
      }
    }
    return { toCreate, toMatch, toSkip, unresolved };
  })();

  // ── Confidence colour ──────────────────────────────────────
  function confidenceColor(score: number) {
    if (score >= 80) return "text-emerald-400";
    if (score >= 50) return "text-amber-400";
    return "text-red-400";
  }

  // ════════════════════════════════════════════════════════════
  // DONE SCREEN
  // ════════════════════════════════════════════════════════════
  if (step === "done" && commitResult) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-6 text-center">
        <div className="w-20 h-20 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
          <CheckCircle2 size={40} className="text-emerald-400" />
        </div>
        <div>
          <h2 className="text-2xl font-black text-white">Import Committed!</h2>
          <p className="text-muted-foreground mt-2">The daily collection has been saved to the ledger.</p>
        </div>
        <div className="grid grid-cols-2 gap-4 w-full max-w-sm">
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-widest mb-1">Total Collected</p>
            <p className="text-2xl font-black text-emerald-400">₹{commitResult.total.toLocaleString("en-IN")}</p>
          </div>
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-widest mb-1">Pending</p>
            <p className="text-2xl font-black text-amber-400">{commitResult.pending}</p>
          </div>
        </div>
        <button
          onClick={() => { setStep("paste"); setRawText(""); setRows([]); setImportId(null); setCommitResult(null); setReports([]); setResolutions({}); setRowDbIds({}); }}
          className="flex items-center gap-2 px-6 py-3 bg-primary hover:bg-secondary text-white rounded-lg text-sm font-bold uppercase tracking-widest transition-colors"
        >
          <RefreshCw size={16} /> Import Another Report
        </button>
      </div>
    );
  }

  // ════════════════════════════════════════════════════════════
  // MAIN UI
  // ════════════════════════════════════════════════════════════
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary">WhatsApp Smart Import</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Paste the agent&apos;s daily collection message → verify matches → commit to ledger.
          </p>
        </div>
        {/* Step indicator */}
        <div className="hidden md:flex items-center gap-2 text-xs font-bold uppercase tracking-widest">
          {(["paste", "verify", "done"] as Step[]).map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              <span className={`px-3 py-1 rounded-full border ${step === s ? "bg-primary text-white border-primary" : "border-border text-muted-foreground"}`}>
                {i + 1}. {s}
              </span>
              {i < 2 && <ArrowRight size={12} className="text-muted-foreground" />}
            </div>
          ))}
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="flex items-center gap-3 bg-destructive/10 border border-destructive/30 rounded-lg px-4 py-3">
          <AlertTriangle size={16} className="text-destructive shrink-0" />
          <p className="text-sm text-destructive">{error}</p>
          <button onClick={() => setError(null)} className="ml-auto text-destructive/60 hover:text-destructive">✕</button>
        </div>
      )}

      {/* ─── Resume Draft banner ─── */}
      {step === "paste" && drafts.length > 0 && (
        <div className="bg-amber-500/5 border border-amber-500/30 rounded-none shadow-sm">
          <div className="px-5 py-3 border-b border-amber-500/20 flex items-center gap-2">
            <FileClock size={14} className="text-amber-400" />
            <h3 className="font-bold text-xs uppercase tracking-widest text-amber-400">
              Drafts In Progress ({drafts.length})
            </h3>
          </div>
          <ul className="divide-y divide-amber-500/10">
            {drafts.map(d => (
              <li key={d.importId} className="px-5 py-3 flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">
                    {d.agentName}
                    {d.agentAlias && <span className="text-muted-foreground font-normal ml-1">({d.agentAlias})</span>}
                    <span className="text-muted-foreground font-mono text-xs ml-3">{d.reportDate}</span>
                  </p>
                  <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                    {d.totalRows} rows · {d.matchedRows} matched · ₹{d.totalAmount.toLocaleString("en-IN")} ·
                    updated {new Date(d.updatedAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleResumeDraft(d.importId)}
                    disabled={isLoadingDraft || isDiscardingDraft}
                    className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded-sm transition-colors disabled:opacity-50"
                  >
                    {isLoadingDraft ? "Loading…" : "Resume"}
                  </button>
                  <button
                    onClick={() => handleDiscardDraft(d.importId)}
                    disabled={isLoadingDraft || isDiscardingDraft}
                    className="p-1.5 text-muted-foreground hover:text-destructive rounded transition-colors disabled:opacity-50"
                    title="Discard draft"
                  >
                    <X size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === "paste" && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Agent selector */}
          <div className="xl:col-span-1 bg-card border border-border rounded-none shadow-sm p-5 space-y-4">
            <h3 className="font-bold text-xs uppercase tracking-widest text-primary">1. Select Agent</h3>
            <p className="text-xs text-muted-foreground">
              The parser will auto-detect agent name from the message header. You can also manually select below.
            </p>
            <div className="relative">
              <select
                value={selectedAgentId}
                onChange={e => setSelectedAgentId(e.target.value)}
                disabled={agentsLoading}
                className="w-full appearance-none bg-muted border border-border rounded-md px-4 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-secondary/50 disabled:opacity-60"
              >
                <option value="">
                  {agentsLoading ? "— Loading agents… —" : "— Auto-detect from message —"}
                </option>
                {agents.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}{a.alias ? ` (${a.alias})` : ""}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            </div>
            {!agentsLoading && agents.length === 0 && (
              <p className="text-[11px] text-amber-400">
                ⚠️ No agents found. Add one under the Agents page before importing.
              </p>
            )}
            <div className="pt-2 border-t border-border">
              <p className="text-[11px] text-muted-foreground font-mono">
                💡 The system matches route numbers (e.g. <code className="bg-muted px-1">(1)Vinod</code>) to borrowers automatically.
              </p>
            </div>
          </div>

          {/* Paste area */}
          <div className="xl:col-span-2 flex flex-col bg-card border border-border shadow-sm" style={{ minHeight: 480 }}>
            <div className="px-5 py-3 border-b border-border bg-muted/30 flex justify-between items-center">
              <h3 className="font-bold text-xs tracking-widest text-primary uppercase flex items-center gap-2">
                <MessageSquare size={14} /> 2. Paste WhatsApp Message
              </h3>
              <button
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard.readText();
                    if (text) setRawText(text);
                  } catch {
                    // Clipboard permission denied — prompt user to paste manually
                    const ta = textareaRef.current;
                    if (ta) { ta.focus(); ta.placeholder = 'Press Ctrl+V to paste your message here...'; }
                  }
                }}
                className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground hover:text-primary transition-colors"
              >
                📋 Paste from Clipboard
              </button>
            </div>
            <textarea
              ref={textareaRef}
              className="flex-1 w-full p-5 resize-none bg-background text-sm font-mono focus:outline-none placeholder:text-muted-foreground/40"
              placeholder={"Paste agent's WhatsApp message here...\n\nExample:\n*02/05/2026*(Manu)\n\n1.(1)Vinod =\n15.Arun Dry Clean=1400\n16.(51)Vipin=1000"}
              value={rawText}
              onChange={e => setRawText(e.target.value)}
            />
            <div className="p-4 border-t border-border bg-muted/30 flex justify-between items-center">
              <p className="text-xs text-muted-foreground font-mono">
                {rawText.split("\n").filter(l => l.trim()).length} lines detected
              </p>
              <button
                onClick={handleParse}
                disabled={!rawText.trim() || isParsing}
                className="bg-primary hover:bg-secondary disabled:bg-muted disabled:text-muted-foreground text-white px-6 py-2.5 text-xs font-bold uppercase tracking-widest flex items-center gap-2 rounded-sm transition-colors"
              >
                {isParsing ? <><span className="animate-spin">⟳</span> Parsing…</> : <>Parse & Match <ArrowRight size={14} /></>}
              </button>
            </div>
          </div>
        </div>
      )}

      {step === "verify" && (
        <div className="space-y-4">
          {/* Report tabs (multi-agent) */}
          {reports.length > 1 && (
            <div className="flex gap-2">
              {reports.map((r, i) => (
                <button
                  key={i}
                  onClick={() => setActiveReport(i)}
                  className={`px-4 py-2 text-xs font-bold uppercase tracking-widest rounded-sm transition-colors border ${activeReport === i ? "bg-primary text-white border-primary" : "border-border text-muted-foreground hover:border-primary/50"}`}
                >
                  {r.agentAlias} — {r.reportDate}
                </button>
              ))}
            </div>
          )}

          {/* Summary bar */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { label: "Total Lines", value: activeRows.length, color: "text-foreground" },
              { label: "Matched", value: matchedCount, color: "text-emerald-400" },
              { label: "Unmatched", value: unmatchedCount, color: "text-red-400" },
              { label: "Skipped", value: skippedCount, color: "text-muted-foreground" },
              { label: "Total Collected", value: `₹${totals.totalCollected.toLocaleString("en-IN")}`, color: "text-chart-3 font-black" },
            ].map(stat => (
              <div key={stat.label} className="bg-card border border-border rounded-sm p-3">
                <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">{stat.label}</p>
                <p className={`text-lg font-bold tabular-nums ${stat.color}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          {/* Agent-reported summary (Fuel / GPay / Total / Balance) */}
          {reports[activeReport] && (reports[activeReport].fuelExpense > 0 || reports[activeReport].reportedTotal > 0 || reports[activeReport].totalGpay > 0) && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {reports[activeReport].reportedTotal > 0 && (
                <div className="bg-card border border-border rounded-sm p-3">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Agent Reported Total</p>
                  <p className="text-lg font-bold tabular-nums text-chart-3">₹{reports[activeReport].reportedTotal.toLocaleString("en-IN")}</p>
                </div>
              )}
              {reports[activeReport].totalGpay > 0 && (
                <div className="bg-card border border-border rounded-sm p-3">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">GPay (Agent)</p>
                  <p className="text-lg font-bold tabular-nums text-blue-400">₹{reports[activeReport].totalGpay.toLocaleString("en-IN")}</p>
                </div>
              )}
              {reports[activeReport].fuelExpense > 0 && (
                <div className="bg-card border border-border rounded-sm p-3">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Fuel Expense</p>
                  <p className="text-lg font-bold tabular-nums text-amber-400">₹{reports[activeReport].fuelExpense.toLocaleString("en-IN")}</p>
                </div>
              )}
              {reports[activeReport].reportedBalance > 0 && (
                <div className="bg-card border border-border rounded-sm p-3">
                  <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Net Balance (Agent)</p>
                  <p className="text-lg font-bold tabular-nums text-emerald-400">₹{reports[activeReport].reportedBalance.toLocaleString("en-IN")}</p>
                </div>
              )}
            </div>
          )}

          {/* ─── Unmatched rows helper ─── */}
          {unmatchedCount >= 1 && (
            <div className="bg-blue-500/5 border border-blue-500/30 rounded-sm p-4 flex items-start gap-4">
              <UserPlus size={18} className="text-blue-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-blue-300 mb-1">Unmatched borrowers detected</h3>
                <p className="text-xs text-blue-200/80 leading-relaxed">
                  {unmatchedCount} row{unmatchedCount > 1 ? 's are' : ' is'} unmatched. You can resolve each row individually below (Create / Match / Skip),
                  or click &quot;Bulk Create&quot; to auto-create a borrower + placeholder loan (principal ₹0) for all unmatched rows at once.
                </p>
                {bulkCreateResult && (
                  <p className="text-xs text-emerald-300 mt-2">
                    ✅ Created {bulkCreateResult.created} · Skipped {bulkCreateResult.skipped}
                    {bulkCreateResult.errors > 0 && ` · ${bulkCreateResult.errors} errors`}
                  </p>
                )}
              </div>
              <button
                onClick={handleBulkCreate}
                disabled={isBulkCreating}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors shrink-0"
              >
                {isBulkCreating ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
                {isBulkCreating ? "Creating…" : "Bulk Create Borrowers"}
              </button>
            </div>
          )}

          {/* Bulk Create Preview Modal */}
          {showBulkModal && (
            <BulkCreatePreviewModal
              rows={getBulkPreviewRows()}
              onConfirm={handleBulkConfirm}
              onCancel={() => setShowBulkModal(false)}
              isCreating={isBulkCreating}
            />
          )}

          {/* Verification table */}
          <div className="bg-card border border-border shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-border bg-muted/30 flex justify-between items-center">
              <h3 className="font-bold text-xs uppercase tracking-widest text-primary flex items-center gap-2">
                <UploadCloud size={14} /> Verify Matches — {reports[activeReport]?.agentAlias} ({reports[activeReport]?.reportDate})
              </h3>
              <button
                onClick={() => { setStep("paste"); setRows([]); setResolutions({}); setRowDbIds({}); setImportId(null); }}
                className="text-[10px] text-muted-foreground hover:text-primary uppercase tracking-widest font-bold"
              >
                ← Re-paste
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold sticky top-0">
                  <tr>
                    <th className="px-4 py-3 border-b border-border w-8">#</th>
                    <th className="px-4 py-3 border-b border-border">Raw Line</th>
                    <th className="px-4 py-3 border-b border-border">Matched Borrower</th>
                    <th className="px-4 py-3 border-b border-border">Confidence</th>
                    <th className="px-4 py-3 border-b border-border">Method</th>
                    <th className="px-4 py-3 border-b border-border text-right">Amount (₹)</th>
                    <th className="px-4 py-3 border-b border-border text-center">Status</th>
                    <th className="px-4 py-3 border-b border-border text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map(row => {
                    const isSkipped = row.status === "skipped";
                    const resolution = resolutions[row.lineNumber];
                    const showResolver = row.status === "unmatched";
                    return (
                      <Fragment key={row.lineNumber}>
                      <tr
                        className={`transition-colors ${
                          isSkipped ? "opacity-40 bg-muted/20" :
                          row.status === "unmatched" ? "bg-destructive/5 hover:bg-destructive/10" :
                          "hover:bg-muted/20"
                        }`}
                      >
                        <td className="px-4 py-2.5 text-[10px] text-muted-foreground font-mono">{row.lineNumber}</td>
                        <td className="px-4 py-2.5">
                          <p className="font-mono text-[11px] text-muted-foreground max-w-[180px] truncate" title={row.rawLine}>{row.rawLine}</p>
                          <p className="text-xs font-semibold text-foreground mt-0.5">{row.parsedRouteName}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          {row.matchedBorrower ? (
                            <div className="space-y-1">
                              <p className="text-xs font-semibold text-primary">{row.matchedBorrower.name}</p>
                              <p className="text-[10px] text-muted-foreground font-mono">Route #{row.matchedLoan?.route_number} • Bal: ₹{row.matchedLoan?.current_balance?.toLocaleString("en-IN")}</p>
                              {(row.status === "unmatched" || row.confidenceScore < 80) && agentLoans.length > 0 && (
                                <div className="flex items-center gap-1 pt-1">
                                  <select
                                    value={row.overrideLoanId ?? ""}
                                    onChange={e => overrideLoan(row.lineNumber, e.target.value)}
                                    className="text-[10px] bg-muted border border-border rounded-sm px-1.5 py-0.5 text-foreground focus:outline-none focus:border-secondary max-w-[160px]"
                                    title="Override matched loan"
                                  >
                                    <option value="">Change match…</option>
                                    {agentLoans.map(l => (
                                      <option key={l.id} value={l.id}>
                                        {l.borrower?.name ?? "?"} · #{l.route_number ?? "?"}
                                      </option>
                                    ))}
                                  </select>
                                  {row.overrideLoanId && (
                                    <button
                                      onClick={() => teachAlias(row)}
                                      className="text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-sm bg-primary/10 hover:bg-primary/20 text-primary border border-primary/30"
                                      title="Save parsed name as alias for this borrower"
                                    >
                                      Teach
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <span className="text-[11px] text-destructive font-bold flex items-center gap-1">
                                <AlertTriangle size={11} /> No match
                              </span>
                              {agentLoans.length > 0 && (
                                <select
                                  value={row.overrideLoanId ?? ""}
                                  onChange={e => overrideLoan(row.lineNumber, e.target.value)}
                                  className="text-[10px] bg-muted border border-border rounded-sm px-1.5 py-0.5 text-foreground focus:outline-none focus:border-secondary w-full max-w-[180px]"
                                >
                                  <option value="">Pick borrower…</option>
                                  {agentLoans.map(l => (
                                    <option key={l.id} value={l.id}>
                                      {l.borrower?.name ?? "?"} · #{l.route_number ?? "?"}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`text-xs font-bold tabular-nums ${confidenceColor(row.confidenceScore)}`}>
                            {row.confidenceScore.toFixed(0)}%
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-sm ${row.paymentMethod === "GPAY" ? "bg-blue-500/10 text-blue-400" : "bg-emerald-500/10 text-emerald-400"}`}>
                            {row.isPending ? "PENDING" : row.paymentMethod}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {row.isPending ? (
                            <span className="text-[10px] text-muted-foreground italic">—</span>
                          ) : (
                            <div className="relative inline-flex items-center">
                              <span className="absolute left-2 text-[10px] text-muted-foreground">₹</span>
                              <input
                                type="number"
                                value={row.overrideAmount ?? row.parsedAmount}
                                onChange={e => overrideAmount(row.lineNumber, e.target.value)}
                                className="w-24 pl-5 pr-2 py-1 text-right text-xs font-mono font-bold border border-border rounded-sm bg-background focus:outline-none focus:border-secondary"
                              />
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {row.isPending ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-sm">
                              <Clock size={10} /> Pending
                            </span>
                          ) : row.status === "matched" || row.status === "verified" ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-sm">
                              <CheckCircle2 size={10} /> Ready
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-destructive bg-destructive/10 px-2 py-0.5 rounded-sm">
                              <AlertTriangle size={10} /> Review
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            onClick={() => isSkipped ? restoreRow(row.lineNumber) : removeRow(row.lineNumber)}
                            className={`p-1 rounded transition-colors ${isSkipped ? "text-emerald-400 hover:text-emerald-300" : "text-muted-foreground hover:text-destructive"}`}
                            title={isSkipped ? "Restore" : "Skip this row"}
                          >
                            {isSkipped ? <CheckCircle2 size={15} /> : <Trash2 size={15} />}
                          </button>
                        </td>
                      </tr>
                      {showResolver && (
                        <tr className="bg-blue-500/5 border-t border-blue-500/20">
                          <td colSpan={8} className="px-4 py-3">
                            <ResolutionPicker
                              row={row}
                              resolution={resolution}
                              setResolution={(r) => setResolutions(prev => ({ ...prev, [row.lineNumber]: r }))}
                              clearResolution={() => setResolutions(prev => {
                                const next = { ...prev };
                                delete next[row.lineNumber];
                                return next;
                              })}
                              agentLoans={agentLoans}
                            />
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Commit summary banner */}
            {(matchedCount > 0 || resolveCounts.toCreate > 0 || resolveCounts.toMatch > 0) && (
              <div className="p-4 border-t border-border bg-emerald-500/5">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                  <span className="font-bold uppercase tracking-widest text-emerald-300">On commit:</span>
                  {matchedCount > 0 && (
                    <span className="text-emerald-300">
                      ✅ <strong className="font-mono">{matchedCount}</strong> collections will be recorded
                    </span>
                  )}
                  {resolveCounts.toCreate > 0 && (
                    <span className="text-blue-300">
                      ➕ <strong className="font-mono">{resolveCounts.toCreate}</strong> new borrowers will be created
                    </span>
                  )}
                  {resolveCounts.toMatch > 0 && (
                    <span className="text-emerald-300">
                      🔀 <strong className="font-mono">{resolveCounts.toMatch}</strong> matches will be confirmed
                    </span>
                  )}
                  {resolveCounts.toSkip > 0 && (
                    <span className="text-muted-foreground">
                      ⏭️ <strong className="font-mono">{resolveCounts.toSkip}</strong> rows skipped
                    </span>
                  )}
                  {resolveCounts.unresolved > 0 && (
                    <span className="text-amber-400">
                      ⚠️ <strong className="font-mono">{resolveCounts.unresolved}</strong> unresolved (commit will skip these)
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Footer action bar */}
            <div className="p-4 border-t border-border bg-muted/30 flex flex-wrap justify-between items-center gap-4">
              <div className="flex items-center gap-6 text-sm font-mono">
                {(() => {
                  // Reconcile GPay with agent-reported summary (matches commit RPC logic):
                  // If per-line GPay sum is 0 but agent reported a non-zero Gpay,
                  // trust the agent's figure and show cash as (total - reported gpay).
                  const reportedGpay = reports[activeReport]?.totalGpay ?? 0;
                  const useReported = totals.gpayTotal === 0 && reportedGpay > 0 && totals.totalCollected >= reportedGpay;
                  const displayGpay = useReported ? reportedGpay : totals.gpayTotal;
                  const displayCash = useReported ? (totals.totalCollected - reportedGpay) : totals.cashTotal;
                  const fuel = reports[activeReport]?.fuelExpense ?? 0;
                  return (
                    <>
                      <span>Cash: <strong className="text-primary">₹{displayCash.toLocaleString("en-IN")}</strong></span>
                      <span>GPay: <strong className="text-blue-400">₹{displayGpay.toLocaleString("en-IN")}</strong>{useReported && <span className="text-[9px] text-muted-foreground ml-1">(agent)</span>}</span>
                      {fuel > 0 && (
                        <span>Fuel: <strong className="text-amber-400">-₹{fuel.toLocaleString("en-IN")}</strong></span>
                      )}
                      <span>Total: <strong className="text-chart-3 text-base">₹{totals.totalCollected.toLocaleString("en-IN")}</strong></span>
                      {fuel > 0 && (
                        <span>Net Cash: <strong className="text-emerald-400">₹{(displayCash - fuel).toLocaleString("en-IN")}</strong></span>
                      )}
                    </>
                  );
                })()}
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={handleSave}
                  disabled={isSaving || rows.length === 0}
                  className="flex items-center gap-2 px-5 py-2.5 bg-muted hover:bg-muted/60 border border-border text-foreground text-xs font-bold uppercase tracking-widest rounded-sm transition-colors disabled:opacity-50"
                >
                  {isSaving ? "Saving…" : "💾 Save Draft"}
                </button>
                <button
                  onClick={handleCommit}
                  disabled={isCommitting || !importId}
                  className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-muted disabled:text-muted-foreground text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
                >
                  {isCommitting ? "Committing…" : <><Save size={14} /> Commit to Ledger</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════
// ResolutionPicker — inline resolver for an unmatched row.
// Manager picks one of three options:
//   1. Match to existing borrower (loan dropdown)
//   2. Create new borrower (name + phone + route + principal)
//   3. Skip this row
// State lives in the parent (resolutions[lineNumber]); this
// component is purely controlled.
// ════════════════════════════════════════════════════════════
function ResolutionPicker({
  row, resolution, setResolution, clearResolution, agentLoans,
}: {
  row:             VerificationRow;
  resolution:      ResolutionState | undefined;
  setResolution:   (r: ResolutionState) => void;
  clearResolution: () => void;
  agentLoans:      DbLoan[];
}) {
  const { routeNumber: parsedRoute, name: parsedName } = splitRouteName(row.parsedRouteName);
  const type = resolution?.type ?? 'skip';

  return (
    <div className="space-y-3">
      <div className="text-[10px] uppercase tracking-widest font-bold text-blue-300 flex items-center gap-2">
        <UserPlus size={11} /> How should this unmatched row be resolved?
        {resolution && (
          <button
            onClick={clearResolution}
            className="ml-auto text-muted-foreground hover:text-destructive flex items-center gap-1 text-[9px]"
          >
            Reset <X size={10} />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(['match', 'create', 'skip'] as const).map(t => (
          <button
            key={t}
            onClick={() => {
              if (t === 'skip') setResolution({ type: 'skip' });
              else if (t === 'create') {
                setResolution({
                  type:        'create',
                  name:        parsedName,
                  phone:       '',
                  routeNumber: parsedRoute !== null ? String(parsedRoute) : '',
                  principal:   '',
                });
              } else {
                setResolution({ type: 'match', targetLoanId: '' });
              }
            }}
            className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded-sm border transition-colors ${
              type === t
                ? t === 'create' ? 'bg-blue-600 border-blue-500 text-white'
                  : t === 'match' ? 'bg-emerald-600 border-emerald-500 text-white'
                  : 'bg-muted border-border text-foreground'
                : 'bg-card border-border text-muted-foreground hover:border-primary'
            }`}
          >
            {t === 'create' ? 'Create New Borrower' : t === 'match' ? 'Match Existing' : 'Skip Row'}
          </button>
        ))}
      </div>

      {type === 'match' && resolution?.type === 'match' && (
        <div className="bg-card border border-border rounded-sm p-3">
          <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5 block">
            Pick the existing loan this collection belongs to
          </label>
          <select
            value={resolution.targetLoanId}
            onChange={e => setResolution({ type: 'match', targetLoanId: e.target.value })}
            className="w-full bg-muted border border-border text-xs px-2 py-1.5 rounded-sm focus:outline-none focus:border-primary"
          >
            <option value="">— Select borrower / loan —</option>
            {agentLoans.map(l => (
              <option key={l.id} value={l.id}>
                #{l.route_number ?? '?'} · {l.borrower?.name ?? '?'} (Bal ₹{Number(l.current_balance ?? 0).toLocaleString('en-IN')})
              </option>
            ))}
          </select>
        </div>
      )}

      {type === 'create' && resolution?.type === 'create' && (
        <div className="bg-card border border-border rounded-sm p-3 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1 block">Name *</label>
            <input
              value={resolution.name}
              onChange={e => setResolution({ ...resolution, name: e.target.value })}
              className="w-full bg-muted border border-border text-xs px-2 py-1.5 rounded-sm focus:outline-none focus:border-primary"
              placeholder="Borrower name"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1 block">Phone</label>
            <input
              value={resolution.phone}
              onChange={e => setResolution({ ...resolution, phone: e.target.value })}
              className="w-full bg-muted border border-border text-xs px-2 py-1.5 rounded-sm focus:outline-none focus:border-primary"
              placeholder="Optional"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1 block">Route # *</label>
            <input
              type="number"
              value={resolution.routeNumber}
              onChange={e => setResolution({ ...resolution, routeNumber: e.target.value })}
              className="w-full bg-muted border border-border text-xs px-2 py-1.5 rounded-sm focus:outline-none focus:border-primary"
              placeholder="Required"
              min="1"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1 block">Principal (optional, ₹)</label>
            <input
              type="number"
              value={resolution.principal}
              onChange={e => setResolution({ ...resolution, principal: e.target.value })}
              className="w-full bg-muted border border-border text-xs px-2 py-1.5 rounded-sm focus:outline-none focus:border-primary"
              placeholder="0 — set later from the borrower page"
            />
            <p className="text-[10px] text-muted-foreground mt-1">
              Leave blank to start at ₹0 and edit the loan later from the Editable Ledger.
            </p>
          </div>
        </div>
      )}

      {type === 'skip' && (
        <p className="text-[11px] text-muted-foreground italic">
          This row will be saved as <code className="bg-muted px-1 rounded">skipped</code> and ignored on commit.
        </p>
      )}
    </div>
  );
}
