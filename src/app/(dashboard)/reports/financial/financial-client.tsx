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


import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Download, Filter, Edit2, Save, X, ChevronDown,
  FileSpreadsheet, Users, Banknote, Wallet, Activity,
} from 'lucide-react';
import type {
  FinancialReportRow,
  FinancialReportKPI,
} from '@/lib/financial-report-actions';
import {
  exportDailyReportAction,
  exportAgentwiseDailyAction,
  exportMonthlyReportAction,
  exportOverallReportAction,
  exportWeeklyReportAction,
  exportPendingBorrowersAction,
  updateBorrowerInlineAction,
  reassignBorrowerAgentAction,
  updateLoanRouteAction,
} from '@/lib/financial-report-actions';
import { rowsToCsv, rowsToCsvByGroup, downloadBlob, todayStamp } from '@/lib/download-helpers';
import { downloadGroupedExcel, downloadStyledExcel } from '@/lib/excel-helpers';
import { downloadStyledPdf } from '@/lib/pdf-helpers';

interface Props {
  initialRows: FinancialReportRow[];
  initialKpi: FinancialReportKPI | null;
  agents: { id: string; name: string; alias: string | null }[];
  filter: { agent: string; status: string; closed: string; from: string; to: string };
  error?: string;
}

type EditState = {
  loanId: string;
  borrowerId: string;
  name: string;
  phone: string;
  address: string;
  routeNumber: string;
  agentId: string;
} | null;

function inr(n: number) {
  return `₹${n.toLocaleString('en-IN')}`;
}

export default function FinancialClient({ initialRows, initialKpi, agents, filter, error }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [editRow, setEditRow] = useState<EditState>(null);

  // Export modals
  const [exportModal, setExportModal] = useState<'daily' | 'agentwise' | 'weekly' | 'monthly' | null>(null);
  const [exportDate, setExportDate] = useState(todayStamp());
  const [exportMonth, setExportMonth] = useState(todayStamp().slice(0, 7));
  const [exportWeekStart, setExportWeekStart] = useState(() => {
    // Default to Monday of current week
    const d = new Date();
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    return d.toISOString().split('T')[0];
  });

  // Filter state
  const [fAgent, setFAgent] = useState(filter.agent);
  const [fStatus, setFStatus] = useState(filter.status);
  const [fClosed, setFClosed] = useState(filter.closed === '1');
  const [fFrom, setFFrom] = useState(filter.from);
  const [fTo, setFTo] = useState(filter.to);

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  }

  function applyFilter() {
    const params = new URLSearchParams();
    if (fAgent) params.set('agent', fAgent);
    if (fStatus) params.set('status', fStatus);
    if (fClosed) params.set('closed', '1');
    if (fFrom) params.set('from', fFrom);
    if (fTo) params.set('to', fTo);
    router.push(`/reports/financial?${params.toString()}`);
  }

  function startEdit(row: FinancialReportRow) {
    setEditRow({
      loanId: row.loanId,
      borrowerId: row.borrowerId,
      name: row.borrowerName,
      phone: row.phone ?? '',
      address: row.address ?? '',
      routeNumber: row.routeNumber?.toString() ?? '',
      agentId: row.agentId,
    });
  }

  function saveEdit() {
    if (!editRow) return;
    startTransition(async () => {
      const orig = initialRows.find(r => r.loanId === editRow.loanId);
      if (!orig) return;

      // Update borrower fields if changed
      if (editRow.name !== orig.borrowerName || editRow.phone !== (orig.phone ?? '') || editRow.address !== (orig.address ?? '')) {
        const res = await updateBorrowerInlineAction({
          borrowerId: editRow.borrowerId,
          name: editRow.name,
          phone: editRow.phone || null,
          address: editRow.address || null,
        });
        if (!res.success) { showToast(res.error ?? 'Update failed', false); return; }
      }

      // Reassign agent if changed
      if (editRow.agentId !== orig.agentId) {
        const res = await reassignBorrowerAgentAction({ borrowerId: editRow.borrowerId, newAgentId: editRow.agentId });
        if (!res.success) { showToast(res.error ?? 'Reassign failed', false); return; }
      }

      // Update route if changed
      const newRoute = editRow.routeNumber ? parseInt(editRow.routeNumber, 10) : null;
      if (newRoute !== orig.routeNumber) {
        const res = await updateLoanRouteAction({ loanId: editRow.loanId, routeNumber: newRoute });
        if (!res.success) { showToast(res.error ?? 'Route update failed', false); return; }
      }

      showToast('Updated successfully', true);
      setEditRow(null);
      router.refresh();
    });
  }

  // ── Format selection (Excel default, PDF on demand) ──
  const [exportFormat, setExportFormat] = useState<'excel' | 'pdf'>('excel');

  // --- Export handlers ---
  function handleDailyExport() {
    startTransition(async () => {
      const res = await exportDailyReportAction({ date: exportDate });
      if (!res.success || !res.data) { showToast(res.error ?? 'Export failed', false); return; }

      const summary = res.data.summary;

      if (exportFormat === 'pdf') {
        const summaryStrip = `Total: Rs.${summary.totalCollected.toLocaleString('en-IN')} | Cash: Rs.${summary.cashTotal.toLocaleString('en-IN')} | GPay: Rs.${summary.gpayTotal.toLocaleString('en-IN')} | Fuel: Rs.${summary.fuelExpense.toLocaleString('en-IN')} | Net: Rs.${summary.netCash.toLocaleString('en-IN')}`;
        await downloadStyledPdf({
          filename: `daily-report-${exportDate}.pdf`,
          title:    `LedgerFlow — Daily Report (${exportDate})`,
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')}`,
          summaryStrip,
          orientation: 'landscape',
          columns: [
            { key: 'agentRef',       label: 'Route#',       align: 'center' },
            { key: 'borrowerName',   label: 'Borrower' },
            { key: 'phone',          label: 'Phone' },
            { key: 'loanStatus',     label: 'Status', align: 'center' },
            { key: 'currentBalance', label: 'Balance',  format: 'currency' },
            { key: 'amount',         label: 'Collected', format: 'currency' },
            { key: 'method',         label: 'Method',    align: 'center' },
            { key: 'notes',          label: 'Notes' },
          ],
          rows: res.data.rows,
          group: {
            groupKey: 'agentName',
            groupLabel: 'Agent',
            subtotalKeys: ['amount', 'currentBalance'],
          },
        });
      } else {
        await downloadGroupedExcel(
          res.data.rows,
          [
            { key: 'agentRef',       label: 'Route#',       width: 8, format: 'number' },
            { key: 'borrowerName',   label: 'Borrower',     width: 22 },
            { key: 'phone',          label: 'Phone',        width: 14 },
            { key: 'agentAlias',     label: 'Alias',        width: 12 },
            { key: 'loanStatus',     label: 'Status',       width: 10 },
            { key: 'principal',      label: 'Principal',    width: 12, format: 'currency' },
            { key: 'totalPayable',   label: 'Total Payable', width: 13, format: 'currency' },
            { key: 'currentBalance', label: 'Balance',      width: 12, format: 'currency' },
            { key: 'amount',         label: 'Collected',    width: 10, format: 'currency' },
            { key: 'method',         label: 'Method',       width: 8 },
            { key: 'isPending',      label: 'Pending',      width: 8 },
            { key: 'mergedIntoRef',  label: 'Merged Into',  width: 11 },
            { key: 'mergedSources',  label: 'Merged Sources', width: 14 },
            { key: 'notes',          label: 'Notes',        width: 30 },
          ],
          'agentName',
          `daily-report-${exportDate}.xlsx`,
          {
            title: `LedgerFlow — Daily Report (${exportDate})`,
            subtotalKeys: ['amount', 'currentBalance'],
            summaryData: [
              ['Date', exportDate],
              ['Total Collected', summary.totalCollected],
              ['Cash', summary.cashTotal],
              ['GPay', summary.gpayTotal],
              ['Fuel', summary.fuelExpense],
              ['Net Cash', summary.netCash],
            ],
          },
        );
      }
      setExportModal(null);
      showToast(`Daily ${exportFormat === 'pdf' ? 'PDF' : 'Excel'} downloaded`, true);
    });
  }

  function handleAgentwiseExport() {
    startTransition(async () => {
      const res = await exportAgentwiseDailyAction({ date: exportDate });
      if (!res.success || !res.data) { showToast(res.error ?? 'Export failed', false); return; }

      if (exportFormat === 'pdf') {
        const totalCash = res.data.sections.reduce((s, sec) => s + sec.subtotal.cash, 0);
        const totalGpay = res.data.sections.reduce((s, sec) => s + sec.subtotal.gpay, 0);
        const total     = res.data.sections.reduce((s, sec) => s + sec.subtotal.total, 0);
        // Flatten with agentName so the grouping helper can re-bucket.
        const flat = res.data.sections.flatMap(s =>
          s.rows.map(r => ({ ...r, agentName: s.agentName })),
        );
        await downloadStyledPdf({
          filename: `agentwise-daily-${exportDate}.pdf`,
          title:    `LedgerFlow — Agent-wise Daily Report (${exportDate})`,
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')}`,
          summaryStrip: `Agents: ${res.data.sections.length} | Total: Rs.${total.toLocaleString('en-IN')} | Cash: Rs.${totalCash.toLocaleString('en-IN')} | GPay: Rs.${totalGpay.toLocaleString('en-IN')}`,
          orientation: 'landscape',
          columns: [
            { key: 'agentRef',       label: 'Route#',       align: 'center' },
            { key: 'borrowerName',   label: 'Borrower' },
            { key: 'phone',          label: 'Phone' },
            { key: 'loanStatus',     label: 'Status', align: 'center' },
            { key: 'currentBalance', label: 'Balance',  format: 'currency' },
            { key: 'amount',         label: 'Amount',   format: 'currency' },
            { key: 'method',         label: 'Method',  align: 'center' },
            { key: 'isPending',      label: 'Pending', align: 'center' },
          ],
          rows: flat,
          group: {
            groupKey: 'agentName',
            groupLabel: 'Agent',
            subtotalKeys: ['amount', 'currentBalance'],
          },
        });
      } else {
        await downloadStyledExcel({
          filename: `agentwise-daily-${exportDate}.xlsx`,
          title: `LedgerFlow — Agent-wise Daily Report (${exportDate})`,
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')}`,
          summaryData: [
            ['Date', exportDate],
            ['Agents', res.data.sections.length],
            ['Total Collections', res.data.sections.reduce((s, sec) => s + sec.subtotal.total, 0)],
            ['Total Cash', res.data.sections.reduce((s, sec) => s + sec.subtotal.cash, 0)],
            ['Total GPay', res.data.sections.reduce((s, sec) => s + sec.subtotal.gpay, 0)],
          ],
          sheets: res.data.sections.map(section => ({
            name: `${section.agentName}`.slice(0, 31),
            columns: [
              { key: 'agentRef' as const,       label: 'Route#',      width: 8, format: 'number' as const },
              { key: 'borrowerName' as const,   label: 'Borrower',    width: 22 },
              { key: 'phone' as const,          label: 'Phone',       width: 14 },
              { key: 'loanStatus' as const,     label: 'Status',      width: 10 },
              { key: 'currentBalance' as const, label: 'Balance',     width: 12, format: 'currency' as const },
              { key: 'amount' as const,         label: 'Amount',      width: 10, format: 'currency' as const },
              { key: 'method' as const,         label: 'Method',      width: 8 },
              { key: 'isPending' as const,      label: 'Pending',     width: 8 },
              { key: 'mergedIntoRef' as const,  label: 'Merged Into', width: 11 },
              { key: 'mergedSources' as const,  label: 'Merged Sources', width: 14 },
            ],
            rows: section.rows,
          })),
        });
      }
      setExportModal(null);
      showToast(`Agent-wise ${exportFormat === 'pdf' ? 'PDF' : 'Excel'} downloaded`, true);
    });
  }

  function handleMonthlyExport() {
    startTransition(async () => {
      const res = await exportMonthlyReportAction({ month: exportMonth });
      if (!res.success || !res.data) { showToast(res.error ?? 'Export failed', false); return; }

      if (exportFormat === 'pdf') {
        const totalCollected = res.data.reduce((s, r) => s + r.totalCollected, 0);
        await downloadStyledPdf({
          filename: `monthly-report-${exportMonth}.pdf`,
          title:    `LedgerFlow — Monthly Report (${exportMonth})`,
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')}`,
          summaryStrip: `Borrowers: ${res.data.length} | Total Collected: Rs.${totalCollected.toLocaleString('en-IN')}`,
          orientation: 'landscape',
          columns: [
            { key: 'agentRef',       label: 'Route#',       align: 'center' },
            { key: 'borrowerName',   label: 'Borrower' },
            { key: 'loanStatus',     label: 'Status',       align: 'center' },
            { key: 'principal',      label: 'Principal',    format: 'currency' },
            { key: 'daysCollected',  label: 'Days',         format: 'number', align: 'center' },
            { key: 'daysPending',    label: 'Pending',      format: 'number', align: 'center' },
            { key: 'totalCollected', label: 'Collected',    format: 'currency' },
            { key: 'cashTotal',      label: 'Cash',         format: 'currency' },
            { key: 'gpayTotal',      label: 'GPay',         format: 'currency' },
            { key: 'closingBalance', label: 'Closing Bal',  format: 'currency' },
          ],
          rows: res.data,
          group: {
            groupKey: 'agentName',
            groupLabel: 'Agent',
            subtotalKeys: ['totalCollected', 'cashTotal', 'gpayTotal', 'daysCollected', 'daysPending'],
          },
        });
      } else {
        await downloadGroupedExcel(
          res.data,
          [
            { key: 'agentRef',       label: 'Route#',         width: 8, format: 'number' },
            { key: 'borrowerName',   label: 'Borrower',       width: 22 },
            { key: 'phone',          label: 'Phone',          width: 14 },
            { key: 'agentAlias',     label: 'Alias',          width: 12 },
            { key: 'loanStatus',     label: 'Status',         width: 10 },
            { key: 'principal',      label: 'Principal',      width: 12, format: 'currency' },
            { key: 'totalPayable',   label: 'Total Payable',  width: 13, format: 'currency' },
            { key: 'daysCollected',  label: 'Days Collected', width: 14, format: 'number' },
            { key: 'daysPending',    label: 'Days Pending',   width: 12, format: 'number' },
            { key: 'totalCollected', label: 'Total Collected', width: 14, format: 'currency' },
            { key: 'cashTotal',      label: 'Cash',           width: 10, format: 'currency' },
            { key: 'gpayTotal',      label: 'GPay',           width: 10, format: 'currency' },
            { key: 'openingBalance', label: 'Opening Bal',    width: 12, format: 'currency' },
            { key: 'closingBalance', label: 'Closing Bal',    width: 12, format: 'currency' },
            { key: 'mergedIntoRef',  label: 'Merged Into',    width: 11 },
            { key: 'mergedSources',  label: 'Merged Sources', width: 14 },
          ],
          'agentName',
          `monthly-report-${exportMonth}.xlsx`,
          {
            title: `LedgerFlow — Monthly Report (${exportMonth})`,
            subtotalKeys: ['totalCollected', 'cashTotal', 'gpayTotal', 'daysCollected', 'daysPending'],
            summaryData: [
              ['Month', exportMonth],
              ['Total Borrowers', res.data.length],
              ['Total Collected', res.data.reduce((s, r) => s + r.totalCollected, 0)],
            ],
          },
        );
      }
      setExportModal(null);
      showToast(`Monthly ${exportFormat === 'pdf' ? 'PDF' : 'Excel'} downloaded`, true);
    });
  }

  function handleWeeklyExport() {
    startTransition(async () => {
      const res = await exportWeeklyReportAction({ weekStart: exportWeekStart });
      if (!res.success || !res.data) { showToast(res.error ?? 'Export failed', false); return; }

      const { rows, summary } = res.data;

      if (exportFormat === 'pdf') {
        await downloadStyledPdf({
          filename: `weekly-report-${summary.weekStart}-to-${summary.weekEnd}.pdf`,
          title:    `LedgerFlow — Weekly Report (${summary.weekStart} to ${summary.weekEnd})`,
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')}`,
          summaryStrip: `Agents: ${summary.totalAgents} | Borrowers: ${summary.totalBorrowers} | Total: Rs.${summary.totalCollected.toLocaleString('en-IN')} | Cash: Rs.${summary.cashTotal.toLocaleString('en-IN')} | GPay: Rs.${summary.gpayTotal.toLocaleString('en-IN')}`,
          orientation: 'landscape',
          columns: [
            { key: 'agentRef',       label: 'Route#',       align: 'center' },
            { key: 'borrowerName',   label: 'Borrower' },
            { key: 'phone',          label: 'Phone' },
            { key: 'loanStatus',     label: 'Status',       align: 'center' },
            { key: 'daysCollected',  label: 'Days',         format: 'number', align: 'center' },
            { key: 'totalCollected', label: 'Collected',    format: 'currency' },
            { key: 'cashTotal',      label: 'Cash',         format: 'currency' },
            { key: 'gpayTotal',      label: 'GPay',         format: 'currency' },
            { key: 'currentBalance', label: 'Balance',      format: 'currency' },
          ],
          rows,
          group: {
            groupKey: 'agentName',
            groupLabel: 'Agent',
            subtotalKeys: ['totalCollected', 'cashTotal', 'gpayTotal', 'daysCollected', 'daysPending'],
          },
        });
      } else {
        await downloadGroupedExcel(
          rows,
          [
            { key: 'agentRef',       label: 'Route#',         width: 8, format: 'number' },
            { key: 'borrowerName',   label: 'Borrower',       width: 22 },
            { key: 'phone',          label: 'Phone',          width: 14 },
            { key: 'agentAlias',     label: 'Alias',          width: 12 },
            { key: 'loanStatus',     label: 'Status',         width: 10 },
            { key: 'principal',      label: 'Principal',      width: 12, format: 'currency' },
            { key: 'totalPayable',   label: 'Total Payable',  width: 13, format: 'currency' },
            { key: 'currentBalance', label: 'Current Bal',    width: 12, format: 'currency' },
            { key: 'daysCollected',  label: 'Days Collected', width: 14, format: 'number' },
            { key: 'daysPending',    label: 'Days Pending',   width: 12, format: 'number' },
            { key: 'totalCollected', label: 'Total Collected', width: 14, format: 'currency' },
            { key: 'cashTotal',      label: 'Cash',           width: 10, format: 'currency' },
            { key: 'gpayTotal',      label: 'GPay',           width: 10, format: 'currency' },
            { key: 'openingBalance', label: 'Opening Bal',    width: 12, format: 'currency' },
            { key: 'closingBalance', label: 'Closing Bal',    width: 12, format: 'currency' },
            { key: 'mergedIntoRef',  label: 'Merged Into',    width: 11 },
            { key: 'mergedSources',  label: 'Merged Sources', width: 14 },
          ],
          'agentName',
          `weekly-report-${summary.weekStart}-to-${summary.weekEnd}.xlsx`,
          {
            title: `LedgerFlow — Weekly Report (${summary.weekStart} to ${summary.weekEnd})`,
            subtotalKeys: ['totalCollected', 'cashTotal', 'gpayTotal', 'daysCollected', 'daysPending'],
            summaryData: [
              ['Week', `${summary.weekStart} to ${summary.weekEnd}`],
              ['Total Agents', summary.totalAgents],
              ['Total Borrowers', summary.totalBorrowers],
              ['Total Collected', summary.totalCollected],
              ['Cash', summary.cashTotal],
              ['GPay', summary.gpayTotal],
            ],
          },
        );
      }
      setExportModal(null);
      showToast(`Weekly ${exportFormat === 'pdf' ? 'PDF' : 'Excel'} downloaded`, true);
    });
  }

  function handleOverallExport() {
    startTransition(async () => {
      const res = await exportOverallReportAction();
      if (!res.success || !res.data) { showToast(res.error ?? 'Export failed', false); return; }

      const totalOutstanding = res.data.agents.reduce((s, a) => s + a.rows.reduce((ss, r) => ss + r.currentBalance, 0), 0);
      const totalCollected   = res.data.agents.reduce((s, a) => s + a.rows.reduce((ss, r) => ss + r.totalCollected, 0), 0);

      if (exportFormat === 'pdf') {
        const flat = res.data.agents.flatMap(a =>
          a.rows.map(r => ({ ...r, agentName: a.agentName })),
        );
        await downloadStyledPdf({
          filename: `overall-report-${todayStamp()}.pdf`,
          title:    'LedgerFlow — Overall Report (All Agents)',
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')} | Total Loans: ${res.data.totalLoans}`,
          summaryStrip: `Outstanding: Rs.${totalOutstanding.toLocaleString('en-IN')} | Collected (lifetime): Rs.${totalCollected.toLocaleString('en-IN')}`,
          orientation: 'landscape',
          columns: [
            { key: 'agentRef',       label: 'Route#',       align: 'center' },
            { key: 'borrowerName',   label: 'Borrower' },
            { key: 'loanStatus',     label: 'Status', align: 'center' },
            { key: 'principal',      label: 'Principal',    format: 'currency' },
            { key: 'currentBalance', label: 'Balance',      format: 'currency' },
            { key: 'totalCollected', label: 'Collected',    format: 'currency' },
            { key: 'daysActive',     label: 'Days',         format: 'number',  align: 'center' },
            { key: 'mergeChain',     label: 'Merge Chain' },
          ],
          rows: flat,
          group: {
            groupKey: 'agentName',
            groupLabel: 'Agent',
            subtotalKeys: ['principal', 'currentBalance', 'totalCollected'],
          },
        });
      } else {
        await downloadStyledExcel({
          filename: `overall-report-${todayStamp()}.xlsx`,
          title: 'LedgerFlow — Overall Report (All Agents)',
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')} | Total Loans: ${res.data.totalLoans}`,
          summaryData: [
            ['Total Agents', res.data.agents.length],
            ['Total Loans', res.data.totalLoans],
            ['Total Outstanding', totalOutstanding],
            ['Total Collected (Lifetime)', totalCollected],
          ],
          sheets: res.data.agents.map(bucket => ({
            name: bucket.agentName.slice(0, 31),
            columns: [
              { key: 'agentRef' as const,         label: 'Route#',       width: 8,  format: 'number' as const },
              { key: 'borrowerName' as const,     label: 'Borrower',     width: 22 },
              { key: 'phone' as const,            label: 'Phone',        width: 14 },
              { key: 'loanStatus' as const,       label: 'Status',       width: 12 },
              { key: 'principal' as const,        label: 'Principal',    width: 12, format: 'currency' as const },
              { key: 'totalPayable' as const,     label: 'Total Payable', width: 13, format: 'currency' as const },
              { key: 'dailyInstallment' as const, label: 'Daily EMI',    width: 10, format: 'currency' as const },
              { key: 'openingBalance' as const,   label: 'Opening Bal',  width: 12, format: 'currency' as const },
              { key: 'currentBalance' as const,   label: 'Current Bal',  width: 12, format: 'currency' as const },
              { key: 'totalCollected' as const,   label: 'Collected',    width: 12, format: 'currency' as const },
              { key: 'daysActive' as const,       label: 'Days Active',  width: 11, format: 'number' as const },
              { key: 'mergeChain' as const,       label: 'Merge Chain',  width: 20 },
              { key: 'remarks' as const,          label: 'Remarks',      width: 30 },
            ],
            rows: bucket.rows,
          })),
        });
      }
      showToast(`Overall ${exportFormat === 'pdf' ? 'PDF' : 'Excel'} downloaded (${res.data.agents.length} agents)`, true);
    });
  }

  function handlePendingExport() {
    startTransition(async () => {
      const res = await exportPendingBorrowersAction();
      if (!res.success || !res.data) { showToast(res.error ?? 'Export failed', false); return; }

      const { rows, summary } = res.data;

      if (exportFormat === 'pdf') {
        await downloadStyledPdf({
          filename: `pending-borrowers-${todayStamp()}.pdf`,
          title:    'LedgerFlow — Overall Pending Borrowers',
          subtitle: `Generated: ${new Date().toLocaleString('en-IN')} | Active loans with outstanding balance > ₹0`,
          summaryStrip: `Agents: ${summary.totalAgents} | Borrowers: ${summary.totalBorrowers} | Outstanding: Rs.${summary.totalOutstanding.toLocaleString('en-IN')} | Principal: Rs.${summary.totalPrincipal.toLocaleString('en-IN')} | Collected: Rs.${summary.totalCollected.toLocaleString('en-IN')}`,
          orientation: 'landscape',
          columns: [
            { key: 'agentRef',          label: 'Route#',       align: 'center' },
            { key: 'borrowerName',      label: 'Borrower' },
            { key: 'phone',             label: 'Phone' },
            { key: 'principal',         label: 'Principal',    format: 'currency' },
            { key: 'currentBalance',    label: 'Outstanding',  format: 'currency' },
            { key: 'totalCollected',    label: 'Collected',    format: 'currency' },
            { key: 'dailyInstallment',  label: 'Daily EMI',   format: 'currency' },
            { key: 'daysActive',        label: 'Days',         format: 'number', align: 'center' },
            { key: 'lastCollectionDate', label: 'Last Paid' },
            { key: 'lastCollectionAmt', label: 'Last Amt',    format: 'currency' },
          ],
          rows,
          group: {
            groupKey: 'agentName',
            groupLabel: 'Agent',
            subtotalKeys: ['principal', 'currentBalance', 'totalCollected', 'dailyInstallment'],
          },
        });
      } else {
        await downloadGroupedExcel(
          rows,
          [
            { key: 'agentRef',           label: 'Route#',          width: 8,  format: 'number' },
            { key: 'borrowerName',       label: 'Borrower',        width: 22 },
            { key: 'phone',              label: 'Phone',           width: 14 },
            { key: 'address',            label: 'Address',         width: 24 },
            { key: 'agentAlias',         label: 'Agent Alias',     width: 12 },
            { key: 'loanStatus',         label: 'Status',          width: 10 },
            { key: 'principal',          label: 'Principal',       width: 12, format: 'currency' },
            { key: 'totalPayable',       label: 'Total Payable',   width: 13, format: 'currency' },
            { key: 'dailyInstallment',   label: 'Daily EMI',      width: 10, format: 'currency' },
            { key: 'openingBalance',     label: 'Opening Bal',    width: 12, format: 'currency' },
            { key: 'currentBalance',     label: 'Outstanding',    width: 12, format: 'currency' },
            { key: 'totalCollected',     label: 'Collected',      width: 12, format: 'currency' },
            { key: 'daysActive',         label: 'Days Active',    width: 11, format: 'number' },
            { key: 'lastCollectionDate', label: 'Last Paid',      width: 12 },
            { key: 'lastCollectionAmt',  label: 'Last Amt',       width: 10, format: 'currency' },
            { key: 'startDate',          label: 'Loan Start',     width: 12 },
            { key: 'mergedIntoRef',      label: 'Merged Into',    width: 11 },
            { key: 'mergedSources',      label: 'Merged Sources', width: 14 },
            { key: 'remarks',            label: 'Remarks',        width: 25 },
          ],
          'agentName',
          `pending-borrowers-${todayStamp()}.xlsx`,
          {
            title: 'LedgerFlow — Overall Pending Borrowers',
            subtotalKeys: ['principal', 'currentBalance', 'totalCollected', 'dailyInstallment'],
            summaryData: [
              ['Report Date', todayStamp()],
              ['Total Agents', summary.totalAgents],
              ['Total Pending Borrowers', summary.totalBorrowers],
              ['Total Outstanding', summary.totalOutstanding],
              ['Total Principal', summary.totalPrincipal],
              ['Total Collected (Lifetime)', summary.totalCollected],
            ],
          },
        );
      }
      showToast(`Pending Borrowers ${exportFormat === 'pdf' ? 'PDF' : 'Excel'} downloaded (${summary.totalBorrowers} borrowers)`, true);
    });
  }

  const kpi = initialKpi;

  return (
    <div className="space-y-5">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2 rounded-sm text-xs font-bold uppercase tracking-widest shadow-lg ${toast.ok ? 'bg-emerald-600 text-white' : 'bg-destructive text-white'}`}>
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-primary">Financial Report</h1>
      </div>

      {error && <p className="text-destructive text-sm font-semibold">{error}</p>}

      {/* Filter Bar */}
      <div className="bg-card border border-border p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold block mb-1">Agent</label>
          <select value={fAgent} onChange={e => setFAgent(e.target.value)} className="bg-muted border border-border text-sm px-2 py-1.5 rounded-sm text-primary min-w-[140px]">
            <option value="">All Agents</option>
            {agents.map(a => <option key={a.id} value={a.id}>{a.name}{a.alias ? ` (${a.alias})` : ''}</option>)}
          </select>
        </div>
        <div>
          <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold block mb-1">Status</label>
          <select value={fStatus} onChange={e => setFStatus(e.target.value)} className="bg-muted border border-border text-sm px-2 py-1.5 rounded-sm text-primary min-w-[120px]">
            <option value="">All</option>
            <option value="ACTIVE">Active</option>
            <option value="CLOSED">Closed</option>
            <option value="MERGED_CLOSED">Merged</option>
            <option value="DEFAULTED">Defaulted</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">Include Closed</label>
          <input type="checkbox" checked={fClosed} onChange={e => setFClosed(e.target.checked)} className="accent-primary" />
        </div>
        <div>
          <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold block mb-1">From</label>
          <input type="date" value={fFrom} onChange={e => setFFrom(e.target.value)} className="bg-muted border border-border text-sm px-2 py-1.5 rounded-sm text-primary" />
        </div>
        <div>
          <label className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold block mb-1">To</label>
          <input type="date" value={fTo} onChange={e => setFTo(e.target.value)} className="bg-muted border border-border text-sm px-2 py-1.5 rounded-sm text-primary" />
        </div>
        <button onClick={applyFilter} className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white text-xs font-bold uppercase tracking-widest rounded-sm hover:bg-secondary transition-colors">
          <Filter size={12} /> Apply
        </button>
      </div>

      {/* KPI Row */}
      {kpi && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Collected', value: inr(kpi.totalCollected), icon: Banknote, color: 'chart-3' },
            { label: 'Outstanding', value: inr(kpi.totalOutstanding), icon: Wallet, color: 'chart-2' },
            { label: 'Active Loans', value: kpi.activeLoans.toLocaleString(), icon: Activity, color: 'chart-1' },
            { label: 'Agents', value: kpi.agentsCount.toLocaleString(), icon: Users, color: 'chart-4' },
          ].map(k => (
            <div key={k.label} className="bg-card border border-border p-4 relative overflow-hidden">
              <div className={`absolute left-0 top-0 bottom-0 w-1 bg-${k.color}`} />
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold mb-1">{k.label}</p>
              <h3 className="text-2xl font-black text-primary tabular-nums">{k.value}</h3>
            </div>
          ))}
        </div>
      )}

      {/* Export Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Format toggle */}
        <div className="inline-flex border border-border rounded-sm overflow-hidden">
          <button
            onClick={() => setExportFormat('excel')}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors ${
              exportFormat === 'excel'
                ? 'bg-emerald-600 text-white'
                : 'text-muted-foreground hover:text-primary'
            }`}
          >
            Excel
          </button>
          <button
            onClick={() => setExportFormat('pdf')}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors border-l border-border ${
              exportFormat === 'pdf'
                ? 'bg-red-600 text-white'
                : 'text-muted-foreground hover:text-primary'
            }`}
          >
            PDF
          </button>
        </div>
        <span className="text-[10px] text-muted-foreground">Format:</span>
        <button onClick={() => setExportModal('daily')} className="flex items-center gap-1.5 px-3 py-1.5 border border-border text-xs font-bold uppercase tracking-widest text-muted-foreground hover:text-primary hover:border-primary rounded-sm transition-colors">
          <Download size={12} /> Daily
        </button>
        <button onClick={() => setExportModal('agentwise')} className="flex items-center gap-1.5 px-3 py-1.5 border border-border text-xs font-bold uppercase tracking-widest text-muted-foreground hover:text-primary hover:border-primary rounded-sm transition-colors">
          <FileSpreadsheet size={12} /> Agent-Wise Daily
        </button>
        <button onClick={() => setExportModal('monthly')} className="flex items-center gap-1.5 px-3 py-1.5 border border-border text-xs font-bold uppercase tracking-widest text-muted-foreground hover:text-primary hover:border-primary rounded-sm transition-colors">
          <Download size={12} /> Monthly
        </button>
        <button onClick={() => setExportModal('weekly')} className="flex items-center gap-1.5 px-3 py-1.5 border border-border text-xs font-bold uppercase tracking-widest text-muted-foreground hover:text-primary hover:border-primary rounded-sm transition-colors">
          <Download size={12} /> Weekly
        </button>
        <button onClick={handleOverallExport} disabled={pending} className="flex items-center gap-1.5 px-3 py-1.5 border border-border text-xs font-bold uppercase tracking-widest text-muted-foreground hover:text-primary hover:border-primary rounded-sm transition-colors disabled:opacity-50">
          <Download size={12} /> Overall
        </button>
        <button onClick={handlePendingExport} disabled={pending} className="flex items-center gap-1.5 px-3 py-1.5 border border-amber-500/50 text-xs font-bold uppercase tracking-widest text-amber-400 hover:text-amber-300 hover:border-amber-400 rounded-sm transition-colors disabled:opacity-50">
          <Wallet size={12} /> Pending Borrowers
        </button>
      </div>

      {/* Export Modal */}
      {exportModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50" onClick={() => setExportModal(null)}>
          <div className="bg-card border border-border p-5 w-80 space-y-3" onClick={e => e.stopPropagation()}>
            <h4 className="text-sm font-bold text-primary uppercase tracking-widest">
              {exportModal === 'monthly' ? 'Select Month' : exportModal === 'weekly' ? 'Select Week Start (Monday)' : 'Select Date'}
            </h4>
            {exportModal === 'monthly' ? (
              <input type="month" value={exportMonth} onChange={e => setExportMonth(e.target.value)} className="w-full bg-muted border border-border text-sm px-2 py-1.5 rounded-sm text-primary" />
            ) : exportModal === 'weekly' ? (
              <div className="space-y-2">
                <input type="date" value={exportWeekStart} onChange={e => setExportWeekStart(e.target.value)} className="w-full bg-muted border border-border text-sm px-2 py-1.5 rounded-sm text-primary" />
                <p className="text-[10px] text-muted-foreground">
                  Report covers 7 days: {exportWeekStart} to {(() => {
                    const d = new Date(exportWeekStart + 'T00:00:00Z');
                    d.setUTCDate(d.getUTCDate() + 6);
                    return d.toISOString().split('T')[0];
                  })()}
                </p>
              </div>
            ) : (
              <input type="date" value={exportDate} onChange={e => setExportDate(e.target.value)} className="w-full bg-muted border border-border text-sm px-2 py-1.5 rounded-sm text-primary" />
            )}
            <div className="flex gap-2">
              <button
                disabled={pending}
                onClick={() => {
                  if (exportModal === 'daily') handleDailyExport();
                  else if (exportModal === 'agentwise') handleAgentwiseExport();
                  else if (exportModal === 'weekly') handleWeeklyExport();
                  else handleMonthlyExport();
                }}
                className="flex-1 px-3 py-2 bg-primary text-white text-xs font-bold uppercase tracking-widest rounded-sm hover:bg-secondary disabled:opacity-50"
              >
                {pending ? 'Exporting…' : 'Download'}
              </button>
              <button onClick={() => setExportModal(null)} className="px-3 py-2 border border-border text-xs font-bold uppercase tracking-widest text-muted-foreground rounded-sm hover:text-primary">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Table */}
      <div className="bg-card border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse min-w-[1200px]">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
              <tr>
                <th className="px-3 py-2.5 border-b border-border">Ref#</th>
                <th className="px-3 py-2.5 border-b border-border">Borrower</th>
                <th className="px-3 py-2.5 border-b border-border">Phone</th>
                <th className="px-3 py-2.5 border-b border-border">Agent</th>
                <th className="px-3 py-2.5 border-b border-border">Status</th>
                <th className="px-3 py-2.5 border-b border-border text-right">Principal</th>
                <th className="px-3 py-2.5 border-b border-border text-right">Total Payable</th>
                <th className="px-3 py-2.5 border-b border-border text-right">Current Bal</th>
                <th className="px-3 py-2.5 border-b border-border text-right">Collected</th>
                <th className="px-3 py-2.5 border-b border-border">Merged Into</th>
                <th className="px-3 py-2.5 border-b border-border">Merged Sources</th>
                <th className="px-3 py-2.5 border-b border-border text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {initialRows.length === 0 && (
                <tr><td colSpan={12} className="px-4 py-10 text-center text-muted-foreground text-sm">No rows match the current filter.</td></tr>
              )}
              {initialRows.map(row => {
                const isEditing = editRow?.loanId === row.loanId;
                return (
                  <tr key={row.loanId} className="hover:bg-muted/20 transition-colors">
                    <td className="px-3 py-2 font-mono text-xs">{row.routeNumber ?? '—'}</td>
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <input value={editRow!.name} onChange={e => setEditRow({ ...editRow!, name: e.target.value })} className="bg-muted border border-border px-1.5 py-0.5 text-xs w-full rounded-sm text-primary" />
                      ) : (
                        <span className="font-semibold text-primary text-xs">{row.borrowerName}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <input value={editRow!.phone} onChange={e => setEditRow({ ...editRow!, phone: e.target.value })} className="bg-muted border border-border px-1.5 py-0.5 text-xs w-24 rounded-sm text-primary" />
                      ) : (
                        <span className="text-xs text-muted-foreground font-mono">{row.phone ?? '—'}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {isEditing ? (
                        <select value={editRow!.agentId} onChange={e => setEditRow({ ...editRow!, agentId: e.target.value })} className="bg-muted border border-border text-xs px-1 py-0.5 rounded-sm text-primary">
                          {agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      ) : (
                        <span className="text-xs text-muted-foreground">{row.agentName}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`text-[10px] uppercase font-bold tracking-widest px-1.5 py-0.5 rounded-sm ${
                        row.status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-500' :
                        row.status === 'CLOSED' ? 'bg-muted text-muted-foreground' :
                        row.status === 'MERGED_CLOSED' ? 'bg-blue-500/10 text-blue-400' :
                        'bg-destructive/10 text-destructive'
                      }`}>{row.status}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{inr(row.principalAmount)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{inr(row.totalPayable)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs font-semibold">{inr(row.currentBalance)}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs">{inr(row.totalCollected)}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{row.mergedIntoRef ? `#${row.mergedIntoRef}` : '—'}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{row.mergedSourceRefs || '—'}</td>
                    <td className="px-3 py-2 text-center">
                      {isEditing ? (
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={saveEdit} disabled={pending} className="p-1 text-emerald-500 hover:bg-emerald-500/10 rounded-sm"><Save size={13} /></button>
                          <button onClick={() => setEditRow(null)} className="p-1 text-destructive hover:bg-destructive/10 rounded-sm"><X size={13} /></button>
                        </div>
                      ) : (
                        <button onClick={() => startEdit(row)} className="p-1 text-muted-foreground hover:text-primary rounded-sm"><Edit2 size={13} /></button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

