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
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Shield, Database, Bell, DownloadCloud, User, Cpu,
  Save, Key, Plus, Edit2, CheckCircle2, AlertTriangle,
  ChevronRight, Users, Loader2, RefreshCw, X, Mail, Globe, FileSearch,
} from 'lucide-react';
import {
  updateProfileAction,
  changePasswordAction,
  saveLoanParametersAction,
  saveAlertThresholdsAction,
  addAgentAction,
  updateAgentAction,
  saveGeneralSettingsAction,
  saveAIParserSettingsAction,
  inviteUserAction,
  updateUserRoleAction,
} from '@/lib/settings-actions';
import { AVAILABLE_AI_MODELS, type UserRow } from '@/lib/settings-constants';

// -- Types --------------------------------------------------------
interface Agent {
  id:         string;
  name:       string;
  alias:      string | null;
  route_area: string | null;
  phone:      string | null;
  is_active:  boolean;
}

type SystemSettings = Record<string, string | undefined>;

type Role = 'admin' | 'finance_manager' | 'accountant';

interface Props {
  initialSettings: SystemSettings;
  initialProfile:  { fullName: string; email: string; role: string } | null;
  agents:          Agent[];
  users:           UserRow[];
  currentUserId:   string;
  isAdmin:         boolean;
}

type TabId =
  | 'profile'
  | 'general'
  | 'loan'
  | 'alerts'
  | 'agents'
  | 'users'
  | 'ai'
  | 'export'
  | 'schedule';

// -- Shared UI bits ----------------------------------------------
const inputCls = "w-full bg-background border border-border text-foreground text-sm px-3 py-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all";

function Toast({ msg, ok }: { msg: string; ok: boolean }) {
  return (
    <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-2xl border text-sm font-medium max-w-sm transition-all
      ${ok ? 'bg-emerald-950 border-emerald-500/40 text-emerald-300' : 'bg-red-950 border-red-500/40 text-red-300'}`}>
      {ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
      {msg}
    </div>
  );
}

function Field({ label, children, help }: { label: string; children: React.ReactNode; help?: string }) {
  return (
    <div>
      <label className="block text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">{label}</label>
      {children}
      {help && <p className="text-[10px] text-muted-foreground/80 mt-1">{help}</p>}
    </div>
  );
}

function Panel({
  title, icon, children, action,
}: {
  title:    string;
  icon:     React.ReactNode;
  children: React.ReactNode;
  action?:  React.ReactNode;
}) {
  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
      <div className="px-5 py-3.5 border-b border-border bg-muted/20 flex items-center justify-between">
        <h3 className="font-bold text-xs uppercase tracking-widest text-primary flex items-center gap-2">
          {icon} {title}
        </h3>
        {action}
      </div>
      <div className="p-5 space-y-4">{children}</div>
    </div>
  );
}

function SaveButton({
  onClick, isPending, label,
}: { onClick: () => void; isPending: boolean; label: string }) {
  return (
    <div className="flex justify-end pt-2">
      <button onClick={onClick} disabled={isPending}
        className="flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary/90 disabled:opacity-60 text-white text-xs font-bold uppercase tracking-widest rounded-lg transition-colors shadow-md">
        {isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
        {label}
      </button>
    </div>
  );
}

// -- Main Component -----------------------------------------------
export default function SettingsClient({
  initialSettings, initialProfile, agents: initialAgents,
  users: initialUsers, currentUserId, isAdmin,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>('profile');
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [isPending, start] = useTransition();

  const s = initialSettings;

  // -- Profile --------------------------------------------------
  const [fullName, setFullName] = useState(initialProfile?.fullName ?? '');
  const [email, setEmail]       = useState(initialProfile?.email ?? '');
  const [newPw, setNewPw]       = useState('');
  const [confPw, setConfPw]     = useState('');

  // -- General --------------------------------------------------
  const [businessName, setBusinessName]     = useState(s.business_name    ?? 'LedgerFlow');
  const [currencySymbol, setCurrencySymbol] = useState(s.currency_symbol  ?? '?');
  const [timezone, setTimezone]             = useState(s.timezone         ?? 'Asia/Kolkata');
  const [dateFormat, setDateFormat]         = useState<'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD'>(
    (s.date_format as 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD') ?? 'DD/MM/YYYY',
  );

  // -- Loan params ----------------------------------------------
  const [interestRate, setInterestRate] = useState(s.default_interest_rate ?? '20');
  const [tenure, setTenure]             = useState(s.default_tenure_days   ?? '100');
  const [lateFee, setLateFee]           = useState(s.late_fee_pct          ?? '2');
  const [graceDays, setGraceDays]       = useState(s.grace_period_days     ?? '3');
  const [maxLoan, setMaxLoan]           = useState(s.max_loan_amount       ?? '500000');
  const [minLoan, setMinLoan]           = useState(s.min_loan_amount       ?? '5000');

  // -- Alerts ---------------------------------------------------
  const [pendingDays, setPendingDays]       = useState(s.alert_pending_days       ?? '7');
  const [largeBalance, setLargeBalance]     = useState(s.alert_large_balance      ?? '100000');
  const [sessionTimeout, setSessionTimeout] = useState(s.session_timeout_minutes  ?? '60');

  // -- AI Parser ------------------------------------------------
  const [parserMode, setParserMode] = useState<'auto' | 'ai' | 'regex'>(
    (s.parser_mode as 'auto' | 'ai' | 'regex') ?? 'auto',
  );
  const [aiModel, setAiModel] = useState(s.ai_model ?? 'google/gemini-2.0-flash-exp:free');

  // -- Agents ---------------------------------------------------
  const [agents, setAgents]           = useState<Agent[]>(initialAgents);
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [editAgent, setEditAgent]     = useState<Agent | null>(null);
  const [agentName, setAgentName]     = useState('');
  const [agentAlias, setAgentAlias]   = useState('');
  const [agentArea, setAgentArea]     = useState('');
  const [agentPhone, setAgentPhone]   = useState('');

  // -- Users ----------------------------------------------------
  const [users, setUsers]               = useState<UserRow[]>(initialUsers);
  const [showInvite, setShowInvite]     = useState(false);
  const [inviteEmail, setInviteEmail]   = useState('');
  const [inviteName, setInviteName]     = useState('');
  const [inviteRole, setInviteRole]     = useState<Role>('finance_manager');

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  }

  // -- Actions --------------------------------------------------
  function handleSaveProfile() {
    start(async () => {
      const res = await updateProfileAction({ fullName, email });
      showToast(res.success ? 'Profile updated successfully.' : (res.error ?? 'Failed'), res.success);
    });
  }

  function handleChangePassword() {
    if (!newPw) { showToast('Enter a new password.', false); return; }
    start(async () => {
      const res = await changePasswordAction({ newPassword: newPw, confirmPassword: confPw });
      if (res.success) { setNewPw(''); setConfPw(''); showToast('Password changed.', true); }
      else showToast(res.error ?? 'Failed', false);
    });
  }

  function handleSaveGeneral() {
    start(async () => {
      const res = await saveGeneralSettingsAction({
        businessName, currencySymbol, timezone, dateFormat,
      });
      showToast(res.success ? 'General settings saved.' : (res.error ?? 'Failed'), res.success);
    });
  }

  function handleSaveLoanParams() {
    start(async () => {
      const res = await saveLoanParametersAction({
        defaultInterestRate: parseFloat(interestRate),
        defaultTenureDays:   parseInt(tenure, 10),
        lateFeePercentage:   parseFloat(lateFee),
        gracePeriosDays:     parseInt(graceDays, 10),
        maxLoanAmount:       parseFloat(maxLoan),
        minLoanAmount:       parseFloat(minLoan),
      });
      showToast(res.success ? 'Loan parameters saved.' : (res.error ?? 'Failed'), res.success);
    });
  }

  function handleSaveAlerts() {
    start(async () => {
      const res = await saveAlertThresholdsAction({
        pendingDays:    parseInt(pendingDays, 10),
        largeBalance:   parseFloat(largeBalance),
        sessionTimeout: parseInt(sessionTimeout, 10),
      });
      showToast(res.success ? 'Alert thresholds saved.' : (res.error ?? 'Failed'), res.success);
    });
  }

  function handleSaveAI() {
    start(async () => {
      const res = await saveAIParserSettingsAction({ parserMode, aiModel });
      showToast(res.success ? 'AI parser settings saved.' : (res.error ?? 'Failed'), res.success);
    });
  }

  function handleAddAgent() {
    if (!agentName || !agentAlias) { showToast('Name and alias are required.', false); return; }
    start(async () => {
      const res = await addAgentAction({ name: agentName, alias: agentAlias, routeArea: agentArea, phone: agentPhone });
      if (res.success) {
        setAgents(prev => [...prev, {
          id: res.data?.agentId ?? Math.random().toString(),
          name: agentName, alias: agentAlias,
          route_area: agentArea || null,
          phone: agentPhone || null,
          is_active: true,
        }]);
        setAgentName(''); setAgentAlias(''); setAgentArea(''); setAgentPhone('');
        setShowAddAgent(false);
        showToast('Agent added successfully.', true);
      } else showToast(res.error ?? 'Failed', false);
    });
  }

  function handleUpdateAgent() {
    if (!editAgent) return;
    start(async () => {
      const res = await updateAgentAction({
        agentId:   editAgent.id,
        name:      editAgent.name,
        alias:     editAgent.alias ?? '',
        routeArea: editAgent.route_area ?? '',
        phone:     editAgent.phone ?? '',
        isActive:  editAgent.is_active,
      });
      if (res.success) {
        setAgents(prev => prev.map(a => a.id === editAgent.id ? editAgent : a));
        setEditAgent(null);
        showToast('Agent updated.', true);
      } else showToast(res.error ?? 'Failed', false);
    });
  }

  function handleInviteUser() {
    if (!inviteEmail || !inviteName) { showToast('Name and email are required.', false); return; }
    start(async () => {
      const res = await inviteUserAction({
        email: inviteEmail,
        fullName: inviteName,
        role: inviteRole,
      });
      if (res.success) {
        showToast(`Invite sent to ${inviteEmail}`, true);
        setInviteEmail(''); setInviteName(''); setInviteRole('finance_manager');
        setShowInvite(false);
      } else showToast(res.error ?? 'Failed', false);
    });
  }

  function handleChangeUserRole(u: UserRow, nextRole: Role) {
    if (u.id === currentUserId) {
      showToast('You cannot change your own role from here.', false);
      return;
    }
    if (!confirm(`Change ${u.fullName}'s role from ${u.role} to ${nextRole}?`)) return;
    start(async () => {
      const res = await updateUserRoleAction({ userId: u.id, role: nextRole });
      if (res.success) {
        setUsers(prev => prev.map(x => x.id === u.id ? { ...x, role: nextRole } : x));
        showToast('User role updated.', true);
        router.refresh();
      } else showToast(res.error ?? 'Failed', false);
    });
  }

  function handleToggleUserActive(u: UserRow) {
    if (u.id === currentUserId) {
      showToast('You cannot deactivate yourself.', false);
      return;
    }
    const next = !u.isActive;
    const verb = next ? 'activate' : 'deactivate';
    if (!confirm(`${verb[0].toUpperCase() + verb.slice(1)} ${u.fullName}?`)) return;
    start(async () => {
      const res = await updateUserRoleAction({ userId: u.id, role: u.role, isActive: next });
      if (res.success) {
        setUsers(prev => prev.map(x => x.id === u.id ? { ...x, isActive: next } : x));
        showToast(`User ${verb}d.`, true);
      } else showToast(res.error ?? 'Failed', false);
    });
  }

  // -- Tab definitions ------------------------------------------
  const tabs: Array<{ id: TabId; label: string; icon: React.ComponentType<{ size?: number }>; href?: string }> = [
    { id: 'profile', label: 'Profile & Auth',   icon: User },
    { id: 'general', label: 'General',          icon: Globe },
    { id: 'loan',    label: 'Loan Parameters',  icon: Database },
    { id: 'alerts',  label: 'Alert Thresholds', icon: Bell },
    { id: 'agents',  label: 'Manage Agents',    icon: Users },
    { id: 'users',   label: 'Users',            icon: User },
    { id: 'ai',      label: 'AI Parser',        icon: Cpu },
    { id: 'export',  label: 'Data & Export',    icon: DownloadCloud },
    { id: 'schedule', label: 'Scheduled Export', icon: Mail },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-primary">System Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Configure the LedgerFlow application.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* Left nav */}
        <nav className="md:col-span-1 space-y-1">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`w-full text-left px-4 py-3 flex items-center gap-3 text-sm font-semibold transition-all border-l-4
                ${tab === t.id
                  ? 'border-primary bg-primary/5 text-primary'
                  : 'border-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground'}`}
            >
              <t.icon size={15} />
              {t.label}
              {tab === t.id && <ChevronRight size={13} className="ml-auto" />}
            </button>
          ))}
          {/* Audit Log — separate page */}
          <Link
            href="/settings/audit"
            className="w-full text-left px-4 py-3 flex items-center gap-3 text-sm font-semibold transition-all border-l-4 border-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground"
          >
            <FileSearch size={15} />
            Audit Log
            <ChevronRight size={13} className="ml-auto opacity-50" />
          </Link>
        </nav>

        {/* Right panel */}
        <div className="md:col-span-3 space-y-5">
          {tab === 'profile' && (
            <ProfileTab
              fullName={fullName} email={email} newPw={newPw} confPw={confPw}
              role={initialProfile?.role ?? 'finance_manager'}
              isPending={isPending}
              setFullName={setFullName} setEmail={setEmail}
              setNewPw={setNewPw} setConfPw={setConfPw}
              onSaveProfile={handleSaveProfile}
              onChangePassword={handleChangePassword}
            />
          )}

          {tab === 'general' && (
            <GeneralTab
              businessName={businessName} currencySymbol={currencySymbol}
              timezone={timezone} dateFormat={dateFormat}
              setBusinessName={setBusinessName} setCurrencySymbol={setCurrencySymbol}
              setTimezone={setTimezone} setDateFormat={setDateFormat}
              isPending={isPending} onSave={handleSaveGeneral}
            />
          )}

          {tab === 'loan' && (
            <LoanParamsTab
              interestRate={interestRate} tenure={tenure}
              lateFee={lateFee} graceDays={graceDays}
              maxLoan={maxLoan} minLoan={minLoan}
              setInterestRate={setInterestRate} setTenure={setTenure}
              setLateFee={setLateFee} setGraceDays={setGraceDays}
              setMaxLoan={setMaxLoan} setMinLoan={setMinLoan}
              isPending={isPending} onSave={handleSaveLoanParams}
            />
          )}

          {tab === 'alerts' && (
            <AlertsTab
              pendingDays={pendingDays} largeBalance={largeBalance} sessionTimeout={sessionTimeout}
              setPendingDays={setPendingDays} setLargeBalance={setLargeBalance} setSessionTimeout={setSessionTimeout}
              isPending={isPending} onSave={handleSaveAlerts}
            />
          )}

          {tab === 'agents' && (
            <AgentsTab
              agents={agents}
              showAddAgent={showAddAgent} setShowAddAgent={setShowAddAgent}
              editAgent={editAgent} setEditAgent={setEditAgent}
              agentName={agentName} agentAlias={agentAlias} agentArea={agentArea} agentPhone={agentPhone}
              setAgentName={setAgentName} setAgentAlias={setAgentAlias}
              setAgentArea={setAgentArea} setAgentPhone={setAgentPhone}
              isPending={isPending}
              onAdd={handleAddAgent} onUpdate={handleUpdateAgent}
            />
          )}

          {tab === 'users' && (
            <UsersTab
              users={users} currentUserId={currentUserId} isAdmin={isAdmin}
              showInvite={showInvite} setShowInvite={setShowInvite}
              inviteEmail={inviteEmail} inviteName={inviteName} inviteRole={inviteRole}
              setInviteEmail={setInviteEmail} setInviteName={setInviteName} setInviteRole={setInviteRole}
              isPending={isPending}
              onInvite={handleInviteUser}
              onChangeRole={handleChangeUserRole}
              onToggleActive={handleToggleUserActive}
            />
          )}

          {tab === 'ai' && (
            <AIParserTab
              parserMode={parserMode} aiModel={aiModel}
              setParserMode={setParserMode} setAiModel={setAiModel}
              isPending={isPending} onSave={handleSaveAI}
            />
          )}

          {tab === 'export' && (
            <ExportTab isPending={isPending} showToast={showToast} />
          )}

          {tab === 'schedule' && (
            <ScheduledExportTab showToast={showToast} />
          )}
        </div>
      </div>

      {toast && <Toast msg={toast.msg} ok={toast.ok} />}
    </div>
  );
}

// ----------------------------------------------------------------
// TAB COMPONENTS
// ----------------------------------------------------------------

function ProfileTab({
  fullName, email, newPw, confPw, role, isPending,
  setFullName, setEmail, setNewPw, setConfPw,
  onSaveProfile, onChangePassword,
}: {
  fullName: string; email: string; newPw: string; confPw: string; role: string;
  isPending: boolean;
  setFullName: (v: string) => void; setEmail: (v: string) => void;
  setNewPw: (v: string) => void; setConfPw: (v: string) => void;
  onSaveProfile: () => void; onChangePassword: () => void;
}) {
  return (
    <>
      <Panel title="Your Profile" icon={<User size={14} />}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Full Name">
            <input className={inputCls} value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Finance Manager" />
          </Field>
          <Field label="Email Address">
            <input className={inputCls} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="manager@company.com" />
          </Field>
          <Field label="Role">
            <input className={inputCls} value={role} readOnly disabled />
          </Field>
        </div>
        <SaveButton onClick={onSaveProfile} isPending={isPending} label="Save Profile" />
      </Panel>

      <Panel title="Change Password" icon={<Key size={14} />}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="New Password">
            <input className={inputCls} type="password" value={newPw} onChange={e => setNewPw(e.target.value)} placeholder="••••••••" />
          </Field>
          <Field label="Confirm Password">
            <input className={inputCls} type="password" value={confPw} onChange={e => setConfPw(e.target.value)} placeholder="••••••••" />
          </Field>
        </div>
        <div className="mt-1 p-3 bg-amber-500/5 border border-amber-500/20 rounded-lg text-xs text-amber-400">
          <Shield size={12} className="inline mr-1" /> Password must be at least 8 characters.
        </div>
        <SaveButton onClick={onChangePassword} isPending={isPending} label="Update Password" />
      </Panel>
    </>
  );
}

function GeneralTab({
  businessName, currencySymbol, timezone, dateFormat,
  setBusinessName, setCurrencySymbol, setTimezone, setDateFormat,
  isPending, onSave,
}: {
  businessName: string; currencySymbol: string; timezone: string;
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  setBusinessName: (v: string) => void; setCurrencySymbol: (v: string) => void;
  setTimezone: (v: string) => void;
  setDateFormat: (v: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD') => void;
  isPending: boolean; onSave: () => void;
}) {
  const timezones = [
    'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Bangkok',
    'UTC', 'Europe/London', 'America/New_York',
  ];
  return (
    <Panel title="General Settings" icon={<Globe size={14} />}>
      <p className="text-xs text-muted-foreground -mt-2 mb-4">Applied across reports, exports, and UI formatting.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Business Name" help="Shown in report headers and PDF exports.">
          <input className={inputCls} value={businessName} onChange={e => setBusinessName(e.target.value)} />
        </Field>
        <Field label="Currency Symbol" help="Displayed before monetary values (?, $, €, etc.).">
          <input className={inputCls} value={currencySymbol} onChange={e => setCurrencySymbol(e.target.value)} maxLength={5} />
        </Field>
        <Field label="Timezone" help="Used when recording collection timestamps.">
          <select className={inputCls} value={timezone} onChange={e => setTimezone(e.target.value)}>
            {timezones.map(tz => <option key={tz} value={tz}>{tz}</option>)}
          </select>
        </Field>
        <Field label="Date Format">
          <select className={inputCls} value={dateFormat} onChange={e => setDateFormat(e.target.value as typeof dateFormat)}>
            <option value="DD/MM/YYYY">DD/MM/YYYY (02/05/2026)</option>
            <option value="MM/DD/YYYY">MM/DD/YYYY (05/02/2026)</option>
            <option value="YYYY-MM-DD">YYYY-MM-DD (2026-05-02)</option>
          </select>
        </Field>
      </div>
      <SaveButton onClick={onSave} isPending={isPending} label="Save General Settings" />
    </Panel>
  );
}

function LoanParamsTab({
  interestRate, tenure, lateFee, graceDays, maxLoan, minLoan,
  setInterestRate, setTenure, setLateFee, setGraceDays, setMaxLoan, setMinLoan,
  isPending, onSave,
}: {
  interestRate: string; tenure: string; lateFee: string; graceDays: string;
  maxLoan: string; minLoan: string;
  setInterestRate: (v: string) => void; setTenure: (v: string) => void;
  setLateFee: (v: string) => void; setGraceDays: (v: string) => void;
  setMaxLoan: (v: string) => void; setMinLoan: (v: string) => void;
  isPending: boolean; onSave: () => void;
}) {
  return (
    <Panel title="Default Loan Parameters" icon={<Database size={14} />}>
      <p className="text-xs text-muted-foreground -mt-2 mb-4">These defaults are pre-filled when creating new loans. Each loan can override them.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Interest Rate (% per annum)">
          <input className={inputCls} type="number" value={interestRate} onChange={e => setInterestRate(e.target.value)} min="0" max="100" step="0.5" />
        </Field>
        <Field label="Default Tenure (days)">
          <input className={inputCls} type="number" value={tenure} onChange={e => setTenure(e.target.value)} min="1" />
        </Field>
        <Field label="Late Fee (% of installment)">
          <input className={inputCls} type="number" value={lateFee} onChange={e => setLateFee(e.target.value)} min="0" step="0.1" />
        </Field>
        <Field label="Grace Period (days)">
          <input className={inputCls} type="number" value={graceDays} onChange={e => setGraceDays(e.target.value)} min="0" />
        </Field>
        <Field label="Maximum Loan Amount (?)">
          <input className={inputCls} type="number" value={maxLoan} onChange={e => setMaxLoan(e.target.value)} min="0" step="1000" />
        </Field>
        <Field label="Minimum Loan Amount (?)">
          <input className={inputCls} type="number" value={minLoan} onChange={e => setMinLoan(e.target.value)} min="0" step="500" />
        </Field>
      </div>
      <SaveButton onClick={onSave} isPending={isPending} label="Save Loan Parameters" />
    </Panel>
  );
}

function AlertsTab({
  pendingDays, largeBalance, sessionTimeout,
  setPendingDays, setLargeBalance, setSessionTimeout,
  isPending, onSave,
}: {
  pendingDays: string; largeBalance: string; sessionTimeout: string;
  setPendingDays: (v: string) => void; setLargeBalance: (v: string) => void;
  setSessionTimeout: (v: string) => void;
  isPending: boolean; onSave: () => void;
}) {
  return (
    <Panel title="Alert Thresholds" icon={<Bell size={14} />}>
      <p className="text-xs text-muted-foreground -mt-2 mb-4">Configure when the system generates automatic alerts on the dashboard.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Pending Alert After (days)" help="Alert when a borrower has been pending for this many consecutive days.">
          <input className={inputCls} type="number" value={pendingDays} onChange={e => setPendingDays(e.target.value)} min="1" />
        </Field>
        <Field label="Large Balance Alert (?)" help="Alert when any loan balance exceeds this amount.">
          <input className={inputCls} type="number" value={largeBalance} onChange={e => setLargeBalance(e.target.value)} min="0" step="10000" />
        </Field>
        <Field label="Session Timeout (minutes)">
          <select className={inputCls} value={sessionTimeout} onChange={e => setSessionTimeout(e.target.value)}>
            <option value="15">15 Minutes</option>
            <option value="30">30 Minutes</option>
            <option value="60">1 Hour</option>
            <option value="120">2 Hours</option>
            <option value="480">8 Hours</option>
            <option value="1440">Never (24h)</option>
          </select>
        </Field>
      </div>
      <SaveButton onClick={onSave} isPending={isPending} label="Save Alert Settings" />
    </Panel>
  );
}

function AgentsTab({
  agents,
  showAddAgent, setShowAddAgent,
  editAgent, setEditAgent,
  agentName, agentAlias, agentArea, agentPhone,
  setAgentName, setAgentAlias, setAgentArea, setAgentPhone,
  isPending, onAdd, onUpdate,
}: {
  agents: Agent[];
  showAddAgent: boolean; setShowAddAgent: (v: boolean) => void;
  editAgent: Agent | null; setEditAgent: (v: Agent | null) => void;
  agentName: string; agentAlias: string; agentArea: string; agentPhone: string;
  setAgentName: (v: string) => void; setAgentAlias: (v: string) => void;
  setAgentArea: (v: string) => void; setAgentPhone: (v: string) => void;
  isPending: boolean;
  onAdd: () => void; onUpdate: () => void;
}) {
  return (
    <Panel title="Collection Agents" icon={<Users size={14} />}
      action={
        <button onClick={() => { setShowAddAgent(!showAddAgent); setEditAgent(null); }}
          className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 bg-primary/10 border border-primary/20 text-primary hover:bg-primary hover:text-white rounded-lg transition-colors">
          <Plus size={12} /> Add Agent
        </button>
      }>
      {showAddAgent && (
        <div className="bg-muted/30 border border-border rounded-xl p-4 mb-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">New Agent</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Full Name"><input className={inputCls} value={agentName} onChange={e => setAgentName(e.target.value)} placeholder="e.g. Manu" /></Field>
            <Field label="Alias (WhatsApp header)"><input className={inputCls} value={agentAlias} onChange={e => setAgentAlias(e.target.value)} placeholder="e.g. Manu" /></Field>
            <Field label="Route Area"><input className={inputCls} value={agentArea} onChange={e => setAgentArea(e.target.value)} placeholder="e.g. Cherthala North" /></Field>
            <Field label="Phone"><input className={inputCls} value={agentPhone} onChange={e => setAgentPhone(e.target.value)} placeholder="+91 98..." /></Field>
          </div>
          <div className="flex gap-2">
            <button onClick={onAdd} disabled={isPending}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-xs font-bold uppercase tracking-widest rounded-lg disabled:opacity-50 transition-colors">
              {isPending ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Agent
            </button>
            <button onClick={() => setShowAddAgent(false)} className="px-4 py-2 border border-border text-muted-foreground text-xs font-bold uppercase tracking-widest rounded-lg hover:text-foreground transition-colors">
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      <div className="divide-y divide-border">
        {agents.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center italic">No agents found. Add one above.</p>
        )}
        {agents.map(agent => (
          <div key={agent.id}>
            {editAgent?.id === agent.id ? (
              <div className="py-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Full Name"><input className={inputCls} value={editAgent.name} onChange={e => setEditAgent({ ...editAgent, name: e.target.value })} /></Field>
                  <Field label="Alias"><input className={inputCls} value={editAgent.alias ?? ''} onChange={e => setEditAgent({ ...editAgent, alias: e.target.value })} /></Field>
                  <Field label="Route Area"><input className={inputCls} value={editAgent.route_area ?? ''} onChange={e => setEditAgent({ ...editAgent, route_area: e.target.value })} /></Field>
                  <Field label="Phone"><input className={inputCls} value={editAgent.phone ?? ''} onChange={e => setEditAgent({ ...editAgent, phone: e.target.value })} /></Field>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={editAgent.is_active}
                      onChange={e => setEditAgent({ ...editAgent, is_active: e.target.checked })}
                      className="w-4 h-4 rounded border-border" />
                    <span className="text-muted-foreground text-xs font-medium">Active</span>
                  </label>
                  <button onClick={onUpdate} disabled={isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white text-[11px] font-bold uppercase rounded-lg disabled:opacity-50">
                    {isPending ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Save
                  </button>
                  <button onClick={() => setEditAgent(null)} className="px-3 py-1.5 border border-border text-muted-foreground text-[11px] font-bold uppercase rounded-lg">Cancel</button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black
                    ${agent.is_active ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                    {agent.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-foreground">{agent.name}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {agent.alias && <span className="font-mono mr-2">@{agent.alias}</span>}
                      {agent.route_area && <span>{agent.route_area}</span>}
                      {agent.phone && <span className="ml-2 text-muted-foreground/60">{agent.phone}</span>}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase border
                    ${agent.is_active ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' : 'text-muted-foreground border-border bg-muted'}`}>
                    {agent.is_active ? 'Active' : 'Inactive'}
                  </span>
                  <button onClick={() => { setEditAgent(agent); setShowAddAgent(false); }}
                    className="p-1.5 hover:bg-muted rounded-lg transition-colors text-muted-foreground hover:text-foreground">
                    <Edit2 size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}

function UsersTab({
  users, currentUserId, isAdmin,
  showInvite, setShowInvite,
  inviteEmail, inviteName, inviteRole,
  setInviteEmail, setInviteName, setInviteRole,
  isPending, onInvite, onChangeRole, onToggleActive,
}: {
  users: UserRow[]; currentUserId: string; isAdmin: boolean;
  showInvite: boolean; setShowInvite: (v: boolean) => void;
  inviteEmail: string; inviteName: string; inviteRole: Role;
  setInviteEmail: (v: string) => void; setInviteName: (v: string) => void;
  setInviteRole: (v: Role) => void;
  isPending: boolean;
  onInvite: () => void;
  onChangeRole: (u: UserRow, r: Role) => void;
  onToggleActive: (u: UserRow) => void;
}) {
  return (
    <Panel title="Users & Access" icon={<User size={14} />}
      action={isAdmin ? (
        <button onClick={() => setShowInvite(!showInvite)}
          className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 bg-primary/10 border border-primary/20 text-primary hover:bg-primary hover:text-white rounded-lg transition-colors">
          <Mail size={12} /> Invite User
        </button>
      ) : null}>
      {!isAdmin && (
        <div className="bg-amber-500/5 border border-amber-500/20 rounded-lg p-3 text-xs text-amber-400 mb-3">
          <Shield size={12} className="inline mr-1" />
          Only admins can invite new users or change roles. You can still view the list.
        </div>
      )}

      {showInvite && isAdmin && (
        <div className="bg-muted/30 border border-border rounded-xl p-4 mb-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">Invite New User</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Full Name">
              <input className={inputCls} value={inviteName} onChange={e => setInviteName(e.target.value)} placeholder="Priya Kumar" />
            </Field>
            <Field label="Email" help="A magic-link sign-in email will be sent.">
              <input className={inputCls} type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="user@example.com" />
            </Field>
            <Field label="Role">
              <select className={inputCls} value={inviteRole} onChange={e => setInviteRole(e.target.value as Role)}>
                <option value="finance_manager">Finance Manager</option>
                <option value="accountant">Accountant</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
          </div>
          <div className="flex gap-2">
            <button onClick={onInvite} disabled={isPending}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white text-xs font-bold uppercase tracking-widest rounded-lg disabled:opacity-50 transition-colors">
              {isPending ? <Loader2 size={13} className="animate-spin" /> : <Mail size={13} />} Send Invite
            </button>
            <button onClick={() => setShowInvite(false)}
              className="px-4 py-2 border border-border text-muted-foreground text-xs font-bold uppercase tracking-widest rounded-lg hover:text-foreground transition-colors">
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      <div className="divide-y divide-border">
        {users.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center italic">No users yet.</p>
        ) : users.map(u => (
          <div key={u.id} className="flex items-center justify-between py-3 gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center text-xs font-black shrink-0">
                {u.fullName.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground truncate">
                  {u.fullName}
                  {u.id === currentUserId && <span className="text-[10px] text-muted-foreground ml-2">(you)</span>}
                </p>
                <p className="text-[10px] text-muted-foreground font-mono">
                  Joined {new Date(u.createdAt).toLocaleDateString('en-IN')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isAdmin && u.id !== currentUserId ? (
                <select
                  value={u.role}
                  onChange={e => onChangeRole(u, e.target.value as Role)}
                  disabled={isPending}
                  className="text-[10px] bg-muted border border-border rounded-sm px-2 py-1 font-bold uppercase"
                >
                  <option value="finance_manager">Finance Manager</option>
                  <option value="accountant">Accountant</option>
                  <option value="admin">Admin</option>
                </select>
              ) : (
                <span className="text-[10px] bg-muted text-muted-foreground border border-border rounded-sm px-2 py-1 font-bold uppercase">
                  {u.role.replace('_', ' ')}
                </span>
              )}
              <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase border
                ${u.isActive ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' : 'text-muted-foreground border-border bg-muted'}`}>
                {u.isActive ? 'Active' : 'Inactive'}
              </span>
              {isAdmin && u.id !== currentUserId && (
                <button
                  onClick={() => onToggleActive(u)}
                  disabled={isPending}
                  className="p-1.5 hover:bg-muted rounded-lg transition-colors text-muted-foreground hover:text-foreground"
                  title={u.isActive ? 'Deactivate' : 'Activate'}
                >
                  {u.isActive ? <X size={13} /> : <CheckCircle2 size={13} />}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function AIParserTab({
  parserMode, aiModel,
  setParserMode, setAiModel,
  isPending, onSave,
}: {
  parserMode: 'auto' | 'ai' | 'regex'; aiModel: string;
  setParserMode: (v: 'auto' | 'ai' | 'regex') => void;
  setAiModel: (v: string) => void;
  isPending: boolean; onSave: () => void;
}) {
  const modes = [
    { id: 'auto'  as const, label: 'Auto',  desc: 'Try AI first, fall back to regex on failure. (Recommended)' },
    { id: 'ai'    as const, label: 'AI only', desc: 'Always use AI. Import fails if AI is unreachable.' },
    { id: 'regex' as const, label: 'Regex only', desc: 'Deterministic parser. No network calls. Fastest and free.' },
  ];
  return (
    <Panel title="AI Parser Settings" icon={<Cpu size={14} />}>
      <p className="text-xs text-muted-foreground -mt-2 mb-4">
        Controls how the WhatsApp message is parsed on the Import page.
      </p>

      <div>
        <label className="block text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-2">Parser Mode</label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {modes.map(m => (
            <button
              key={m.id}
              type="button"
              onClick={() => setParserMode(m.id)}
              className={`text-left bg-card border rounded-lg p-3 transition-all ${
                parserMode === m.id ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:border-primary/50'
              }`}
            >
              <p className="text-sm font-bold text-foreground">{m.label}</p>
              <p className="text-[10px] text-muted-foreground mt-1">{m.desc}</p>
            </button>
          ))}
        </div>
      </div>

      <div className={parserMode === 'regex' ? 'opacity-40 pointer-events-none' : ''}>
        <Field label="AI Model (OpenRouter)" help="Used when parser mode is Auto or AI only.">
          <select className={inputCls} value={aiModel} onChange={e => setAiModel(e.target.value)} disabled={parserMode === 'regex'}>
            {AVAILABLE_AI_MODELS.map(m => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        </Field>
      </div>

      <div className="p-3 bg-blue-500/5 border border-blue-500/20 rounded-lg text-xs text-blue-300 flex items-start gap-2">
        <Cpu size={13} className="shrink-0 mt-0.5" />
        <span>
          Regardless of mode, the parser runs a deterministic safety pass that re-checks
          <code className="bg-blue-500/10 px-1 rounded mx-1">(rs.X,XXX)</code>
          annotations and pending emojis on every line, so the AI&apos;s output always matches
          the documented rules.
        </span>
      </div>

      <SaveButton onClick={onSave} isPending={isPending} label="Save AI Settings" />
    </Panel>
  );
}

function ExportTab({
  isPending: _parentPending,
  showToast,
}: {
  isPending: boolean;
  showToast: (msg: string, ok: boolean) => void;
}) {
  // Silence unused warning — we keep the prop for consistency with other tabs
  void _parentPending;

  const [busy, setBusy]           = useState<string | null>(null);
  const [healthIssues, setHealthIssues] = useState<string[] | null>(null);
  const [healthCounts, setHealthCounts] = useState<Record<string, number> | null>(null);

  async function handleFullBackup() {
    setBusy('backup');
    try {
      const { getFullBackupAction } = await import('@/lib/export-actions');
      const { downloadBlob, todayStamp } = await import('@/lib/download-helpers');
      const res = await getFullBackupAction();
      if (!res.success || !res.data) {
        showToast(res.error ?? 'Backup failed.', false);
        return;
      }
      const json = JSON.stringify(res.data, null, 2);
      downloadBlob(json, `ledgerflow-backup-${todayStamp()}.json`, 'application/json');
      const { stats } = res.data;
      showToast(`Backup downloaded (${stats.borrowers} borrowers, ${stats.loans} loans, ${stats.collections} collections).`, true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup failed.', false);
    } finally {
      setBusy(null);
    }
  }

  async function handleDailyReportsExport() {
    setBusy('reports');
    try {
      const { getDailyReportsExportAction } = await import('@/lib/export-actions');
      const { downloadGroupedExcel } = await import('@/lib/excel-helpers');
      const { todayStamp } = await import('@/lib/download-helpers');
      const res = await getDailyReportsExportAction();
      if (!res.success || !res.data) {
        showToast(res.error ?? 'Export failed.', false);
        return;
      }
      if (res.data.length === 0) {
        showToast('No daily reports to export yet.', false);
        return;
      }
      await downloadGroupedExcel(
        res.data,
        [
          { key: 'date',           label: 'Date',           width: 12 },
          { key: 'agentAlias',     label: 'Alias',          width: 12 },
          { key: 'totalCollected', label: 'Total Collected', width: 15, format: 'currency' },
          { key: 'cashTotal',      label: 'Cash',           width: 12, format: 'currency' },
          { key: 'gpayTotal',      label: 'GPay',           width: 12, format: 'currency' },
          { key: 'fuelExpense',    label: 'Fuel',           width: 10, format: 'currency' },
          { key: 'netCash',        label: 'Net Cash',       width: 12, format: 'currency' },
          { key: 'totalBorrowers', label: 'Borrowers',      width: 10, format: 'number' },
          { key: 'collectedCount', label: 'Collected',      width: 10, format: 'number' },
          { key: 'pendingCount',   label: 'Pending',        width: 10, format: 'number' },
          { key: 'committedAt',    label: 'Committed At',   width: 20 },
        ],
        'agentName',
        `ledgerflow-daily-reports-${todayStamp()}.xlsx`,
        {
          title: 'LedgerFlow — Daily Reports Export',
          subtotalKeys: ['totalCollected', 'cashTotal', 'gpayTotal', 'fuelExpense', 'netCash', 'collectedCount', 'pendingCount'],
          summaryData: [
            ['Total Reports', res.data.length],
            ['Total Collected', res.data.reduce((s, r) => s + r.totalCollected, 0)],
            ['Total Cash', res.data.reduce((s, r) => s + r.cashTotal, 0)],
            ['Total GPay', res.data.reduce((s, r) => s + r.gpayTotal, 0)],
          ],
        },
      );
      showToast(`Exported ${res.data.length} daily reports as Excel.`, true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', false);
    } finally {
      setBusy(null);
    }
  }

  async function handleBorrowerExport() {
    setBusy('borrowers');
    try {
      const { getBorrowersExportAction } = await import('@/lib/export-actions');
      const { downloadGroupedExcel } = await import('@/lib/excel-helpers');
      const { todayStamp } = await import('@/lib/download-helpers');
      const res = await getBorrowersExportAction();
      if (!res.success || !res.data) {
        showToast(res.error ?? 'Export failed.', false);
        return;
      }
      if (res.data.length === 0) {
        showToast('No borrowers to export.', false);
        return;
      }
      await downloadGroupedExcel(
        res.data,
        [
          { key: 'name',             label: 'Name',            width: 25 },
          { key: 'phone',            label: 'Phone',           width: 14 },
          { key: 'address',          label: 'Address',         width: 20 },
          { key: 'activeLoans',      label: 'Active Loans',    width: 12, format: 'number' },
          { key: 'activeRoutes',     label: 'Active Routes',   width: 14 },
          { key: 'totalOutstanding', label: 'Outstanding (?)', width: 16, format: 'currency' },
          { key: 'aliases',          label: 'Aliases',         width: 20 },
          { key: 'createdAt',        label: 'Created At',      width: 20 },
        ],
        'agentName',
        `ledgerflow-borrowers-${todayStamp()}.xlsx`,
        {
          title: 'LedgerFlow — Borrowers Export',
          subtotalKeys: ['activeLoans', 'totalOutstanding'],
          summaryData: [
            ['Total Borrowers', res.data.length],
            ['Total Outstanding', res.data.reduce((s, r) => s + r.totalOutstanding, 0)],
          ],
        },
      );
      showToast(`Exported ${res.data.length} borrowers as Excel.`, true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', false);
    } finally {
      setBusy(null);
    }
  }

  async function handleAlertsExport() {
    setBusy('alerts');
    try {
      const { getAlertsExportAction } = await import('@/lib/export-actions');
      const { downloadGroupedExcel } = await import('@/lib/excel-helpers');
      const { todayStamp } = await import('@/lib/download-helpers');
      const res = await getAlertsExportAction(true);
      if (!res.success || !res.data) {
        showToast(res.error ?? 'Export failed.', false);
        return;
      }
      if (res.data.length === 0) {
        showToast('No alerts to export.', false);
        return;
      }
      await downloadGroupedExcel(
        res.data,
        [
          { key: 'createdAt',    label: 'Created At',  width: 20 },
          { key: 'type',         label: 'Type',        width: 14 },
          { key: 'severity',     label: 'Severity',    width: 10 },
          { key: 'message',      label: 'Message',     width: 40 },
          { key: 'borrowerName', label: 'Borrower',    width: 20 },
          { key: 'loanRoute',    label: 'Loan Route',  width: 10 },
          { key: 'isResolved',   label: 'Resolved',    width: 10 },
          { key: 'resolvedAt',   label: 'Resolved At', width: 20 },
        ],
        'agentName',
        `ledgerflow-alerts-${todayStamp()}.xlsx`,
        { title: 'LedgerFlow — Alerts Export' },
      );
      showToast(`Exported ${res.data.length} alerts as Excel.`, true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', false);
    } finally {
      setBusy(null);
    }
  }

  async function handleHealthCheck() {
    setBusy('health');
    setHealthIssues(null);
    setHealthCounts(null);
    try {
      const { runHealthCheckAction } = await import('@/lib/export-actions');
      const res = await runHealthCheckAction();
      if (!res.success || !res.data) {
        showToast(res.error ?? 'Health check failed.', false);
        return;
      }
      setHealthCounts(res.data.counts);
      setHealthIssues(res.data.issues);
      if (res.data.ok) {
        showToast(`? All ${Object.keys(res.data.counts).length} tables reachable.`, true);
      } else {
        showToast(`Found ${res.data.issues.length} issue(s). See panel below.`, false);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Health check failed.', false);
    } finally {
      setBusy(null);
    }
  }

  const cards = [
    {
      key:  'backup',
      title: 'Full Database Backup',
      description: 'All borrowers, loans, collections, and audit logs in JSON format.',
      icon: <Database size={16} />,
      onClick: handleFullBackup,
    },
    {
      key:  'reports',
      title: 'Daily Reports (CSV)',
      description: 'All committed daily collection reports in spreadsheet format.',
      icon: <DownloadCloud size={16} />,
      onClick: handleDailyReportsExport,
    },
    {
      key:  'borrowers',
      title: 'Borrower List (CSV)',
      description: 'All active borrowers with loan summaries and aliases.',
      icon: <Users size={16} />,
      onClick: handleBorrowerExport,
    },
    {
      key:  'alerts',
      title: 'Pending Alerts Log',
      description: 'All alerts (resolved + unresolved) for audit purposes.',
      icon: <Bell size={16} />,
      onClick: handleAlertsExport,
    },
  ];

  return (
    <>
      <Panel title="Data Backup & Export" icon={<DownloadCloud size={14} />}>
        <div className="bg-destructive/5 border border-destructive/20 rounded-lg p-4 mb-5">
          <p className="text-xs text-destructive font-bold flex items-start gap-2">
            <Shield size={13} className="shrink-0 mt-0.5" />
            Warning: Exported files contain PII. Store securely and restrict access.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {cards.map(card => (
            <ExportCard
              key={card.key}
              title={card.title}
              description={card.description}
              icon={card.icon}
              onClick={card.onClick}
              isPending={busy === card.key}
              busy={busy !== null && busy !== card.key}
            />
          ))}
        </div>
      </Panel>

      <Panel title="Database Health" icon={<RefreshCw size={14} />}>
        <p className="text-xs text-muted-foreground mb-4">
          Runs a SELECT against every table and reports row counts + any errors.
        </p>
        <button
          onClick={handleHealthCheck}
          disabled={busy !== null}
          className="flex items-center gap-2 px-4 py-2.5 border border-border text-muted-foreground hover:text-foreground hover:border-foreground/40 text-xs font-bold uppercase tracking-widest rounded-lg transition-colors disabled:opacity-60"
        >
          {busy === 'health' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          {busy === 'health' ? 'Checking…' : 'Run Health Check'}
        </button>

        {healthCounts && (
          <div className="mt-5 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {Object.entries(healthCounts).map(([table, count]) => (
                <div key={table} className="bg-muted/20 border border-border rounded-sm p-2">
                  <p className="text-[9px] uppercase tracking-widest text-muted-foreground">{table}</p>
                  <p className="text-sm font-mono font-bold tabular-nums">{count.toLocaleString('en-IN')}</p>
                </div>
              ))}
            </div>
            {healthIssues && healthIssues.length > 0 && (
              <div className="bg-amber-500/5 border border-amber-500/30 rounded-sm p-3">
                <p className="text-xs font-bold text-amber-400 mb-2 flex items-center gap-1.5">
                  <AlertTriangle size={12} /> Issues found ({healthIssues.length})
                </p>
                <ul className="space-y-1 list-disc pl-4">
                  {healthIssues.map((issue, i) => (
                    <li key={i} className="text-[11px] text-amber-300/80">{issue}</li>
                  ))}
                </ul>
              </div>
            )}
            {healthIssues && healthIssues.length === 0 && (
              <div className="bg-emerald-500/5 border border-emerald-500/30 rounded-sm p-3">
                <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 size={12} /> All tables reachable · no issues found
                </p>
              </div>
            )}
          </div>
        )}
      </Panel>
    </>
  );
}
function ExportCard({
  title, description, icon, onClick, isPending, busy,
}: {
  title: string; description: string; icon: React.ReactNode;
  onClick: () => void; isPending: boolean; busy?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={isPending || busy}
      className="text-left bg-muted/30 border border-border rounded-xl p-4 hover:border-primary/40 hover:bg-primary/5 transition-all group disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:border-border disabled:hover:bg-muted/30"
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-white transition-colors">
          {isPending ? <Loader2 size={14} className="animate-spin" /> : icon}
        </div>
        <div className="flex-1">
          <p className="text-sm font-bold text-foreground">{title}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">{description}</p>
          {isPending && (
            <p className="text-[10px] text-primary mt-1 font-bold uppercase tracking-widest">Preparing…</p>
          )}
        </div>
      </div>
    </button>
  );
}

function ScheduledExportTab({ showToast }: { showToast: (msg: string, ok: boolean) => void }) {
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState(false);
  const [enabled, setEnabled]     = useState(false);
  const [email, setEmail]         = useState('');
  const [time, setTime]           = useState('07:00');
  const [daily, setDaily]         = useState(true);
  const [monthly, setMonthly]     = useState(true);
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [lastStatus, setLastStatus] = useState<string | null>(null);
  const [lastError,  setLastError]  = useState<string | null>(null);

  // Load current settings on mount
  useEffect(() => {
    (async () => {
      try {
        const { getScheduledExportSettingsAction } = await import('@/lib/settings-actions');
        const res = await getScheduledExportSettingsAction();
        if (res.success && res.data) {
          setEnabled(res.data.enabled);
          setEmail(res.data.recipientEmail);
          setTime(res.data.scheduleTime);
          setDaily(res.data.includeDaily);
          setMonthly(res.data.includeMonthly);
          setLastSentAt(res.data.lastSentAt);
          setLastStatus(res.data.lastStatus);
          setLastError(res.data.lastError);
        }
      } catch { /* ignore */ }
      setLoading(false);
    })();
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const { saveScheduledExportSettingsAction } = await import('@/lib/settings-actions');
      const res = await saveScheduledExportSettingsAction({
        enabled,
        recipientEmail: email,
        scheduleTime:   time,
        includeDaily:   daily,
        includeMonthly: monthly,
      });
      showToast(res.success ? 'Scheduled export settings saved.' : (res.error ?? 'Failed'), res.success);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save.', false);
    } finally {
      setSaving(false);
    }
  }

  async function handleTestNow() {
    setSaving(true);
    try {
      const { triggerScheduledExportAction, getScheduledExportSettingsAction } = await import('@/lib/settings-actions');
      const res = await triggerScheduledExportAction();
      if (res.success && res.data) {
        showToast(res.data.message ?? 'Test email sent.', true);
      } else {
        showToast(res.error ?? 'Test failed.', false);
      }
      // Refresh last-sent status
      const refresh = await getScheduledExportSettingsAction();
      if (refresh.success && refresh.data) {
        setLastSentAt(refresh.data.lastSentAt);
        setLastStatus(refresh.data.lastStatus);
        setLastError(refresh.data.lastError);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Test failed.', false);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Panel title="Scheduled Daily Export" icon={<Mail size={14} />}>
        <p className="text-sm text-muted-foreground">Loading settings…</p>
      </Panel>
    );
  }

  return (
    <Panel title="Scheduled Daily Export" icon={<Mail size={14} />}>
      <p className="text-xs text-muted-foreground -mt-2 mb-4">
        Automatically email the daily collection report (.xlsx) to the finance manager every morning.
        Requires <code className="bg-muted px-1 rounded text-[10px]">RESEND_API_KEY</code> and{' '}
        <code className="bg-muted px-1 rounded text-[10px]">CRON_SECRET</code> environment variables.
      </p>

      {/* Last-sent status */}
      {lastSentAt && (
        <div className={`mb-4 px-3 py-2 rounded-sm border text-xs flex items-start gap-2 ${
          lastStatus === 'sent'    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' :
          lastStatus === 'skipped' ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'       :
          lastStatus === 'error'   ? 'bg-destructive/10 border-destructive/30 text-destructive' :
                                     'bg-muted border-border text-muted-foreground'
        }`}>
          <span className="font-bold uppercase tracking-widest">{lastStatus ?? 'Last run'}</span>
          <span>·</span>
          <span>{new Date(lastSentAt).toLocaleString('en-IN')}</span>
          {lastError && <span className="opacity-80 truncate">— {lastError}</span>}
        </div>
      )}

      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <div
              onClick={() => setEnabled(!enabled)}
              className={`w-10 h-5 rounded-full transition-colors cursor-pointer relative ${enabled ? 'bg-emerald-600' : 'bg-muted'}`}
            >
              <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${enabled ? 'left-5' : 'left-0.5'}`} />
            </div>
            <span className="text-sm font-semibold text-foreground">{enabled ? 'Enabled' : 'Disabled'}</span>
          </label>
        </div>

        <div className={enabled ? '' : 'opacity-40 pointer-events-none'}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">Recipient Email</label>
              <input
                className={inputCls}
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="manager@company.com"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-widest text-muted-foreground mb-1.5">Send Time (IST)</label>
              <input
                className={inputCls}
                type="time"
                value={time}
                onChange={e => setTime(e.target.value)}
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                Vercel Cron currently runs at 7:00 AM IST (1:30 AM UTC). To change the time, edit{' '}
                <code className="bg-muted px-1 rounded text-[9px]">vercel.json</code> and redeploy.
              </p>
            </div>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={daily} onChange={e => setDaily(e.target.checked)} className="accent-primary" />
                <span className="text-muted-foreground text-xs font-medium">Include Daily Report</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={monthly} onChange={e => setMonthly(e.target.checked)} className="accent-primary" />
                <span className="text-muted-foreground text-xs font-medium">Include Monthly (1st of month)</span>
              </label>
            </div>
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary/90 disabled:opacity-60 text-white text-xs font-bold uppercase tracking-widest rounded-lg transition-colors"
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            Save Settings
          </button>
          {enabled && (
            <button
              onClick={handleTestNow}
              disabled={saving || !email}
              className="flex items-center gap-2 px-4 py-2.5 border border-border text-muted-foreground hover:text-primary hover:border-primary text-xs font-bold uppercase tracking-widest rounded-lg transition-colors disabled:opacity-50"
            >
              <Mail size={13} /> Send Test Now
            </button>
          )}
        </div>
      </div>
    </Panel>
  );
}

