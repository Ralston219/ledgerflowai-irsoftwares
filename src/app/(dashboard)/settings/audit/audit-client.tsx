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


import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, FileSearch, Filter, ChevronDown, ChevronRight, X, Download, Copy,
} from 'lucide-react';
import type { AuditLogRow } from '@/lib/settings-actions';

interface InitialData {
  rows:    AuditLogRow[];
  actions: string[];
  users:   Array<{ id: string; name: string }>;
}

interface Props {
  initial: InitialData;
  filter:  { action: string; user: string; table: string; from: string; to: string };
  error?:  string;
}

// Map common actions to styling accents so the log skims well
function actionAccent(action: string): string {
  if (/MERGE/i.test(action))        return 'bg-blue-500/10 text-blue-400 border-blue-500/30';
  if (/COMMIT/i.test(action))       return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
  if (/CLOSE/i.test(action))        return 'bg-muted text-muted-foreground border-border';
  if (/LEARN|ALIAS/i.test(action))  return 'bg-purple-500/10 text-purple-400 border-purple-500/30';
  if (/DELETE|DISCARD/i.test(action)) return 'bg-destructive/10 text-destructive border-destructive/30';
  return 'bg-primary/10 text-primary border-primary/30';
}

function shortId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id;
}

export default function AuditClient({ initial, filter, error }: Props) {
  const router = useRouter();
  const [localFilter, setLocalFilter] = useState(filter);
  const [expanded, setExpanded]       = useState<Set<string>>(new Set());

  // Distinct tables derived from current rows (not the whole DB — keeps the UI lightweight)
  const tableOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of initial.rows) set.add(r.tableName);
    return [...set].sort();
  }, [initial.rows]);

  function applyFilters() {
    const params = new URLSearchParams();
    if (localFilter.action) params.set('action', localFilter.action);
    if (localFilter.user)   params.set('user',   localFilter.user);
    if (localFilter.table)  params.set('table',  localFilter.table);
    if (localFilter.from)   params.set('from',   localFilter.from);
    if (localFilter.to)     params.set('to',     localFilter.to);
    const qs = params.toString();
    router.push(qs ? `/settings/audit?${qs}` : '/settings/audit');
  }

  function clearFilters() {
    setLocalFilter({ action: '', user: '', table: '', from: '', to: '' });
    router.push('/settings/audit');
  }

  function toggleExpand(id: string) {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function downloadCSV() {
    const rows = initial.rows;
    if (rows.length === 0) return;
    const header = 'Timestamp,User,Action,Table,Record ID,Old Data,New Data';
    const esc = (v: unknown) => {
      if (v == null) return '';
      const s = typeof v === 'string' ? v : JSON.stringify(v);
      return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [header, ...rows.map(r => [
      r.createdAt,
      r.userName ?? r.userId ?? '',
      r.action,
      r.tableName,
      r.recordId,
      esc(r.oldData),
      esc(r.newData),
    ].map(esc).join(','))];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ledgerflow-audit-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Back */}
      <Link
        href="/settings"
        className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-primary uppercase tracking-widest font-bold transition-colors"
      >
        <ArrowLeft size={14} /> Back to Settings
      </Link>

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary flex items-center gap-3">
            <FileSearch size={22} /> Audit Log
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Showing {initial.rows.length} of last 500 events. Chronological, newest first.
          </p>
        </div>
        <button
          onClick={downloadCSV}
          disabled={initial.rows.length === 0}
          className="flex items-center gap-2 px-4 py-2.5 border border-border text-muted-foreground hover:text-primary hover:border-primary disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold uppercase tracking-widest rounded-sm transition-colors"
        >
          <Download size={14} /> Export CSV
        </button>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Filter bar */}
      <div className="bg-card border border-border rounded-none p-4">
        <div className="flex items-center gap-2 mb-3">
          <Filter size={14} className="text-muted-foreground" />
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Filters</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <select
            value={localFilter.action}
            onChange={e => setLocalFilter(f => ({ ...f, action: e.target.value }))}
            className="bg-muted border border-border text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-primary"
          >
            <option value="">All actions</option>
            {initial.actions.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <select
            value={localFilter.user}
            onChange={e => setLocalFilter(f => ({ ...f, user: e.target.value }))}
            className="bg-muted border border-border text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-primary"
          >
            <option value="">All users</option>
            {initial.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select
            value={localFilter.table}
            onChange={e => setLocalFilter(f => ({ ...f, table: e.target.value }))}
            className="bg-muted border border-border text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-primary"
          >
            <option value="">All tables</option>
            {tableOptions.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <input
            type="date"
            value={localFilter.from}
            onChange={e => setLocalFilter(f => ({ ...f, from: e.target.value }))}
            className="bg-muted border border-border text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-primary"
          />
          <input
            type="date"
            value={localFilter.to}
            onChange={e => setLocalFilter(f => ({ ...f, to: e.target.value }))}
            className="bg-muted border border-border text-xs px-3 py-2 rounded-sm focus:outline-none focus:border-primary"
          />
          <div className="flex gap-2">
            <button
              onClick={applyFilters}
              className="flex-1 px-3 py-2 bg-primary hover:bg-secondary text-white text-[10px] font-bold uppercase tracking-widest rounded-sm transition-colors"
            >
              Apply
            </button>
            {(filter.action || filter.user || filter.table || filter.from || filter.to) && (
              <button
                onClick={clearFilters}
                className="px-2 py-2 border border-border text-muted-foreground hover:text-destructive rounded-sm"
                title="Clear filters"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Log rows */}
      <div className="bg-card border border-border rounded-none shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-4 py-3 border-b border-border w-8"></th>
                <th className="px-4 py-3 border-b border-border">Timestamp</th>
                <th className="px-4 py-3 border-b border-border">User</th>
                <th className="px-4 py-3 border-b border-border">Action</th>
                <th className="px-4 py-3 border-b border-border">Table</th>
                <th className="px-4 py-3 border-b border-border">Record</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {initial.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-16 text-center text-muted-foreground">
                    <FileSearch size={28} className="mx-auto mb-2 opacity-30 stroke-1" />
                    <p className="text-sm">No audit entries match these filters.</p>
                  </td>
                </tr>
              ) : initial.rows.map(row => {
                const isOpen = expanded.has(row.id);
                const hasPayload = !!row.oldData || !!row.newData;
                return (
                  <RowGroup
                    key={row.id}
                    row={row}
                    isOpen={isOpen}
                    hasPayload={hasPayload}
                    onToggle={() => toggleExpand(row.id)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function RowGroup({
  row, isOpen, hasPayload, onToggle,
}: {
  row:        AuditLogRow;
  isOpen:     boolean;
  hasPayload: boolean;
  onToggle:   () => void;
}) {
  return (
    <>
      <tr className="hover:bg-muted/20 transition-colors">
        <td className="px-4 py-3">
          {hasPayload && (
            <button
              onClick={onToggle}
              className="p-1 text-muted-foreground hover:text-primary"
              aria-label={isOpen ? 'Collapse' : 'Expand'}
            >
              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          )}
        </td>
        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
          {new Date(row.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'medium' })}
        </td>
        <td className="px-4 py-3 text-xs">
          {row.userName ?? (row.userId
            ? <span className="font-mono text-muted-foreground">{shortId(row.userId)}</span>
            : <span className="text-muted-foreground italic">system</span>)}
        </td>
        <td className="px-4 py-3">
          <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-sm border ${actionAccent(row.action)}`}>
            {row.action}
          </span>
        </td>
        <td className="px-4 py-3 text-xs font-mono text-muted-foreground">{row.tableName}</td>
        <td className="px-4 py-3 text-xs font-mono text-muted-foreground">{shortId(row.recordId)}</td>
      </tr>
      {isOpen && hasPayload && (
        <tr className="bg-muted/20">
          <td></td>
          <td colSpan={5} className="px-4 py-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <PayloadBox title="Before" data={row.oldData} />
              <PayloadBox title="After"  data={row.newData} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function PayloadBox({ title, data }: { title: string; data: Record<string, unknown> | null }) {
  const [copied, setCopied] = useState(false);
  if (!data) {
    return (
      <div className="border border-border rounded-sm p-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1">{title}</p>
        <p className="text-xs italic text-muted-foreground/60">—</p>
      </div>
    );
  }
  const pretty = JSON.stringify(data, null, 2);

  function copy() {
    navigator.clipboard.writeText(pretty).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => { /* clipboard may be unavailable */ });
  }

  return (
    <div className="border border-border rounded-sm p-3 relative">
      <div className="flex items-center justify-between mb-1">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{title}</p>
        <button
          onClick={copy}
          className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1"
          title="Copy JSON"
        >
          <Copy size={10} /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="text-[11px] font-mono text-foreground bg-background border border-border/60 rounded-sm p-2 overflow-x-auto max-h-48 whitespace-pre-wrap break-words">
        {pretty}
      </pre>
    </div>
  );
}
