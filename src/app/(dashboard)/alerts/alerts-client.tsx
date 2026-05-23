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


import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertTriangle, CheckCircle2, RotateCcw, Bell, Filter, Plus, X, Loader2,
  Search, Download, Zap,
} from 'lucide-react';
import {
  updateAlertAction, createAlertAction, batchResolveAlertsAction,
  generateAlertsAction,
} from '@/lib/actions';

type Severity = 'low' | 'medium' | 'high' | 'critical';

interface AlertRow {
  id:           string;
  type:         string;
  severity:     Severity;
  message:      string;
  is_resolved:  boolean;
  resolved_at:  string | null;
  created_at:   string;
  loan_id:      string | null;
  borrower_id:  string | null;
  agent_id:     string | null;
  loan:         { id: string; route_number: number | null; current_balance: number | null; status: string } | null;
  borrower:     { id: string; name: string } | null;
  agent:        { id: string; name: string; alias: string | null } | null;
}

interface AgentOption { id: string; name: string; alias: string | null; }

const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];

function severityClasses(s: Severity, resolved: boolean) {
  if (resolved) return 'bg-muted text-muted-foreground border-border';
  switch (s) {
    case 'critical': return 'bg-red-500/10 text-red-400 border-red-500/30';
    case 'high':     return 'bg-orange-500/10 text-orange-400 border-orange-500/30';
    case 'medium':   return 'bg-amber-500/10 text-amber-400 border-amber-500/30';
    case 'low':      return 'bg-blue-500/10 text-blue-400 border-blue-500/30';
  }
}

// Normalize rows coming from Supabase where joins may be `T | T[] | null`.
type RawAlert = Omit<AlertRow, 'loan' | 'borrower' | 'agent'> & {
  loan:     AlertRow['loan']     | AlertRow['loan'][];
  borrower: AlertRow['borrower'] | AlertRow['borrower'][];
  agent:    AlertRow['agent']    | AlertRow['agent'][];
};

function first<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

export default function AlertsClient({
  alerts: rawAlerts,
  agents,
}: {
  alerts: RawAlert[];
  agents: AgentOption[];
}) {
  const router = useRouter();
  const [filterSeverity, setFilterSeverity] = useState<Severity | 'all'>('all');
  const [filterAgent,    setFilterAgent]    = useState<string>('all');
  const [filterType,     setFilterType]     = useState<string>('all');
  const [searchText,     setSearchText]     = useState<string>('');
  const [fromDate,       setFromDate]       = useState<string>('');
  const [toDate,         setToDate]         = useState<string>('');
  const [showResolved,   setShowResolved]   = useState(false);
  const [selected,       setSelected]       = useState<Set<string>>(new Set());
  const [newOpen,        setNewOpen]        = useState(false);
  const [error,          setError]          = useState<string | null>(null);
  const [toast,          setToast]          = useState<{ msg: string; ok: boolean } | null>(null);
  const [isExporting,    setIsExporting]    = useState(false);
  const [, startAction]  = useTransition();

  function flash(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  }

  const alerts: AlertRow[] = useMemo(
    () => rawAlerts.map(a => ({
      ...a,
      loan:     first(a.loan),
      borrower: first(a.borrower),
      agent:    first(a.agent),
    })),
    [rawAlerts],
  );

  // Distinct alert types from data for filter dropdown
  const alertTypes = useMemo(() => {
    const types = new Set<string>();
    for (const a of alerts) types.add(a.type);
    return [...types].sort();
  }, [alerts]);

  const filtered = alerts.filter(a => {
    if (!showResolved && a.is_resolved) return false;
    if (filterSeverity !== 'all' && a.severity !== filterSeverity) return false;
    if (filterAgent    !== 'all' && a.agent_id !== filterAgent)    return false;
    if (filterType     !== 'all' && a.type     !== filterType)     return false;
    if (fromDate && a.created_at < fromDate) return false;
    if (toDate && a.created_at > toDate + 'T23:59:59') return false;
    if (searchText.trim()) {
      const q = searchText.toLowerCase();
      const haystack = `${a.message} ${a.type} ${a.borrower?.name ?? ''} ${a.agent?.name ?? ''} ${a.loan?.route_number ?? ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const counts = useMemo(() => {
    const c: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
    let resolved = 0;
    for (const a of alerts) {
      if (a.is_resolved) { resolved++; continue; }
      c[a.severity]++;
    }
    return { ...c, resolved, open: alerts.length - resolved };
  }, [alerts]);

  function toggleOne(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function toggleAll() {
    if (selected.size === filtered.length) setSelected(new Set());
    else setSelected(new Set(filtered.map(a => a.id)));
  }

  function handleResolve(id: string, resolve: boolean) {
    setError(null);
    startAction(async () => {
      const res = await updateAlertAction({ alertId: id, isResolved: resolve });
      if (!res.success) { setError(res.error ?? 'Failed to update alert.'); return; }
      router.refresh();
    });
  }

  function handleBatchResolve() {
    if (selected.size === 0) return;
    if (!confirm(`Resolve ${selected.size} selected alert(s)?`)) return;
    setError(null);
    startAction(async () => {
      const res = await batchResolveAlertsAction([...selected]);
      if (!res.success) { setError(res.error ?? 'Batch resolve failed.'); return; }
      setSelected(new Set());
      router.refresh();
    });
  }

  function handleGenerateAlerts() {
    if (!confirm('Scan all active loans and create alerts for missed payments + large balances?')) return;
    setError(null);
    startAction(async () => {
      const res = await generateAlertsAction();
      if (!res.success || !res.data) { setError(res.error ?? 'Failed to generate alerts.'); return; }
      const { missedPaymentAlerts, largeBalanceAlerts, totalCreated } = res.data;
      flash(
        totalCreated === 0
          ? 'No new alerts. Everything is healthy.'
          : `Generated ${totalCreated} new alert(s): ${missedPaymentAlerts} missed payment, ${largeBalanceAlerts} large balance.`,
        true,
      );
      router.refresh();
    });
  }

  async function handleExcelExport() {
    if (filtered.length === 0) {
      flash('No alerts to export with current filters.', false);
      return;
    }
    setIsExporting(true);
    try {
      const { downloadGroupedExcel } = await import('@/lib/excel-helpers');
      const { todayStamp } = await import('@/lib/download-helpers');
      const rows = filtered.map(a => ({
        createdAt:    new Date(a.created_at).toLocaleString('en-IN'),
        type:         a.type,
        severity:     a.severity.toUpperCase(),
        message:      a.message,
        agentName:    a.agent?.name ?? 'Unassigned',
        borrowerName: a.borrower?.name ?? '—',
        loanRoute:    a.loan?.route_number ?? '—',
        balance:      Number(a.loan?.current_balance ?? 0),
        status:       a.is_resolved ? 'RESOLVED' : 'OPEN',
        resolvedAt:   a.resolved_at ? new Date(a.resolved_at).toLocaleString('en-IN') : '',
      }));
      await downloadGroupedExcel(
        rows,
        [
          { key: 'createdAt',    label: 'Created At',  width: 20 },
          { key: 'severity',     label: 'Severity',    width: 10 },
          { key: 'type',         label: 'Type',        width: 18 },
          { key: 'message',      label: 'Message',     width: 50 },
          { key: 'borrowerName', label: 'Borrower',    width: 22 },
          { key: 'loanRoute',    label: 'Route#',      width: 9 },
          { key: 'balance',      label: 'Balance',     width: 12, format: 'currency' },
          { key: 'status',       label: 'Status',      width: 10 },
          { key: 'resolvedAt',   label: 'Resolved At', width: 20 },
        ],
        'agentName',
        `ledgerflow-alerts-${todayStamp()}.xlsx`,
        {
          title: 'LedgerFlow — Alerts Report',
          summaryData: [
            ['Total Alerts',     filtered.length],
            ['Open',             filtered.filter(a => !a.is_resolved).length],
            ['Resolved',         filtered.filter(a => a.is_resolved).length],
            ['Critical',         filtered.filter(a => a.severity === 'critical').length],
            ['High',             filtered.filter(a => a.severity === 'high').length],
            ['Medium',           filtered.filter(a => a.severity === 'medium').length],
            ['Low',              filtered.filter(a => a.severity === 'low').length],
          ],
        },
      );
      flash(`Exported ${filtered.length} alerts to Excel.`, true);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Export failed.', false);
    } finally {
      setIsExporting(false);
    }
  }

  const allChecked = filtered.length > 0 && selected.size === filtered.length;

  return (
    <div className="space-y-6">
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2 rounded-sm text-xs font-bold uppercase tracking-widest shadow-lg ${toast.ok ? 'bg-emerald-600 text-white' : 'bg-destructive text-white'}`}>
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary flex items-center gap-3">
            <Bell size={22} /> Alerts
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {counts.open} open · {counts.resolved} resolved · {counts.critical} critical · {counts.high} high
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleGenerateAlerts}
            className="flex items-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
            title="Scan loans and auto-generate missed-payment / large-balance alerts"
          >
            <Zap size={14} /> Generate Alerts
          </button>
          <button
            onClick={handleExcelExport}
            disabled={isExporting || filtered.length === 0}
            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            Excel
          </button>
          <button
            onClick={() => setNewOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-secondary text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
          >
            <Plus size={14} /> New Alert
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive text-sm px-4 py-3 rounded-lg flex items-start gap-3">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-destructive/60 hover:text-destructive">✕</button>
        </div>
      )}

      {/* Severity tiles */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {SEVERITIES.map(s => (
          <button
            key={s}
            onClick={() => setFilterSeverity(filterSeverity === s ? 'all' : s)}
            className={`bg-card border rounded-none p-4 text-left transition-all ${
              filterSeverity === s ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:border-primary/50'
            }`}
          >
            <p className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">{s}</p>
            <p className={`text-2xl font-black tabular-nums ${
              s === 'critical' ? 'text-red-400' :
              s === 'high'     ? 'text-orange-400' :
              s === 'medium'   ? 'text-amber-400' : 'text-blue-400'
            }`}>
              {counts[s]}
            </p>
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="bg-card border border-border rounded-none px-4 py-3 space-y-3">
        {/* Top row: search + filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <Search size={14} className="text-muted-foreground" />
            <input
              type="text"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              placeholder="Search by message, borrower, agent, route..."
              className="flex-1 bg-muted border border-border text-xs px-3 py-1.5 rounded-sm focus:outline-none focus:border-primary"
            />
            {searchText && (
              <button onClick={() => setSearchText('')} className="text-muted-foreground hover:text-foreground">
                <X size={12} />
              </button>
            )}
          </div>
          <select
            value={filterAgent}
            onChange={e => setFilterAgent(e.target.value)}
            className="bg-muted border border-border text-xs px-3 py-1.5 rounded-sm focus:outline-none focus:border-primary"
          >
            <option value="all">All agents</option>
            {agents.map(a => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <select
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
            className="bg-muted border border-border text-xs px-3 py-1.5 rounded-sm focus:outline-none focus:border-primary"
          >
            <option value="all">All types</option>
            {alertTypes.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={e => setShowResolved(e.target.checked)}
              className="rounded border-border"
            />
            Show resolved
          </label>
        </div>

        {/* Bottom row: date range + active-filter chips + bulk actions */}
        <div className="flex flex-wrap items-center gap-3">
          <Filter size={14} className="text-muted-foreground" />
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">From:</span>
            <input
              type="date"
              value={fromDate}
              onChange={e => setFromDate(e.target.value)}
              className="bg-muted border border-border text-xs px-2 py-1 rounded-sm focus:outline-none focus:border-primary"
            />
            <span className="text-muted-foreground">To:</span>
            <input
              type="date"
              value={toDate}
              onChange={e => setToDate(e.target.value)}
              className="bg-muted border border-border text-xs px-2 py-1 rounded-sm focus:outline-none focus:border-primary"
            />
            {(fromDate || toDate) && (
              <button
                onClick={() => { setFromDate(''); setToDate(''); }}
                className="text-muted-foreground hover:text-primary flex items-center gap-1"
              >
                Clear dates <X size={10} />
              </button>
            )}
          </div>
          {filterSeverity !== 'all' && (
            <button
              onClick={() => setFilterSeverity('all')}
              className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1"
            >
              Clear severity: {filterSeverity} <X size={11} />
            </button>
          )}
          <span className="text-[10px] text-muted-foreground ml-auto">
            Showing {filtered.length} of {alerts.length}
          </span>
          {selected.size > 0 && (
            <>
              <span className="text-xs text-muted-foreground">{selected.size} selected</span>
              <button
                onClick={handleBatchResolve}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase tracking-widest rounded-sm transition-colors"
              >
                <CheckCircle2 size={12} /> Resolve Selected
              </button>
            </>
          )}
        </div>
      </div>

      {/* Alerts table */}
      <div className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-4 py-3 border-b border-border w-8">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={toggleAll}
                    aria-label="Select all"
                  />
                </th>
                <th className="px-4 py-3 border-b border-border">Severity</th>
                <th className="px-4 py-3 border-b border-border">Type</th>
                <th className="px-4 py-3 border-b border-border">Message</th>
                <th className="px-4 py-3 border-b border-border">Agent</th>
                <th className="px-4 py-3 border-b border-border">Borrower / Loan</th>
                <th className="px-4 py-3 border-b border-border">Created</th>
                <th className="px-4 py-3 border-b border-border text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-16 text-center text-muted-foreground">
                    <CheckCircle2 size={32} className="mx-auto mb-2 text-emerald-500/50 stroke-1" />
                    <p className="text-sm">All clear — no alerts match these filters.</p>
                  </td>
                </tr>
              ) : filtered.map(a => (
                <tr key={a.id} className={a.is_resolved ? 'opacity-50' : 'hover:bg-muted/20 transition-colors'}>
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selected.has(a.id)}
                      onChange={() => toggleOne(a.id)}
                      disabled={a.is_resolved}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-sm border ${severityClasses(a.severity, a.is_resolved)}`}>
                      {a.severity}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-muted-foreground">{a.type}</td>
                  <td className="px-4 py-3 text-sm">{a.message}</td>
                  <td className="px-4 py-3 text-xs">{a.agent?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-xs">
                    {a.borrower ? (
                      <Link href={`/borrowers/${a.borrower.id}`} className="text-primary hover:underline font-semibold">
                        {a.borrower.name}
                      </Link>
                    ) : '—'}
                    {a.loan && (
                      <>
                        {' · '}
                        <Link href={`/loans/${a.loan.id}`} className="text-muted-foreground hover:text-primary font-mono">
                          #{a.loan.route_number ?? '?'}
                        </Link>
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[10px] text-muted-foreground font-mono">
                    {new Date(a.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {a.is_resolved ? (
                      <button
                        onClick={() => handleResolve(a.id, false)}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-muted-foreground hover:text-primary uppercase tracking-widest"
                        title="Reopen alert"
                      >
                        <RotateCcw size={11} /> Reopen
                      </button>
                    ) : (
                      <button
                        onClick={() => handleResolve(a.id, true)}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-500 hover:text-emerald-400 uppercase tracking-widest"
                        title="Mark resolved"
                      >
                        <CheckCircle2 size={11} /> Resolve
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {newOpen && <NewAlertModal agents={agents} onClose={() => setNewOpen(false)} />}
    </div>
  );
}

// ── New Alert modal ───────────────────────────────────────────────
function NewAlertModal({
  agents,
  onClose,
}: {
  agents: AgentOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [error, setError]  = useState<string | null>(null);

  const [type, setType]         = useState('MANUAL');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [message, setMessage]   = useState('');
  const [agentId, setAgentId]   = useState('');

  function handleSubmit() {
    if (!message.trim()) { setError('Message is required.'); return; }
    setError(null);
    start(async () => {
      const res = await createAlertAction({
        type:     type.trim() || 'MANUAL',
        severity,
        message:  message.trim(),
        agentId:  agentId || null,
      });
      if (!res.success) { setError(res.error ?? 'Failed to create alert.'); return; }
      onClose();
      router.refresh();
    });
  }

  const inputCls = 'w-full bg-background border border-border text-foreground text-sm px-3 py-2 rounded-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary';
  const labelCls = 'block text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md z-10">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h3 className="font-bold text-base">New Alert</h3>
          <button onClick={onClose} className="p-1.5 hover:bg-muted rounded text-muted-foreground">
            <X size={16} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          {error && (
            <div className="bg-destructive/10 border border-destructive/20 text-destructive text-xs px-3 py-2.5 rounded-sm">
              {error}
            </div>
          )}
          <div>
            <label className={labelCls}>Type</label>
            <input
              className={inputCls}
              value={type}
              onChange={e => setType(e.target.value)}
              placeholder="e.g. MISSED_PAYMENT, LARGE_BALANCE, MANUAL"
            />
          </div>
          <div>
            <label className={labelCls}>Severity</label>
            <select className={inputCls} value={severity} onChange={e => setSeverity(e.target.value as Severity)}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Message *</label>
            <textarea
              className={inputCls + ' resize-none'}
              rows={3}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Describe the alert…"
              autoFocus
            />
          </div>
          <div>
            <label className={labelCls}>Related Agent (optional)</label>
            <select className={inputCls} value={agentId} onChange={e => setAgentId(e.target.value)}>
              <option value="">—</option>
              {agents.map(a => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="px-5 py-4 border-t border-border flex gap-3 justify-end">
          <button onClick={onClose} className="px-4 py-2 border border-border text-muted-foreground hover:text-foreground text-xs font-bold uppercase rounded-sm">
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={isPending}
            className="flex items-center gap-2 px-5 py-2 bg-primary hover:bg-primary/90 disabled:opacity-60 text-white text-xs font-bold uppercase tracking-widest rounded-sm"
          >
            {isPending ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
            {isPending ? 'Creating…' : 'Create Alert'}
          </button>
        </div>
      </div>
    </div>
  );
}
