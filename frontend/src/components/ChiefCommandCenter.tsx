import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  IndianRupee,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  User,
  Workflow,
  X,
} from 'lucide-react';
import { ApiError, labserveApi } from '../api/client';
import type { ApprovalActionResponse, ChiefProfile, PendingApproval } from '../types/api';

interface ChiefCommandCenterProps {
  token: string;
  chief: ChiefProfile;
  onSessionExpired: (message: string) => void;
}

interface DecisionLogEntry {
  id: string;
  timestamp: string;
  action: 'APPROVED' | 'REJECTED';
  orderId: number;
  itemName: string;
  totalCost: string;
  result: ApprovalActionResponse;
}

const QUICK_REJECTION_REASONS = [
  'Exceeds current priority allocation; defer to next cycle.',
  'Use existing lab stock or borrow an alternative component instead.',
  'Insufficient technical justification for high-value procurement.',
];

function formatCurrency(value: string | number): string {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(numeric)) return `₹${value}`;
  return `₹${numeric.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function ChiefCommandCenter({
  token,
  chief,
  onSessionExpired,
}: ChiefCommandCenterProps) {
  const [approvals, setApprovals] = useState<PendingApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastSynced, setLastSynced] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);

  const [rejectTarget, setRejectTarget] = useState<PendingApproval | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [decisionLog, setDecisionLog] = useState<DecisionLogEntry[]>([]);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchApprovals = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      setError(null);
      try {
        const res = await labserveApi.getPendingApprovals(token);
        setApprovals(res.approvals);
        setLastSynced(new Date().toLocaleTimeString());
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onSessionExpired(err.message);
          return;
        }
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to fetch pending Chief approvals.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, onSessionExpired],
  );

  useEffect(() => {
    void fetchApprovals(false);
  }, [fetchApprovals]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void fetchApprovals(true);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, fetchApprovals]);

  const handleApprove = async (order: PendingApproval) => {
    setBusyOrderId(order.order_id);
    setBanner(null);
    try {
      const res = await labserveApi.approveOrder(token, order.order_id);
      setDecisionLog((prev) => [
        {
          id: `dec-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          action: 'APPROVED',
          orderId: order.order_id,
          itemName: order.item_name,
          totalCost: order.total_cost,
          result: res,
        },
        ...prev,
      ]);
      setBanner({
        type: res.status === 'APPROVED' ? 'success' : 'error',
        text:
          res.status === 'APPROVED'
            ? `Order #${order.order_id} approved (${formatCurrency(order.total_cost)}). Workflow resumed at ${res.workflow.resumed_at ?? 'executor_node'}.`
            : `Order #${order.order_id} approved in DB, but workflow resume returned ${res.workflow.status}: ${res.workflow.message ?? ''}`,
      });
      await fetchApprovals(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired(err.message);
        return;
      }
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : `Failed to approve order #${order.order_id}.`,
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectTarget || !rejectionReason.trim()) return;
    const order = rejectTarget;
    const reason = rejectionReason.trim();
    setBusyOrderId(order.order_id);
    setBanner(null);

    try {
      const res = await labserveApi.rejectOrder(token, order.order_id, reason);
      setDecisionLog((prev) => [
        {
          id: `dec-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          action: 'REJECTED',
          orderId: order.order_id,
          itemName: order.item_name,
          totalCost: order.total_cost,
          result: res,
        },
        ...prev,
      ]);
      setBanner({
        type: res.status === 'REJECTED' ? 'success' : 'error',
        text:
          res.status === 'REJECTED'
            ? `Order #${order.order_id} rejected. LangGraph resumed at ${res.workflow.resumed_at ?? 'planner_node'} to replan.`
            : `Order #${order.order_id} rejected in DB, but workflow resume returned ${res.workflow.status}.`,
      });
      setRejectTarget(null);
      setRejectionReason('');
      await fetchApprovals(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired(err.message);
        return;
      }
      setBanner({
        type: 'error',
        text: err instanceof ApiError ? err.message : `Failed to reject order #${order.order_id}.`,
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  const totalPendingValue = approvals.reduce(
    (sum, item) => sum + (Number.isFinite(Number(item.total_cost)) ? Number(item.total_cost) : 0),
    0,
  );

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      {/* Chief Header & Controls */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-[#0D131F]/90 p-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-white">
              Chief Sign-Off Command Center
            </h1>
            <p className="text-xs text-slate-400">
              Signed in as <span className="font-mono text-amber-300">{chief.username}</span> •
              Approving or rejecting commits PostgreSQL transactions and resumes paused LangGraph threads
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-[#070B12] px-3 py-1.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="accent-amber-400"
            />
            <span>Auto-sync (10s)</span>
          </label>
          <button
            type="button"
            onClick={() => void fetchApprovals(false)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-amber-500/40 hover:text-amber-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-[#0D131F]/90 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Awaiting Sign-Off</span>
            <Clock className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-white">
            {approvals.length} <span className="text-sm font-normal text-slate-400">orders</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0D131F]/90 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Pending Capital Commitment</span>
            <IndianRupee className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-cyan-300">
            {formatCurrency(totalPendingValue)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0D131F]/90 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Statutory Threshold</span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-emerald-300">
            &gt; ₹2,000.00
          </div>
          {lastSynced && (
            <div className="mt-1 font-mono text-[10px] text-slate-500">
              Last synced: {lastSynced}
            </div>
          )}
        </div>
      </section>

      {banner && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
            banner.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Pending Approvals Queue */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-bold text-white">
          Pending Purchase Orders
        </h2>

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-[#0D131F]/80 p-10 text-center text-xs text-slate-400">
            Querying <code className="font-mono text-cyan-300">/api/v1/chief/approvals</code>…
          </div>
        ) : approvals.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#0D131F]/80 p-10 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-400/80" />
            <p className="mt-3 font-display text-base font-semibold text-white">
              Approval Queue Clear
            </p>
            <p className="mt-1 text-xs text-slate-400">
              No purchase orders are currently awaiting Chief authorization.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {approvals.map((order) => {
              const isBusy = busyOrderId === order.order_id;
              return (
                <article
                  key={order.order_id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0D131F]/95 p-5 transition hover:border-amber-500/30"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
                          ORDER #{order.order_id}
                        </span>
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-cyan-300">
                          {order.item_id}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
                        {order.status}
                      </span>
                    </div>

                    <h3 className="mt-3 font-display text-lg font-bold text-white">
                      {order.item_name}
                    </h3>

                    <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl border border-slate-800/90 bg-[#070B12] p-3 text-xs">
                      <div>
                        <div className="text-[11px] text-slate-500">Requesting Operator</div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-medium text-slate-200">
                          <User className="h-3.5 w-3.5 text-cyan-400" />
                          <span>{order.operator_name}</span>
                          <span className="font-mono text-[11px] text-slate-400">
                            ({order.operator_id})
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Quantity Requested</div>
                        <div className="mt-0.5 font-mono font-semibold text-white">
                          {order.quantity} unit(s)
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Total Cost</div>
                        <div className="mt-0.5 font-mono text-sm font-bold text-amber-300">
                          {formatCurrency(order.total_cost)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Submitted At</div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-300">
                          {new Date(order.created_at).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleApprove(order)}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{isBusy ? 'Processing…' : 'Approve & Resume Workflow'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRejectTarget(order);
                        setRejectionReason('');
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <ShieldX className="h-4 w-4" />
                      <span>Reject</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Session Decision & Workflow Audit Log */}
      {decisionLog.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-[#0D131F]/90 p-5">
          <div className="mb-3 flex items-center gap-2">
            <Workflow className="h-4 w-4 text-cyan-400" />
            <h2 className="font-display text-sm font-bold text-white">
              Session Sign-Off &amp; Workflow Resume Log
            </h2>
          </div>
          <div className="space-y-2">
            {decisionLog.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#070B12] px-4 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                      entry.action === 'APPROVED'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {entry.action}
                  </span>
                  <span className="font-mono font-semibold text-white">
                    Order #{entry.orderId}
                  </span>
                  <span className="text-slate-300">{entry.itemName}</span>
                  <span className="font-mono text-slate-400">
                    ({formatCurrency(entry.totalCost)})
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
                  <span>
                    workflow: <strong className="text-cyan-300">{entry.result.workflow.status}</strong>
                    {entry.result.workflow.resumed_at
                      ? ` → ${entry.result.workflow.resumed_at}`
                      : ''}
                  </span>
                  <span>{entry.timestamp}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0D131F] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono text-xs font-semibold text-rose-400">
                  REJECT ORDER #{rejectTarget.order_id}
                </span>
                <h3 className="mt-1 font-display text-lg font-bold text-white">
                  {rejectTarget.item_name} ({formatCurrency(rejectTarget.total_cost)})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Provide a mandatory rejection reason. The LangGraph planner will resume with this
              feedback to propose a compliant alternative or report the refusal.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_REJECTION_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRejectionReason(preset)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 hover:border-rose-500/40 hover:text-white"
                >
                  {preset}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Enter rejection reason (required)..."
              className="mt-3 w-full rounded-xl border border-slate-700 bg-[#070B12] p-3 text-sm text-white placeholder-slate-500 outline-none focus:border-rose-500"
            />

            <div className="mt-4 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!rejectionReason.trim() || busyOrderId === rejectTarget.order_id}
                onClick={() => void handleRejectConfirm()}
                className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:opacity-50"
              >
                {busyOrderId === rejectTarget.order_id ? 'Submitting…' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
