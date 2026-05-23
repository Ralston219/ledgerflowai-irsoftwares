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


import { useState, useTransition, useEffect } from 'react';
import { Plus, X, Save, Loader2 } from 'lucide-react';
import { addLoanAction } from '@/lib/borrower-actions';
import { getLoanDefaultsAction } from '@/lib/settings-actions';
import { LoanCalculator } from '@/components/loan-calculator';
import { todayISO, LOAN_LIMITS } from '@/lib/loan-calculator';
import { useRouter } from 'next/navigation';

interface Agent { id: string; name: string; alias: string | null; route_area: string | null; }

interface Props {
  borrowerId: string;
  agentId:    string;
  agents:     Agent[];
}

export default function AddLoanModal({ borrowerId, agentId, agents }: Props) {
  const [open, setOpen]     = useState(false);
  const [error, setError]   = useState('');
  const [isPending, start]  = useTransition();
  const router              = useRouter();

  const [principal,    setPrincipal]    = useState('');
  const [routeNumber,  setRouteNumber]  = useState('');
  const [interestRate, setInterestRate] = useState('20');
  const [tenure,       setTenure]       = useState('100');
  const [startDate,    setStartDate]    = useState(todayISO());
  const [selectedAgent,setSelectedAgent]= useState(agentId);
  const [remarks,      setRemarks]      = useState('');
  const [defaultsLoaded, setDefaultsLoaded] = useState(false);

  // Load system defaults when the modal opens for the first time
  useEffect(() => {
    if (!open || defaultsLoaded) return;
    (async () => {
      const res = await getLoanDefaultsAction();
      if (res.success && res.data) {
        setInterestRate(String(res.data.interestRate));
        setTenure(String(res.data.tenureDays));
      }
      setDefaultsLoaded(true);
    })();
  }, [open, defaultsLoaded]);

  function validate(): string | null {
    const p = parseFloat(principal);
    const t = parseInt(tenure, 10);
    const r = parseFloat(interestRate);
    if (!Number.isFinite(p) || p <= 0) return 'Principal amount is required.';
    if (!selectedAgent) return 'Please select an agent.';
    if (!Number.isFinite(t) || t < LOAN_LIMITS.minTenure || t > LOAN_LIMITS.maxTenure) {
      return `Tenure must be between ${LOAN_LIMITS.minTenure} and ${LOAN_LIMITS.maxTenure} days.`;
    }
    if (!Number.isFinite(r) || r < LOAN_LIMITS.minInterest || r > LOAN_LIMITS.maxInterest) {
      return `Interest rate must be between ${LOAN_LIMITS.minInterest}% and ${LOAN_LIMITS.maxInterest}%.`;
    }
    return null;
  }

  function handleSubmit() {
    const err = validate();
    if (err) { setError(err); return; }
    setError('');

    start(async () => {
      const res = await addLoanAction({
        borrowerId,
        agentId:         selectedAgent,
        principalAmount: parseFloat(principal),
        routeNumber:     routeNumber ? parseInt(routeNumber, 10) : null,
        interestRate:    parseFloat(interestRate),
        tenureDays:      parseInt(tenure, 10),
        startDate,
        remarks:         remarks || null,
      });

      if (res.success) {
        setOpen(false);
        setPrincipal(''); setRouteNumber(''); setRemarks('');
        router.refresh();
      } else {
        setError(res.error ?? 'Failed to add loan.');
      }
    });
  }

  const inputCls = "w-full bg-background border border-border text-foreground text-sm px-3 py-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all";
  const labelCls = "block text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1";

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/10 border border-primary/20 text-primary hover:bg-primary hover:text-white text-[11px] font-bold uppercase tracking-widest rounded-lg transition-colors">
        <Plus size={12} /> Add Loan
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-2xl z-10 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border sticky top-0 bg-card z-10">
              <h3 className="font-bold text-base text-foreground">Add New Loan</h3>
              <button onClick={() => setOpen(false)} className="p-1.5 hover:bg-muted rounded-lg transition-colors text-muted-foreground">
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              {error && (
                <div className="bg-destructive/10 border border-destructive/20 text-destructive text-xs px-3 py-2.5 rounded-lg">{error}</div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className={labelCls}>Assigned Agent</label>
                    <select className={inputCls} value={selectedAgent} onChange={e => setSelectedAgent(e.target.value)}>
                      <option value="">— Select Agent —</option>
                      {agents.map(a => (
                        <option key={a.id} value={a.id}>{a.name}{a.route_area ? ` (${a.route_area})` : ''}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className={labelCls}>Principal Amount (₹) *</label>
                    <input className={inputCls} type="number" value={principal}
                      onChange={e => setPrincipal(e.target.value)} placeholder="50000" min="0" />
                  </div>
                  <div>
                    <label className={labelCls}>Interest % p.a.</label>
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
                  <div>
                    <label className={labelCls}>Route Number</label>
                    <input className={inputCls} type="number" value={routeNumber}
                      onChange={e => setRouteNumber(e.target.value)} placeholder="e.g. 12" min="1" />
                  </div>
                  <div className="col-span-2">
                    <label className={labelCls}>Remarks</label>
                    <textarea className={inputCls + ' resize-none'} rows={2} value={remarks}
                      onChange={e => setRemarks(e.target.value)} placeholder="Optional notes..." />
                  </div>
                </div>

                {/* Live calculator preview */}
                <div className="bg-muted/30 border border-border rounded-lg p-4">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-3">Calculated Breakdown</p>
                  <LoanCalculator
                    principal={principal}
                    tenureDays={tenure}
                    interestRate={interestRate}
                    startDate={startDate}
                    variant="compact"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-4 border-t border-border flex gap-3 justify-end sticky bottom-0 bg-card">
              <button onClick={() => setOpen(false)}
                className="px-4 py-2 border border-border text-muted-foreground hover:text-foreground text-xs font-bold uppercase rounded-lg transition-colors">
                Cancel
              </button>
              <button onClick={handleSubmit} disabled={isPending}
                className="flex items-center gap-2 px-5 py-2 bg-primary hover:bg-primary/90 disabled:opacity-60 text-white text-xs font-bold uppercase tracking-widest rounded-lg transition-colors">
                {isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                {isPending ? 'Saving...' : 'Add Loan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
