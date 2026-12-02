import { Activity, Cpu, LogOut, RefreshCw, ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react';
import type { AuthSession, HealthResponse } from '../types/api';

interface TopBarProps {
  session: AuthSession | null;
  health: HealthResponse | null;
  healthError: string | null;
  checkingHealth: boolean;
  onRefreshHealth: () => void;
  onLogout: () => void;
}

export function TopBar({
  session,
  health,
  healthError,
  checkingHealth,
  onRefreshHealth,
  onLogout,
}: TopBarProps) {
  const isHealthy = health?.status === 'HEALTHY' && health?.database === 'CONNECTED';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070B12]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.15)]">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-bold tracking-tight text-slate-100 sm:text-lg">
                SYNAPSE LABSERVE
              </span>
              <span className="hidden rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-cyan-300 sm:inline-block">
                MCP + LangGraph
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Law-Enforced Foundry Operations Management System
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onRefreshHealth}
            title={healthError ?? 'Check backend & PostgreSQL connectivity'}
            className={`group flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              isHealthy
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/15'
            }`}
          >
            <span className="relative flex h-2 w-2">
              {isHealthy && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  isHealthy ? 'bg-emerald-400' : 'bg-rose-400'
                }`}
              />
            </span>
            <Activity className="h-3.5 w-3.5 opacity-80" />
            <span className="font-mono">
              {checkingHealth
                ? 'SYNCING...'
                : isHealthy
                  ? 'API HEALTHY • DB CONNECTED'
                  : 'BACKEND OFFLINE'}
            </span>
            <RefreshCw
              className={`h-3 w-3 opacity-60 transition-transform group-hover:rotate-90 ${
                checkingHealth ? 'animate-spin' : ''
              }`}
            />
          </button>

          {session && (
            <>
              <div className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-xs">
                {session.account_type === 'operator' ? (
                  <>
                    <UserCheck className="h-3.5 w-3.5 text-cyan-400" />
                    <span className="font-mono font-semibold text-cyan-300">
                      {session.operator.operator_id}
                    </span>
                    <span className="hidden text-slate-300 sm:inline">
                      {session.operator.name}
                    </span>
                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                      L{session.operator.clearance_level}
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                    <span className="font-mono font-semibold text-amber-300">CHIEF</span>
                    <span className="text-slate-300">{session.chief.username}</span>
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                      SIGN-OFF
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/60 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </>
          )}

          {!session && healthError && (
            <span className="hidden items-center gap-1 text-xs text-amber-400 lg:inline-flex">
              <ShieldAlert className="h-3.5 w-3.5" />
              Start FastAPI on port 8000
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
