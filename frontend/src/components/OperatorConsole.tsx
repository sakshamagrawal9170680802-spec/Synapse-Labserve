import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  Cpu,
  Layers,
  Package,
  Search,
  Send,
  Shield,
  ShoppingCart,
  Sparkles,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import { ApiError, labserveApi } from '../api/client';
import type { ChatTurn, OperatorProfile } from '../types/api';
import { FormattedMessage } from './FormattedMessage';

interface OperatorConsoleProps {
  token: string;
  operator: OperatorProfile;
  onSessionExpired: (message: string) => void;
}

type ComposerMode = 'prompt' | 'borrow' | 'bay' | 'order';

interface CatalogPart {
  id: string;
  name: string;
  category: string;
  unitCost: number;
  minClearance: number;
  borrowable: boolean;
}

interface CatalogBay {
  id: string;
  name: string;
  bayType: string;
  minClearance: number;
  note?: string;
}

const SEEDED_PARTS: CatalogPart[] = [
  { id: 'PART-01', name: 'Neural Interface Cable', category: 'Electronics', unitCost: 450, minClearance: 1, borrowable: true },
  { id: 'PART-02', name: 'Titanium Chassis Frame', category: 'Structural', unitCost: 1800, minClearance: 2, borrowable: true },
  { id: 'PART-03', name: 'Quantum Optical Core', category: 'Photonics', unitCost: 4500, minClearance: 3, borrowable: false },
  { id: 'PART-04', name: 'Standard Optical Sensor', category: 'Photonics', unitCost: 950, minClearance: 1, borrowable: true },
  { id: 'PART-05', name: 'Bio-Synthetic Plasma Gel', category: 'Bio-Chem', unitCost: 1200, minClearance: 4, borrowable: false },
];

const SEEDED_BAYS: CatalogBay[] = [
  { id: 'BAY-A', name: 'Alpha Assembly Bay', bayType: 'General', minClearance: 1 },
  { id: 'BAY-B', name: 'Beta Photonics Cleanroom', bayType: 'Photonics', minClearance: 3 },
  { id: 'BAY-C', name: 'Gamma Bio-Synthesis Chamber', bayType: 'Bio-Chem', minClearance: 4, note: 'Maintenance' },
];

const QUICK_PROMPTS = [
  {
    label: 'Query Live Inventory',
    icon: Search,
    prompt: 'Search all inventory items and show current stock, unit cost, borrowability, and minimum clearance.',
  },
  {
    label: 'Check Budget & Clearance',
    icon: Shield,
    prompt: 'Check my operator clearance level and verify how much central budget remains for a ₹1,500 purchase.',
  },
  {
    label: 'Borrow 2 Cables (PART-01)',
    icon: Package,
    prompt: 'Borrow 2 units of Neural Interface Cable (PART-01).',
  },
  {
    label: 'Order Quantum Core (Chief Approval)',
    icon: ShoppingCart,
    prompt: 'Place a purchase order for 1 unit of Quantum Optical Core (PART-03).',
  },
];

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso;
  }
}

export function OperatorConsole({ token, operator, onSessionExpired }: OperatorConsoleProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [mode, setMode] = useState<ComposerMode>('prompt');
  const [promptInput, setPromptInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [catalogTab, setCatalogTab] = useState<'parts' | 'bays'>('parts');

  // Structured tool builders (compose natural language for /api/v1/chat)
  const [borrowAction, setBorrowAction] = useState<'BORROW' | 'RETURN'>('BORROW');
  const [borrowItemId, setBorrowItemId] = useState('PART-01');
  const [borrowQty, setBorrowQty] = useState(1);

  const [bayAction, setBayAction] = useState<'BOOK' | 'CANCEL'>('BOOK');
  const [bayId, setBayId] = useState('BAY-A');
  const [bayStart, setBayStart] = useState('2049-11-18T12:00:00Z');
  const [bayEnd, setBayEnd] = useState('2049-11-18T13:00:00Z');
  const [bayPurpose, setBayPurpose] = useState('Optical Alignment Run');

  const [orderItemId, setOrderItemId] = useState('PART-03');
  const [orderQty, setOrderQty] = useState(1);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, loading]);

  const sendToAgent = async (messageText: string) => {
    const trimmed = messageText.trim();
    if (!trimmed || loading) return;

    const userTurn: ChatTurn = {
      id: `op-${Date.now()}`,
      role: 'operator',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    setTurns((prev) => [...prev, userTurn]);
    setLoading(true);

    try {
      const res = await labserveApi.sendChat(token, trimmed);
      const agentTurn: ChatTurn = {
        id: `ag-${Date.now()}`,
        role: 'agent',
        content: res.response || 'Workflow completed with no text response.',
        timestamp: new Date().toISOString(),
        thread_id: res.thread_id,
        pending_order_id: res.pending_order_id,
        approval_pending: res.approval_pending,
      };
      setTurns((prev) => [...prev, agentTurn]);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired(err.message);
        return;
      }
      const message =
        err instanceof ApiError
          ? err.message
          : 'Failed to reach the LabServe workflow endpoint.';
      setTurns((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'error',
          content: message,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handlePromptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!promptInput.trim()) return;
    const text = promptInput;
    setPromptInput('');
    await sendToAgent(text);
  };

  const handleStructuredSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'borrow') {
      const verb = borrowAction === 'BORROW' ? 'Borrow' : 'Return';
      await sendToAgent(`${verb} ${borrowQty} unit(s) of ${borrowItemId}.`);
    } else if (mode === 'bay') {
      const verb = bayAction === 'BOOK' ? 'Book' : 'Cancel my booking for';
      const purposeClause = bayAction === 'BOOK' ? ` for purpose "${bayPurpose}"` : '';
      await sendToAgent(
        `${verb} fabrication bay ${bayId} from ${bayStart} to ${bayEnd}${purposeClause}.`,
      );
    } else if (mode === 'order') {
      await sendToAgent(`Place a purchase order for ${orderQty} unit(s) of ${orderItemId}.`);
    }
  };

  const selectedOrderPart = SEEDED_PARTS.find((p) => p.id === orderItemId);
  const estimatedOrderTotal = selectedOrderPart ? selectedOrderPart.unitCost * orderQty : null;

  const recentThreads = turns
    .filter((t) => t.role === 'agent' && t.thread_id)
    .slice(-5)
    .reverse();

  return (
    <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
      {/* Main Agent Console */}
      <section className="flex min-h-[76vh] flex-col rounded-2xl border border-slate-800 bg-[#0D131F]/90 shadow-2xl shadow-black/40 lg:col-span-8">
        {/* Console Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h1 className="font-display text-sm font-bold text-white sm:text-base">
                LabServe AI Operations Console
              </h1>
              <p className="text-[11px] text-slate-400">
                Operator identity <span className="font-mono text-cyan-300">{operator.operator_id}</span> is
                bound server-side to all MCP tool calls
              </p>
            </div>
          </div>

          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/70 px-2.5 py-1 text-xs text-slate-300 transition hover:border-slate-600 hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Feed</span>
            </button>
          )}
        </div>

        {/* Feed */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {turns.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                <Sparkles className="h-7 w-7" />
              </div>
              <h2 className="font-display text-lg font-bold text-white">
                Ready for Foundry Dispatch
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                Ask in plain English or use a structured action builder below. Each request triggers a
                fresh LangGraph planning &amp; MCP execution thread.
              </p>

              <div className="mt-6 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                {QUICK_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      disabled={loading}
                      onClick={() => sendToAgent(item.prompt)}
                      className="group flex items-start gap-3 rounded-xl border border-slate-800 bg-[#070B12]/90 p-3.5 text-left transition hover:border-cyan-500/40 hover:bg-cyan-500/5"
                    >
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-cyan-400 group-hover:border-cyan-500/30">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-100 group-hover:text-cyan-200">
                          {item.label}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">
                          {item.prompt}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            turns.map((turn) => {
              if (turn.role === 'operator') {
                return (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-cyan-500/30 bg-cyan-500/10 px-4 py-3 text-sm text-cyan-50">
                      <div className="mb-1 flex items-center justify-end gap-2 text-[11px] text-cyan-300/80">
                        <span className="font-mono">{operator.operator_id}</span>
                        <span>•</span>
                        <span className="font-mono">{formatTime(turn.timestamp)}</span>
                        <User className="h-3 w-3" />
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{turn.content}</p>
                    </div>
                  </div>
                );
              }

              if (turn.role === 'error') {
                return (
                  <div
                    key={turn.id}
                    className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <div>
                      <div className="font-semibold">Workflow Execution Error</div>
                      <p className="mt-1 text-rose-200/90">{turn.content}</p>
                    </div>
                  </div>
                );
              }

              return (
                <div key={turn.id} className="flex justify-start">
                  <div className="w-full max-w-[92%] rounded-2xl rounded-tl-sm border border-slate-800 bg-[#070B12]/90 p-4">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                      <div className="flex items-center gap-2 text-xs">
                        <Bot className="h-3.5 w-3.5 text-cyan-400" />
                        <span className="font-display font-semibold text-white">LabServe Agent</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {formatTime(turn.timestamp)}
                        </span>
                      </div>
                      {turn.thread_id && (
                        <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                          thread: {turn.thread_id.slice(0, 8)}…
                        </span>
                      )}
                    </div>

                    <FormattedMessage text={turn.content} />

                    {turn.approval_pending && turn.pending_order_id !== null && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                        <div className="flex items-center gap-2.5">
                          <Clock className="h-4 w-4 shrink-0 text-amber-400" />
                          <div>
                            <span className="font-semibold text-amber-100">
                              Checkpoint Paused — Awaiting Chief Sign-Off
                            </span>
                            <p className="mt-0.5 text-[11px] text-amber-200/80">
                              Purchase Order{' '}
                              <span className="font-mono font-semibold">#{turn.pending_order_id}</span>{' '}
                              exceeds ₹2,000.00. No funds deducted or stock added until Chief decides.
                            </p>
                          </div>
                        </div>
                        <span className="rounded-md border border-amber-500/40 bg-amber-500/20 px-2 py-1 font-mono text-[11px] font-semibold text-amber-200">
                          ORDER #{turn.pending_order_id}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex items-center gap-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 px-4 py-3 text-xs text-cyan-200">
              <Cpu className="h-4 w-4 animate-spin text-cyan-400" />
              <div>
                <span className="font-semibold">Executing LangGraph Pipeline</span>
                <span className="ml-2 text-cyan-300/80">
                  Planner reading rulebook → Running MCP tools → Compiling grounded report…
                </span>
              </div>
            </div>
          )}

          <div ref={feedEndRef} />
        </div>

        {/* Action Composer */}
        <div className="border-t border-slate-800/90 bg-[#090E18] p-4 rounded-b-2xl">
          {/* Mode Tabs */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'prompt', label: 'Natural Language', icon: Sparkles },
                { id: 'borrow', label: 'Borrow / Return', icon: Package },
                { id: 'bay', label: 'Book / Cancel Bay', icon: CalendarClock },
                { id: 'order', label: 'Purchase Order', icon: ShoppingCart },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {mode === 'prompt' ? (
            <form onSubmit={handlePromptSubmit} className="flex flex-col gap-2.5 sm:flex-row">
              <textarea
                rows={2}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handlePromptSubmit(e);
                  }
                }}
                placeholder="Ask LabServe to search parts, borrow equipment, book a fabrication bay, check budget, or place an order… (Enter to send)"
                className="flex-1 resize-none rounded-xl border border-slate-700/80 bg-[#070B12] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20"
              />
              <button
                type="submit"
                disabled={loading || !promptInput.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50 sm:self-end"
              >
                <Send className="h-4 w-4" />
                <span>Dispatch</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleStructuredSubmit} className="space-y-3">
              {mode === 'borrow' && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <select
                    value={borrowAction}
                    onChange={(e) => setBorrowAction(e.target.value as 'BORROW' | 'RETURN')}
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 text-xs font-medium text-white outline-none focus:border-cyan-500"
                  >
                    <option value="BORROW">BORROW</option>
                    <option value="RETURN">RETURN</option>
                  </select>
                  <select
                    value={borrowItemId}
                    onChange={(e) => setBorrowItemId(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-500 sm:col-span-2"
                  >
                    {SEEDED_PARTS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.id} — {p.name} (L{p.minClearance}{p.borrowable ? '' : ', Purchase Only'})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={borrowQty}
                    onChange={(e) => setBorrowQty(Math.max(1, Number(e.target.value) || 1))}
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              )}

              {mode === 'bay' && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  <select
                    value={bayAction}
                    onChange={(e) => setBayAction(e.target.value as 'BOOK' | 'CANCEL')}
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 text-xs font-medium text-white outline-none focus:border-cyan-500"
                  >
                    <option value="BOOK">BOOK BAY</option>
                    <option value="CANCEL">CANCEL BOOKING</option>
                  </select>
                  <select
                    value={bayId}
                    onChange={(e) => setBayId(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-500"
                  >
                    {SEEDED_BAYS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.id} (L{b.minClearance})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={bayStart}
                    onChange={(e) => setBayStart(e.target.value)}
                    placeholder="Start ISO-8601"
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-500"
                  />
                  <input
                    type="text"
                    value={bayEnd}
                    onChange={(e) => setBayEnd(e.target.value)}
                    placeholder="End ISO-8601"
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-500"
                  />
                  <input
                    type="text"
                    value={bayPurpose}
                    onChange={(e) => setBayPurpose(e.target.value)}
                    placeholder="Purpose"
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
              )}

              {mode === 'order' && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <select
                    value={orderItemId}
                    onChange={(e) => setOrderItemId(e.target.value)}
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-500 sm:col-span-2"
                  >
                    {SEEDED_PARTS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.id} — {p.name} (₹{p.unitCost.toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={orderQty}
                    onChange={(e) => setOrderQty(Math.max(1, Number(e.target.value) || 1))}
                    className="rounded-xl border border-slate-700 bg-[#070B12] px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-500"
                  />
                  <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#070B12] px-3 py-2 text-xs">
                    <span className="text-slate-400">Est:</span>
                    <span
                      className={`font-mono font-semibold ${
                        estimatedOrderTotal && estimatedOrderTotal > 2000
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      ₹{estimatedOrderTotal ? estimatedOrderTotal.toLocaleString('en-IN') : '—'}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  {mode === 'order' && estimatedOrderTotal && estimatedOrderTotal > 2000
                    ? 'Order exceeds ₹2,000.00 — backend will pause for Chief sign-off.'
                    : mode === 'borrow'
                      ? 'Max 5 borrowable units per request; clearance verified server-side.'
                      : 'Dispatched via natural-language command to the LangGraph Planner.'}
                </span>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Execute via Agent</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Right Sidebar */}
      <aside className="space-y-5 lg:col-span-4">
        {/* Operator Clearance Card */}
        <div className="rounded-2xl border border-slate-800 bg-[#0D131F]/90 p-5">
          <div className="flex items-start justify-between">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-cyan-400">
                Verified Operator
              </span>
              <h2 className="mt-0.5 font-display text-lg font-bold text-white">
                {operator.name}
              </h2>
              <p className="font-mono text-xs text-slate-400">{operator.operator_id}</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              ACTIVE
            </span>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-slate-400">Security Clearance</span>
              <span className="font-mono font-semibold text-cyan-300">
                Level {operator.clearance_level} / 5
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((lvl) => (
                <div
                  key={lvl}
                  className={`h-2 rounded-full transition ${
                    lvl <= operator.clearance_level
                      ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.4)]'
                      : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Seeded Reference Directory */}
        <div className="rounded-2xl border border-slate-800 bg-[#0D131F]/90 p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-cyan-400" />
              <h3 className="font-display text-sm font-bold text-white">Foundry Directory</h3>
            </div>
            <div className="flex rounded-lg border border-slate-800 bg-[#070B12] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCatalogTab('parts')}
                className={`rounded-md px-2 py-0.5 font-medium transition ${
                  catalogTab === 'parts' ? 'bg-slate-800 text-cyan-300' : 'text-slate-400'
                }`}
              >
                Parts
              </button>
              <button
                type="button"
                onClick={() => setCatalogTab('bays')}
                className={`rounded-md px-2 py-0.5 font-medium transition ${
                  catalogTab === 'bays' ? 'bg-slate-800 text-cyan-300' : 'text-slate-400'
                }`}
              >
                Bays
              </button>
            </div>
          </div>

          <p className="mb-3 text-[11px] text-slate-400">
            Seeded catalog reference. Click an item to prefill a prompt or query live DB stock.
          </p>

          {catalogTab === 'parts' ? (
            <div className="space-y-2">
              {SEEDED_PARTS.map((part) => {
                const cleared = operator.clearance_level >= part.minClearance;
                return (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => {
                      setMode('prompt');
                      setPromptInput(`Check live stock and details for ${part.id} (${part.name}).`);
                    }}
                    className="w-full rounded-xl border border-slate-800/90 bg-[#070B12]/80 p-2.5 text-left transition hover:border-cyan-500/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {part.id}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-slate-300">
                          ₹{part.unitCost.toLocaleString('en-IN')}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            cleared
                              ? 'bg-emerald-500/10 text-emerald-300'
                              : 'bg-rose-500/10 text-rose-300'
                          }`}
                        >
                          L{part.minClearance}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-200">
                      <span className="truncate">{part.name}</span>
                      <span className="ml-2 shrink-0 text-[10px] text-slate-500">
                        {part.borrowable ? 'Borrowable' : 'Buy Only'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              {SEEDED_BAYS.map((bay) => {
                const cleared = operator.clearance_level >= bay.minClearance;
                return (
                  <button
                    key={bay.id}
                    type="button"
                    onClick={() => {
                      setMode('bay');
                      setBayId(bay.id);
                    }}
                    className="w-full rounded-xl border border-slate-800/90 bg-[#070B12]/80 p-2.5 text-left transition hover:border-cyan-500/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-cyan-300">{bay.id}</span>
                      <div className="flex items-center gap-1.5">
                        {bay.note && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
                            <Wrench className="h-2.5 w-2.5" />
                            {bay.note}
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            cleared
                              ? 'bg-emerald-500/10 text-emerald-300'
                              : 'bg-rose-500/10 text-rose-300'
                          }`}
                        >
                          L{bay.minClearance}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 text-xs text-slate-200">{bay.name}</div>
                    <div className="text-[11px] text-slate-500">{bay.bayType} Bay</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Rulebook & Threads */}
        <div className="rounded-2xl border border-slate-800 bg-[#0D131F]/90 p-5">
          <h3 className="font-display text-sm font-bold text-white">Operational Law Summary</h3>
          <ul className="mt-2.5 space-y-2 text-xs text-slate-400">
            <li>• Purchase orders &gt; <span className="font-mono text-amber-300">₹2,000.00</span> pause for Chief sign-off.</li>
            <li>• Borrow cap: <span className="font-mono text-slate-200">5 units</span> per request.</li>
            <li>• Clearance L{operator.clearance_level} restricts parts/bays above L{operator.clearance_level}.</li>
            <li>• Overlapping or <span className="font-mono text-slate-200">MAINTENANCE</span> bay bookings are refused.</li>
          </ul>

          {recentThreads.length > 0 && (
            <div className="mt-4 border-t border-slate-800 pt-3">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Recent Session Threads
              </div>
              <div className="space-y-1.5">
                {recentThreads.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-[#070B12] px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    <span className="text-slate-300">{t.thread_id?.slice(0, 12)}…</span>
                    {t.approval_pending ? (
                      <span className="text-amber-300">PENDING #{t.pending_order_id}</span>
                    ) : (
                      <span className="text-emerald-400">COMPLETED</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </main>
  );
}
