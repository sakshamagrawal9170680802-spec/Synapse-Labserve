import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  Eye,
  EyeOff,
  GitBranch,
  Lock,
  ShieldCheck,
  Terminal,
  UserCheck,
} from 'lucide-react';
import { ApiError, labserveApi } from '../api/client';
import type { AccountType, AuthSession } from '../types/api';

interface LoginPortalProps {
  onLoginSuccess: (session: AuthSession) => void;
  backendHealthy: boolean;
}

const DEMO_OPERATOR_IDS = [
  { id: 'OP-101', label: 'Rohan Verma', clearance: 'L1' },
  { id: 'OP-202', label: 'Meera Nair', clearance: 'L3' },
  { id: 'OP-900', label: 'Chief Viktor Vance', clearance: 'L5' },
];

export function LoginPortal({ onLoginSuccess, backendHealthy }: LoginPortalProps) {
  const [accountType, setAccountType] = useState<AccountType>('operator');
  const [username, setUsername] = useState('OP-202');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchRole = (role: AccountType) => {
    setAccountType(role);
    setError(null);
    setUsername(role === 'operator' ? 'OP-202' : '');
    setPassword('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError('Enter both credentials to authenticate with LabServe.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await labserveApi.login({
        account_type: accountType,
        username: username.trim(),
        password,
      });
      onLoginSuccess(session);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach the LabServe backend on port 8000.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:py-12">
      {/* Left Column: System Overview */}
      <section className="flex flex-col justify-between gap-6 lg:col-span-7">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-300">
            <Terminal className="h-3.5 w-3.5" />
            <span>Autonomous Foundry Control • Law-Enforced MCP</span>
          </div>

          <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
            Precision AI Operations for{' '}
            <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-indigo-400 bg-clip-text text-transparent">
              Foundry &amp; Cleanroom Labs
            </span>
          </h1>

          <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Synapse LabServe pairs a stateful LangGraph planner with 6 deterministic PostgreSQL-backed
            MCP tools. Every inventory search, borrow, bay reservation, and purchase order is verified
            server-side against clearance, budget, and Chief sign-off laws.
          </p>

          {/* 3-stage pipeline cards */}
          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-[#0D131F]/90 p-4">
              <div className="mb-2 flex items-center gap-2 text-cyan-400">
                <GitBranch className="h-4 w-4" />
                <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                  1. Planner Node
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Reads the live MCP rulebook &amp; tool schemas to synthesize structured execution plans.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0D131F]/90 p-4">
              <div className="mb-2 flex items-center gap-2 text-emerald-400">
                <Database className="h-4 w-4" />
                <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                  2. MCP Executor
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Runs transactional tool calls bound to your verified operator identity. Replans on refusal.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0D131F]/90 p-4">
              <div className="mb-2 flex items-center gap-2 text-amber-400">
                <ShieldCheck className="h-4 w-4" />
                <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                  3. Chief Sign-Off
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Orders over ₹2,000 pause at checkpoint until the Chief approves or rejects with reason.
              </p>
            </div>
          </div>
        </div>

        {/* Rulebook summary card */}
        <div className="rounded-2xl border border-slate-800/90 bg-[#0D131F]/70 p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              Enforced Foundry Laws
            </span>
            <span className="font-mono text-[11px] text-cyan-400">labserve://rulebook</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 text-xs text-slate-300 sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
              <span>Active operator &amp; L1–L5 clearance verification</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
              <span>Chief approval required for orders &gt; ₹2,000.00</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
              <span>Max 5 units per borrow; non-borrowables purchased</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
              <span>PostgreSQL GiST exclusion prevents bay overlaps</span>
            </div>
          </div>
        </div>
      </section>

      {/* Right Column: Auth Card */}
      <section className="lg:col-span-5">
        <div className="rounded-2xl border border-slate-800 bg-[#0D131F]/95 p-6 shadow-2xl shadow-black/50 sm:p-7">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Foundry Access Gate</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Authenticate via HMAC-SHA256 bearer session
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-cyan-400">
              <Lock className="h-4 w-4" />
            </div>
          </div>

          {!backendHealthy && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold">Backend not reachable yet</p>
                <p className="mt-0.5 text-amber-200/80">
                  Ensure PostgreSQL and FastAPI (<code className="font-mono">uvicorn main:app --reload</code>) are running on port 8000.
                </p>
              </div>
            </div>
          )}

          {/* Account Type Switcher */}
          <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-[#070B12] p-1">
            <button
              type="button"
              onClick={() => switchRole('operator')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                accountType === 'operator'
                  ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>Operator Access</span>
            </button>
            <button
              type="button"
              onClick={() => switchRole('chief')}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                accountType === 'chief'
                  ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Chief Sign-Off</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {accountType === 'operator' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">
                    Quick-Select Seeded Operator ID
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {DEMO_OPERATOR_IDS.map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => setUsername(op.id)}
                      className={`rounded-lg border px-2.5 py-2 text-left transition ${
                        username.toUpperCase() === op.id
                          ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200'
                          : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold">{op.id}</span>
                        <span className="font-mono text-[10px] text-cyan-400">{op.clearance}</span>
                      </div>
                      <div className="mt-0.5 truncate text-[11px] opacity-80">{op.label}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="labserve-username"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                {accountType === 'operator' ? 'Operator ID' : 'Chief Username'}
              </label>
              <input
                id="labserve-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={accountType === 'operator' ? 'e.g. OP-202' : 'LABSERVE_CHIEF_USERNAME'}
                className="w-full rounded-xl border border-slate-700/80 bg-[#070B12] px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-500 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="labserve-password"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="labserve-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter configured password"
                  className="w-full rounded-xl border border-slate-700/80 bg-[#070B12] px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-200"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Credentials are verified against your PostgreSQL database via{' '}
                <code className="font-mono text-slate-400">POST /api/v1/auth/login</code>.
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                accountType === 'operator'
                  ? 'bg-cyan-500 text-slate-950 hover:bg-cyan-400 shadow-[0_0_24px_rgba(6,182,212,0.28)]'
                  : 'bg-amber-500 text-slate-950 hover:bg-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.25)]'
              }`}
            >
              <Cpu className="h-4 w-4" />
              <span>
                {submitting
                  ? 'Verifying Credentials...'
                  : accountType === 'operator'
                    ? 'Enter Operator Console'
                    : 'Enter Chief Command Center'}
              </span>
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
