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
import { ArrowLeft, Save, Loader2, User, Phone, MapPin, Users } from 'lucide-react';
import Link from 'next/link';
import { createBorrowerAction } from '@/lib/borrower-actions';
import { LoanCalculator } from '@/components/loan-calculator';
import { todayISO, LOAN_LIMITS } from '@/lib/loan-calculator';

interface Agent { id: string; name: string; alias: string | null; route_area: string | null; }
interface Defaults { interestRate: number; tenureDays: number; minLoan: number; maxLoan: number; }

export default function AddBorrowerClient({
  agents,
  defaults,
}: {
  agents:   Agent[];
  defaults: Defaults;
}) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [error, setError]  = useState('');

  const [name,    setName]    = useState('');
  const [phone,   setPhone]   = useState('');
  const [address, setAddress] = useState('');
  const [agentId, setAgentId] = useState('');

  // Loan fields
  const [addLoan,       setAddLoan]       = useState(false);
  const [principal,     setPrincipal]     = useState('');
  const [routeNumber,   setRouteNumber]   = useState('');
  const [interestRate,  setInterestRate]  = useState(String(defaults.interestRate));
  const [tenure,        setTenure]        = useState(String(defaults.tenureDays));
  const [startDate,     setStartDate]     = useState(todayISO());
  const [remarks,       setRemarks]       = useState('');

  function validateLoan(): string | null {
    const p = parseFloat(principal);
    const t = parseInt(tenure, 10);
    const r = parseFloat(interestRate);
    if (!Number.isFinite(p) || p <= 0) return 'Principal amount is required when adding a loan.';
    if (defaults.minLoan > 0 && p < defaults.minLoan) return `Principal must be at least ₹${defaults.minLoan.toLocaleString('en-IN')}.`;
    if (defaults.maxLoan > 0 && p > defaults.maxLoan) return `Principal cannot exceed ₹${defaults.maxLoan.toLocaleString('en-IN')}.`;
    if (!Number.isFinite(t) || t < LOAN_LIMITS.minTenure || t > LOAN_LIMITS.maxTenure) {
      return `Tenure must be between ${LOAN_LIMITS.minTenure} and ${LOAN_LIMITS.maxTenure} days.`;
    }
    if (!Number.isFinite(r) || r < LOAN_LIMITS.minInterest || r > LOAN_LIMITS.maxInterest) {
      return `Interest rate must be between ${LOAN_LIMITS.minInterest}% and ${LOAN_LIMITS.maxInterest}%.`;
    }
    if (!agentId) return 'Please select an agent for the loan.';
    return null;
  }

  function handleSubmit() {
    if (!name.trim()) { setError('Borrower name is required.'); return; }
    if (addLoan) {
      const err = validateLoan();
      if (err) { setError(err); return; }
    }
    setError('');

    start(async () => {
      const res = await createBorrowerAction({
        name:        name.trim(),
        phone:       phone.trim() || null,
        address:     address.trim() || null,
        agentId:     agentId || null,
        routeNumber: routeNumber ? parseInt(routeNumber, 10) : null,
        loan: addLoan ? {
          principalAmount: parseFloat(principal),
          routeNumber:     routeNumber ? parseInt(routeNumber, 10) : null,
          interestRate:    parseFloat(interestRate),
          tenureDays:      parseInt(tenure, 10),
          startDate,
          remarks:         remarks.trim() || null,
        } : null,
      });

      if (res.success && res.data?.borrowerId) {
        router.push(`/borrowers/${res.data.borrowerId}`);
      } else {
        setError(res.error ?? 'Failed to create borrower.');
      }
    });
  }

  const inputCls = "w-full bg-white border border-slate-200 text-slate-900 text-sm px-3 py-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all placeholder:text-slate-400";
  const labelCls = "block text-[11px] font-bold uppercase tracking-widest text-slate-500 mb-1.5";

  return (
    <div className="max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link href="/borrowers"
          className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-500 hover:text-slate-800">
          <ArrowLeft size={18} />
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Add New Borrower</h1>
          <p className="text-sm text-slate-500 mt-0.5">Create a borrower profile and optionally add their first loan.</p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Personal Details */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
          <User size={14} className="text-slate-500" />
          <h3 className="font-bold text-xs uppercase tracking-widest text-slate-600">Personal Information</h3>
        </div>
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className={labelCls}>Full Name *</label>
            <input className={inputCls} value={name} onChange={e => setName(e.target.value)}
              placeholder="e.g. Rajan Kumar" autoFocus />
          </div>
          <div>
            <label className={labelCls}><Phone size={10} className="inline mr-1" />Phone Number</label>
            <input className={inputCls} value={phone} onChange={e => setPhone(e.target.value)}
              placeholder="+91 98765 43210" type="tel" />
          </div>
          <div>
            <label className={labelCls}><Users size={10} className="inline mr-1" />Assigned Agent</label>
            <select className={inputCls} value={agentId} onChange={e => setAgentId(e.target.value)}>
              <option value="">— Select Agent —</option>
              {agents.map(a => (
                <option key={a.id} value={a.id}>{a.name}{a.route_area ? ` (${a.route_area})` : ''}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}><MapPin size={10} className="inline mr-1" />Route Number</label>
            <input className={inputCls} type="number" value={routeNumber}
              onChange={e => setRouteNumber(e.target.value)} placeholder="e.g. 51" min="1" />
            <p className="text-[10px] text-slate-400 mt-1">Agent&apos;s collection list position for this borrower</p>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}><MapPin size={10} className="inline mr-1" />Address</label>
            <textarea className={inputCls + ' resize-none'} rows={2} value={address}
              onChange={e => setAddress(e.target.value)} placeholder="Full address (optional)" />
          </div>
        </div>
      </div>

      {/* Loan Toggle */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-xs uppercase tracking-widest text-slate-600">First Loan Details</h3>
            <span className="text-[10px] text-slate-400">(Optional)</span>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <span className="text-xs text-slate-500 font-medium">{addLoan ? 'Remove loan' : 'Add a loan'}</span>
            <div
              onClick={() => setAddLoan(!addLoan)}
              className={`w-10 h-5 rounded-full transition-colors cursor-pointer relative
                ${addLoan ? 'bg-blue-600' : 'bg-slate-300'}`}>
              <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all
                ${addLoan ? 'left-5' : 'left-0.5'}`} />
            </div>
          </label>
        </div>

        {addLoan && (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className={labelCls}>Principal Amount (₹) *</label>
                <input className={inputCls} type="number" value={principal}
                  onChange={e => setPrincipal(e.target.value)} placeholder="e.g. 50000" min="0" />
              </div>
              <div>
                <label className={labelCls}>Interest Rate (% p.a.)</label>
                <input className={inputCls} type="number" value={interestRate}
                  onChange={e => setInterestRate(e.target.value)} step="0.5" min="0" max="100" />
              </div>
              <div>
                <label className={labelCls}>Tenure (days)</label>
                <input className={inputCls} type="number" value={tenure}
                  onChange={e => setTenure(e.target.value)} min="1" />
              </div>
              <div>
                <label className={labelCls}>Start Date</label>
                <input className={inputCls} type="date" value={startDate}
                  onChange={e => setStartDate(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Remarks</label>
                <textarea className={inputCls + ' resize-none'} rows={2} value={remarks}
                  onChange={e => setRemarks(e.target.value)} placeholder="Optional notes about this loan..." />
              </div>
            </div>

            {/* Live calculator preview */}
            <LoanCalculator
              principal={principal}
              tenureDays={tenure}
              interestRate={interestRate}
              startDate={startDate}
            />
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3 pb-10">
        <button onClick={handleSubmit} disabled={isPending}
          className="flex items-center gap-2 px-6 py-3 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold uppercase tracking-widest rounded-lg transition-colors shadow-md">
          {isPending ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          {isPending ? 'Saving...' : 'Create Borrower'}
        </button>
        <Link href="/borrowers"
          className="px-6 py-3 border border-slate-200 text-slate-500 hover:text-slate-800 hover:border-slate-300 text-sm font-bold uppercase tracking-widest rounded-lg transition-colors">
          Cancel
        </Link>
      </div>
    </div>
  );
}
