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
// LedgerFlow — Scheduled Daily Export Cron
// src/app/api/cron/daily-export/route.ts
//
// Triggered by Vercel Cron (or any external scheduler) via GET.
// Generates the daily report as a STYLED XLSX and emails it to the
// configured recipient. Protected by CRON_SECRET.
//
// Setup checklist:
//   1. Set CRON_SECRET in Vercel env vars
//   2. Set RESEND_API_KEY in Vercel env vars (and verify your sender
//      domain in the Resend dashboard)
//   3. Set RESEND_FROM_EMAIL or rely on the default below
//   4. Set SUPABASE_SERVICE_ROLE_KEY in Vercel env vars
//   5. vercel.json must include a /api/cron/daily-export crons entry
//   6. In the LedgerFlow Settings → Scheduled Export tab, enable the
//      feature and set the recipient email.
// ============================================================

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import ExcelJS from 'exceljs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// ── Color palette (matches the in-app exports) ──
const COLOR_PRIMARY      = '1F4E79';
const COLOR_PRIMARY_LIGHT = '4472C4';
const COLOR_PALE         = 'D9E2F3';
const COLOR_PALE_ALT     = 'F2F7FB';
const COLOR_WHITE        = 'FFFFFF';
const COLOR_BORDER       = '8FAACC';
const CURRENCY_FMT       = '"Rs."#,##0.00;"Rs."-#,##0.00';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseAdmin = any;

// ============================================================
// Helpers
// ============================================================

async function setSetting(supabase: SupabaseAdmin, key: string, value: string): Promise<void> {
  await supabase.from('system_settings').upsert({ key, value }, { onConflict: 'key' });
}

function headerStyle() {
  return {
    font: { bold: true, color: { argb: COLOR_WHITE }, size: 11 },
    fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: COLOR_PRIMARY } },
    alignment: { horizontal: 'center' as const, vertical: 'middle' as const },
    border: {
      top:    { style: 'thin' as const,   color: { argb: COLOR_PRIMARY } },
      bottom: { style: 'medium' as const, color: { argb: COLOR_PRIMARY } },
      left:   { style: 'thin' as const,   color: { argb: COLOR_PRIMARY } },
      right:  { style: 'thin' as const,   color: { argb: COLOR_PRIMARY } },
    },
  };
}

function dataBorder() {
  return {
    top:    { style: 'thin' as const, color: { argb: COLOR_BORDER } },
    bottom: { style: 'thin' as const, color: { argb: COLOR_BORDER } },
    left:   { style: 'thin' as const, color: { argb: COLOR_BORDER } },
    right:  { style: 'thin' as const, color: { argb: COLOR_BORDER } },
  };
}

function sectionStyle() {
  return {
    font: { bold: true, color: { argb: COLOR_WHITE }, size: 12 },
    fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: COLOR_PRIMARY_LIGHT } },
    alignment: { horizontal: 'left' as const, vertical: 'middle' as const, indent: 1 },
    border: dataBorder(),
  };
}

function subtotalStyle() {
  return {
    font: { bold: true, color: { argb: COLOR_PRIMARY }, size: 11 },
    fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: COLOR_PALE } },
    alignment: { vertical: 'middle' as const },
    border: dataBorder(),
  };
}

function grandTotalStyle() {
  return {
    font: { bold: true, color: { argb: COLOR_WHITE }, size: 12 },
    fill: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: COLOR_PRIMARY } },
    alignment: { vertical: 'middle' as const },
    border: dataBorder(),
  };
}

// ============================================================
// Build the daily Excel attachment
// ============================================================
async function buildDailyAttachment(
  supabase: SupabaseAdmin,
  reportDate: string,
): Promise<{ filename: string; content: Buffer } | null> {
  const [colsRes, lineageRes] = await Promise.all([
    supabase
      .from('collections')
      .select(`
        collection_date, amount_paid, payment_method, is_pending, notes,
        balance_before, balance_after,
        loan:loans(id, route_number, status, current_balance, merged_into_loan_id),
        borrower:borrowers(name, phone),
        agent:agents(name, alias)
      `)
      .eq('collection_date', reportDate)
      .order('created_at'),
    supabase
      .from('loans')
      .select('id, route_number, merged_into_loan_id'),
  ]);

  const cols = colsRes.data;
  if (!cols || cols.length === 0) return null;

  const allLoans = lineageRes.data ?? [];
  const loanRouteById = new Map(
    allLoans.map((l: { id: string; route_number: number | null }) => [l.id, l.route_number]),
  );

  // Bucket by agent
  type Row = {
    route: string; borrower: string; phone: string; status: string;
    amount: number; method: string; pending: string;
    balanceBefore: number; balanceAfter: number;
    mergedInto: string; notes: string;
  };
  const buckets = new Map<string, Row[]>();
  for (const c of cols) {
    const loan     = (Array.isArray(c.loan)     ? c.loan[0]     : c.loan)     as { id?: string; route_number?: number; status?: string; merged_into_loan_id?: string | null } | null;
    const borrower = (Array.isArray(c.borrower) ? c.borrower[0] : c.borrower) as { name?: string; phone?: string } | null;
    const agent    = (Array.isArray(c.agent)    ? c.agent[0]    : c.agent)    as { name?: string } | null;
    const mergedIntoRoute = loan?.merged_into_loan_id ? loanRouteById.get(loan.merged_into_loan_id) : null;
    const agentName = agent?.name ?? 'Unassigned';

    const arr = buckets.get(agentName) ?? [];
    arr.push({
      route:         loan?.route_number != null ? String(loan.route_number) : '',
      borrower:      borrower?.name ?? '',
      phone:         borrower?.phone ?? '',
      status:        loan?.status ?? '',
      amount:        c.is_pending ? 0 : Number(c.amount_paid ?? 0),
      method:        c.is_pending ? 'PENDING' : (c.payment_method ?? 'CASH'),
      pending:       c.is_pending ? 'Yes' : 'No',
      balanceBefore: Number(c.balance_before ?? 0),
      balanceAfter:  Number(c.balance_after ?? 0),
      mergedInto:    mergedIntoRoute ? `#${mergedIntoRoute}` : '',
      notes:         c.notes ?? '',
    });
    buckets.set(agentName, arr);
  }

  // Build the workbook
  const wb = new ExcelJS.Workbook();
  wb.creator = 'LedgerFlow';
  wb.created = new Date();

  // Summary sheet
  const summary = wb.addWorksheet('Summary', {
    properties: { tabColor: { argb: COLOR_PRIMARY } },
  });
  summary.getCell('A1').value = 'LedgerFlow — Daily Report';
  summary.getCell('A1').font = { bold: true, size: 18, color: { argb: COLOR_PRIMARY } };
  summary.mergeCells('A1:B1');
  summary.getCell('A2').value = `Date: ${reportDate}`;
  summary.getCell('A2').font = { italic: true, size: 10, color: { argb: '666666' } };
  summary.mergeCells('A2:B2');

  const agentsCount = buckets.size;
  const collectionsCount = cols.length;
  let grandTotal = 0;
  for (const rows of buckets.values()) {
    grandTotal += rows.reduce((s, r) => s + (r.pending === 'Yes' ? 0 : r.amount), 0);
  }

  summary.getCell('A4').value = 'Metric'; summary.getCell('B4').value = 'Value';
  summary.getRow(4).eachCell(c => Object.assign(c, headerStyle()));
  const summaryRows: Array<[string, string | number]> = [
    ['Date', reportDate],
    ['Agents', agentsCount],
    ['Total Collections', collectionsCount],
    ['Grand Total', grandTotal],
  ];
  summaryRows.forEach(([k, v], i) => {
    const r = summary.getRow(5 + i);
    r.getCell(1).value = k; r.getCell(1).font = { bold: true };
    r.getCell(2).value = v;
    if (typeof v === 'number' && k !== 'Agents' && k !== 'Total Collections') {
      r.getCell(2).numFmt = CURRENCY_FMT;
    }
    r.eachCell(c => { c.border = dataBorder(); c.alignment = { vertical: 'middle' }; });
    if (i % 2 === 0) {
      r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_PALE_ALT } };
      r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_PALE_ALT } };
    }
  });
  summary.getColumn(1).width = 28;
  summary.getColumn(2).width = 22;

  // Data sheet
  const ws = wb.addWorksheet('Daily', {
    properties: { tabColor: { argb: COLOR_PRIMARY_LIGHT } },
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const headers = ['Route#', 'Borrower', 'Phone', 'Status', 'Amount', 'Method', 'Pending', 'Bal Before', 'Bal After', 'Merged Into', 'Notes'];
  const widths  = [9, 24, 14, 12, 12, 10, 9, 12, 12, 12, 30];
  ws.columns = headers.map((h, i) => ({ header: h, key: `c${i}`, width: widths[i] }));
  ws.getRow(1).height = 24;
  ws.getRow(1).eachCell(c => Object.assign(c, headerStyle()));
  ws.getColumn(5).numFmt = CURRENCY_FMT;
  ws.getColumn(8).numFmt = CURRENCY_FMT;
  ws.getColumn(9).numFmt = CURRENCY_FMT;

  const groupNames = [...buckets.keys()].sort((a, b) => a.localeCompare(b));
  let stripe = false;
  for (const name of groupNames) {
    const rows = buckets.get(name) ?? [];
    const subtotal = rows.reduce((s, r) => s + (r.pending === 'Yes' ? 0 : r.amount), 0);

    // Section header (merged across all columns)
    const sec = ws.addRow([`Agent: ${name}  ·  ${rows.length} record${rows.length === 1 ? '' : 's'}`]);
    ws.mergeCells(sec.number, 1, sec.number, headers.length);
    sec.height = 22;
    sec.eachCell({ includeEmpty: true }, c => Object.assign(c, sectionStyle()));
    stripe = false;

    for (const r of rows) {
      const dataRow = ws.addRow([
        r.route, r.borrower, r.phone, r.status,
        r.amount, r.method, r.pending,
        r.balanceBefore, r.balanceAfter,
        r.mergedInto, r.notes,
      ]);
      dataRow.eachCell(c => {
        c.border = dataBorder();
        c.alignment = { vertical: 'middle', wrapText: true };
        if (stripe) {
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_PALE_ALT } };
        }
      });
      // Right-align numeric columns
      [5, 8, 9].forEach(i => { dataRow.getCell(i).alignment = { vertical: 'middle', horizontal: 'right' }; });
      stripe = !stripe;
    }

    // Subtotal row
    const sub = ws.addRow([
      `Subtotal (${name})`, '', '', '',
      subtotal, '', '', '', '', '', '',
    ]);
    sub.height = 20;
    sub.eachCell({ includeEmpty: true }, c => Object.assign(c, subtotalStyle()));
    sub.getCell(5).alignment = { vertical: 'middle', horizontal: 'right' };

    ws.addRow([]); // spacer
  }

  // Grand total
  const grand = ws.addRow([
    'GRAND TOTAL', '', '', '',
    grandTotal, '', '', '', '', '', '',
  ]);
  grand.height = 24;
  grand.eachCell({ includeEmpty: true }, c => Object.assign(c, grandTotalStyle()));
  grand.getCell(5).alignment = { vertical: 'middle', horizontal: 'right' };

  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };

  const buffer = await wb.xlsx.writeBuffer();
  return {
    filename: `daily-report-${reportDate}.xlsx`,
    content:  Buffer.from(buffer),
  };
}

// ============================================================
// Build the monthly summary attachment (only on the 1st of each month)
// ============================================================
async function buildMonthlyAttachment(
  supabase: SupabaseAdmin,
): Promise<{ filename: string; content: Buffer } | null> {
  const today = new Date();
  if (today.getDate() > 1) return null;

  const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const ym = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}`;
  const from = `${ym}-01`;
  const lastDay = new Date(lastMonth.getFullYear(), lastMonth.getMonth() + 1, 0).getDate();
  const to = `${ym}-${String(lastDay).padStart(2, '0')}`;

  const { data: reports } = await supabase
    .from('daily_reports')
    .select('report_date, total_collected, cash_total, gpay_total, agent:agents(name)')
    .gte('report_date', from)
    .lte('report_date', to);

  if (!reports || reports.length === 0) return null;

  type Row = { date: string; total: number; cash: number; gpay: number };
  const buckets = new Map<string, Row[]>();
  for (const r of reports) {
    const agent = (Array.isArray(r.agent) ? r.agent[0] : r.agent) as { name?: string } | null;
    const name  = agent?.name ?? 'Unassigned';
    const arr   = buckets.get(name) ?? [];
    arr.push({
      date:  r.report_date,
      total: Number(r.total_collected ?? 0),
      cash:  Number(r.cash_total      ?? 0),
      gpay:  Number(r.gpay_total      ?? 0),
    });
    buckets.set(name, arr);
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'LedgerFlow';
  const ws = wb.addWorksheet(`Monthly ${ym}`, {
    properties: { tabColor: { argb: COLOR_PRIMARY } },
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  ws.columns = [
    { header: 'Date',            key: 'date',  width: 14 },
    { header: 'Total Collected', key: 'total', width: 18 },
    { header: 'Cash',            key: 'cash',  width: 14 },
    { header: 'GPay',            key: 'gpay',  width: 14 },
  ];
  ws.getRow(1).height = 24;
  ws.getRow(1).eachCell(c => Object.assign(c, headerStyle()));
  [2, 3, 4].forEach(i => { ws.getColumn(i).numFmt = CURRENCY_FMT; });

  let stripe = false;
  let grand = { total: 0, cash: 0, gpay: 0 };
  for (const name of [...buckets.keys()].sort((a, b) => a.localeCompare(b))) {
    const rows = buckets.get(name) ?? [];
    const sub = rows.reduce(
      (s, r) => ({ total: s.total + r.total, cash: s.cash + r.cash, gpay: s.gpay + r.gpay }),
      { total: 0, cash: 0, gpay: 0 },
    );
    grand = { total: grand.total + sub.total, cash: grand.cash + sub.cash, gpay: grand.gpay + sub.gpay };

    const sec = ws.addRow([`Agent: ${name}  ·  ${rows.length} day${rows.length === 1 ? '' : 's'}`]);
    ws.mergeCells(sec.number, 1, sec.number, 4);
    sec.height = 22;
    sec.eachCell({ includeEmpty: true }, c => Object.assign(c, sectionStyle()));
    stripe = false;

    for (const r of rows) {
      const dataRow = ws.addRow([r.date, r.total, r.cash, r.gpay]);
      dataRow.eachCell(c => {
        c.border = dataBorder();
        c.alignment = { vertical: 'middle' };
        if (stripe) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_PALE_ALT } };
      });
      [2, 3, 4].forEach(i => { dataRow.getCell(i).alignment = { vertical: 'middle', horizontal: 'right' }; });
      stripe = !stripe;
    }

    const subRow = ws.addRow([`Subtotal (${name})`, sub.total, sub.cash, sub.gpay]);
    subRow.eachCell({ includeEmpty: true }, c => Object.assign(c, subtotalStyle()));
    [2, 3, 4].forEach(i => { subRow.getCell(i).alignment = { vertical: 'middle', horizontal: 'right' }; });
    ws.addRow([]);
  }

  const grandRow = ws.addRow(['GRAND TOTAL', grand.total, grand.cash, grand.gpay]);
  grandRow.height = 24;
  grandRow.eachCell({ includeEmpty: true }, c => Object.assign(c, grandTotalStyle()));
  [2, 3, 4].forEach(i => { grandRow.getCell(i).alignment = { vertical: 'middle', horizontal: 'right' }; });

  const buffer = await wb.xlsx.writeBuffer();
  return {
    filename: `monthly-summary-${ym}.xlsx`,
    content:  Buffer.from(buffer),
  };
}

// ============================================================
// GET handler
// ============================================================
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured on the server. Set it before scheduling exports.' },
      { status: 500 },
    );
  }
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey  = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: 'Missing Supabase env vars' }, { status: 500 });
  }
  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // Helper to record the last-sent status so the UI can show it
  async function recordResult(status: 'sent' | 'skipped' | 'error', message: string) {
    await Promise.all([
      setSetting(supabase, 'scheduled_export_last_sent_at', new Date().toISOString()),
      setSetting(supabase, 'scheduled_export_last_status',  status),
      setSetting(supabase, 'scheduled_export_last_error',   status === 'error' ? message : ''),
    ]);
  }

  try {
    // ── Read settings ──
    const { data: settings } = await supabase
      .from('system_settings')
      .select('key, value')
      .in('key', [
        'scheduled_export_enabled', 'scheduled_export_email',
        'scheduled_export_daily', 'scheduled_export_monthly',
      ]);
    const map: Record<string, string> = {};
    for (const r of settings ?? []) map[r.key] = r.value;

    if (map.scheduled_export_enabled !== '1') {
      await recordResult('skipped', 'Scheduled exports disabled.');
      return NextResponse.json({ message: 'Scheduled exports disabled. Skipping.' });
    }

    const recipientEmail = map.scheduled_export_email;
    if (!recipientEmail) {
      await recordResult('error', 'No recipient email configured.');
      return NextResponse.json({ error: 'No recipient email configured.' }, { status: 400 });
    }

    const includeDaily   = map.scheduled_export_daily   !== '0';
    const includeMonthly = map.scheduled_export_monthly !== '0';

    // ── Yesterday's date in local IST (Asia/Kolkata) ──
    // Vercel cron runs in UTC, but our reports are dated in IST.
    // We compute "yesterday in IST" by adding 5h30m before truncating.
    // Override via ?date=YYYY-MM-DD for manual test runs.
    const url = new URL(request.url);
    const dateOverride = url.searchParams.get('date');
    let reportDate: string;
    if (dateOverride && /^\d{4}-\d{2}-\d{2}$/.test(dateOverride)) {
      reportDate = dateOverride;
    } else {
      const istNow   = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
      const istYday  = new Date(istNow.getTime() - 24 * 60 * 60 * 1000);
      reportDate = istYday.toISOString().split('T')[0];
    }

    const attachments: Array<{ filename: string; content: Buffer }> = [];
    if (includeDaily) {
      const a = await buildDailyAttachment(supabase, reportDate);
      if (a) attachments.push(a);
    }
    if (includeMonthly) {
      const a = await buildMonthlyAttachment(supabase);
      if (a) attachments.push(a);
    }

    if (attachments.length === 0) {
      await recordResult('skipped', `No data for ${reportDate}.`);
      return NextResponse.json({ message: `No data for ${reportDate}. No email sent.` });
    }

    // ── Send via Resend ──
    const resendKey = process.env.RESEND_API_KEY;
    if (!resendKey) {
      await recordResult('error', 'RESEND_API_KEY not configured.');
      return NextResponse.json({ error: 'RESEND_API_KEY not configured.' }, { status: 500 });
    }
    const fromAddress = process.env.RESEND_FROM_EMAIL || 'LedgerFlow <onboarding@resend.dev>';

    const emailBody = [
      `LedgerFlow Daily Export — ${reportDate}`,
      '',
      `Attached: ${attachments.map(a => a.filename).join(', ')}`,
      '',
      'Open the .xlsx attachment(s) in Excel or Google Sheets.',
      'This is an automated email from LedgerFlow.',
      'Developed & Designed by IRsoftwares.in',
    ].join('\n');

    const emailRes = await fetch('https://api.resend.com/emails', {
      method:  'POST',
      headers: {
        Authorization:  `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from:    fromAddress,
        to:      [recipientEmail],
        subject: `LedgerFlow Daily Report — ${reportDate}`,
        text:    emailBody,
        attachments: attachments.map(a => ({
          filename:     a.filename,
          content:      a.content.toString('base64'),
          content_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        })),
      }),
    });

    if (!emailRes.ok) {
      const errText = await emailRes.text();
      await recordResult('error', `Resend error: ${errText.slice(0, 300)}`);
      return NextResponse.json({ error: `Email send failed: ${errText}` }, { status: 500 });
    }

    const emailResult = await emailRes.json();

    // Audit log — use a generated UUID for record_id (column is uuid type).
    // Wrap in try/catch so a logging failure doesn't fail the cron.
    try {
      await supabase.from('audit_logs').insert({
        user_id:    null,
        action:     'SCHEDULED_EXPORT',
        table_name: 'system_settings',
        record_id:  crypto.randomUUID(),
        new_data:   {
          date:        reportDate,
          recipient:   recipientEmail,
          attachments: attachments.map(a => a.filename),
          email_id:    emailResult.id ?? null,
        },
      });
    } catch { /* swallow audit errors */ }

    await recordResult('sent', `Sent ${attachments.length} file(s) to ${recipientEmail}`);

    return NextResponse.json({
      success: true,
      message: `Sent ${attachments.length} file(s) to ${recipientEmail}`,
      emailId: emailResult.id,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    try { await recordResult('error', msg); } catch { /* ignore */ }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
