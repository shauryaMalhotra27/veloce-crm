'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DndContext, DragEndEvent, PointerSensor, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { useDraggable } from '@dnd-kit/core';
import { Plus, Sparkles, X } from 'lucide-react';
import { ApiError, apiFetch, formatMoneyCents } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface Stage {
  id: string;
  name: string;
  position: number;
  winProbability: number;
  colorHex: string;
  isWonStage: boolean;
  isLostStage: boolean;
}

interface BoardDeal {
  id: string;
  stageId: string;
  title: string;
  amountCents: number;
  probability: number;
  status: string;
  expectedCloseDate?: string | null;
  company?: { id: string; name: string } | null;
  primaryContact?: { id: string; firstName: string; lastName: string; email: string } | null;
  owner?: { id: string; fullName: string } | null;
}

interface BoardPayload {
  pipeline: { id: string; name: string };
  summary: { totalDeals: number; totalOpenPipelineCents: number; totalWeightedForecastCents: number };
  columns: Array<{
    stage: Stage;
    dealCount: number;
    totalAmountCents: number;
    weightedAmountCents: number;
    deals: BoardDeal[];
  }>;
}

interface DealDetail extends BoardDeal {
  aiSummary?: {
    executiveSummary: string;
    buyerPainPoints: string[];
    dealRisks: string[];
    nextBestAction: string;
    confidence: string;
    groundingNotice?: string;
  } | null;
  activities: Array<{ id: string; activityType: string; subject: string; body?: string | null; occurredAt: string; actor?: { fullName: string } | null }>;
  tasks: Array<{ id: string; title: string; status: string; dueAt: string; priority: string }>;
}

function DealCard({
  deal,
  stages,
  canWrite,
  onSelect,
  onMoveSelect,
}: {
  deal: BoardDeal;
  stages: Stage[];
  canWrite: boolean;
  onSelect: () => void;
  onMoveSelect: (stageId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: deal.id,
    disabled: !canWrite,
  });

  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-lg border border-[#E2E8F0] bg-white p-3 space-y-2 shadow-2xs ${
        isDragging ? 'opacity-70 ring-2 ring-[#2563EB]' : ''
      }`}
    >
      <div {...(canWrite ? { ...attributes, ...listeners } : {})} className="cursor-grab active:cursor-grabbing">
        <button type="button" onClick={onSelect} className="text-left w-full group">
          <div className="text-sm font-semibold text-[#0F172A] group-hover:text-[#2563EB] leading-snug">
            {deal.title}
          </div>
          <div className="text-xs text-[#475569] mt-0.5">{deal.company?.name ?? 'Direct account'}</div>
        </button>
      </div>

      <div className="flex items-center justify-between pt-1">
        <span className="font-mono-tabular text-sm font-bold text-[#0F172A]">
          {formatMoneyCents(deal.amountCents)}
        </span>
        <span className="font-mono-tabular text-xs text-[#475569]">{deal.probability}%</span>
      </div>

      {canWrite ? (
        <select
          aria-label={`Move stage for ${deal.title}`}
          value={deal.stageId}
          onChange={(e) => onMoveSelect(e.target.value)}
          className="w-full rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-xs text-[#475569]"
        >
          {stages.map((s) => (
            <option key={s.id} value={s.id}>
              Stage: {s.name}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}

function KanbanColumn({
  col,
  stages,
  canWrite,
  onSelectDeal,
  onMoveSelect,
}: {
  col: BoardPayload['columns'][number];
  stages: Stage[];
  canWrite: boolean;
  onSelectDeal: (dealId: string) => void;
  onMoveSelect: (dealId: string, stageId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: col.stage.id });

  return (
    <div
      ref={setNodeRef}
      className={`w-72 shrink-0 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col max-h-[72vh] ${
        isOver ? 'ring-2 ring-[#2563EB]' : ''
      }`}
    >
      <div className="p-3 bg-white border-b border-[#E2E8F0] rounded-t-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.stage.colorHex }} />
            <span className="text-sm font-semibold text-[#0F172A]">{col.stage.name}</span>
          </div>
          <span className="text-xs font-mono-tabular px-1.5 py-0.5 rounded bg-slate-100 text-[#475569]">
            {col.dealCount}
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs text-[#475569] font-mono-tabular">
          <span>{formatMoneyCents(col.totalAmountCents)}</span>
          <span>Wtd: {formatMoneyCents(col.weightedAmountCents)}</span>
        </div>
      </div>

      <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
        {col.deals.length === 0 ? (
          <div className="text-xs text-slate-400 text-center py-6 border border-dashed border-[#E2E8F0] rounded-md">
            Drop deal here
          </div>
        ) : (
          col.deals.map((deal) => (
            <DealCard
              key={deal.id}
              deal={deal}
              stages={stages}
              canWrite={canWrite}
              onSelect={() => onSelectDeal(deal.id)}
              onMoveSelect={(stageId) => onMoveSelect(deal.id, stageId)}
            />
          ))
        )}
      </div>
    </div>
  );
}

export default function PipelinePage() {
  const { me, notify } = useApp();
  const qc = useQueryClient();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'timeline' | 'tasks' | 'ai'>('timeline');
  const [lostModal, setLostModal] = useState<{ dealId: string; stageId: string } | null>(null);
  const [lostReason, setLostReason] = useState('');
  const [noteSubject, setNoteSubject] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [newDealTitle, setNewDealTitle] = useState('');
  const [newDealDollars, setNewDealDollars] = useState('25000');
  const [aiBusy, setAiBusy] = useState(false);

  const canWrite = me?.activeOrganization.role !== 'VIEWER';

  const boardQ = useQuery({
    queryKey: ['board'],
    queryFn: () => apiFetch<BoardPayload>('/deals/board'),
  });

  const detailQ = useQuery({
    queryKey: ['deal-detail', selectedDealId],
    enabled: Boolean(selectedDealId),
    queryFn: () => apiFetch<DealDetail>(`/deals/${selectedDealId}`),
  });

  const stages = (boardQ.data?.columns ?? []).map((c) => c.stage);

  async function executeMoveStage(dealId: string, targetStageId: string, reason?: string) {
    const targetStage = stages.find((s) => s.id === targetStageId);
    if (targetStage?.isLostStage && !reason) {
      setLostModal({ dealId, stageId: targetStageId });
      return;
    }
    try {
      await apiFetch(`/deals/${dealId}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({
          stageId: targetStageId,
          positionInStage: 0,
          ...(reason ? { lostReason: reason } : {}),
        }),
      });
      notify({ type: 'success', title: `Moved deal to ${targetStage?.name ?? 'stage'}` });
      setLostModal(null);
      setLostReason('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['board'] }),
        qc.invalidateQueries({ queryKey: ['analytics'] }),
        selectedDealId === dealId ? qc.invalidateQueries({ queryKey: ['deal-detail', dealId] }) : Promise.resolve(),
      ]);
    } catch (err) {
      notify({ type: 'error', title: 'Move failed', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const dealId = String(event.active.id);
    const overId = event.over?.id ? String(event.over.id) : null;
    if (!overId) return;
    const allDeals = (boardQ.data?.columns ?? []).flatMap((c) => c.deals);
    const deal = allDeals.find((d) => d.id === dealId);
    if (!deal || deal.stageId === overId) return;
    void executeMoveStage(dealId, overId);
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDealId || !noteSubject.trim()) return;
    try {
      await apiFetch('/activities', {
        method: 'POST',
        body: JSON.stringify({
          activityType: 'NOTE',
          dealId: selectedDealId,
          subject: noteSubject.trim(),
          body: noteBody.trim() || undefined,
        }),
      });
      setNoteSubject('');
      setNoteBody('');
      notify({ type: 'success', title: 'Note logged on timeline' });
      await qc.invalidateQueries({ queryKey: ['deal-detail', selectedDealId] });
    } catch (err) {
      notify({ type: 'error', title: 'Failed to log note', description: (err as Error).message });
    }
  }

  async function handleGenerateDealSummary() {
    if (!selectedDealId) return;
    setAiBusy(true);
    try {
      await apiFetch(`/ai/deals/${selectedDealId}/summary`, { method: 'POST', body: JSON.stringify({}) });
      notify({ type: 'success', title: 'AI executive summary generated' });
      await qc.invalidateQueries({ queryKey: ['deal-detail', selectedDealId] });
    } catch (err) {
      notify({ type: 'error', title: 'AI summary failed', description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setAiBusy(false);
    }
  }

  async function handleDraftFollowUpEmail() {
    if (!selectedDealId) return;
    setAiBusy(true);
    try {
      await apiFetch('/ai/email-drafts/generate', {
        method: 'POST',
        body: JSON.stringify({ dealId: selectedDealId, tone: 'FRIENDLY' }),
      });
      notify({
        type: 'success',
        title: 'AI follow-up draft created',
        description: 'Saved in Email Studio for your review before sending.',
      });
    } catch (err) {
      notify({ type: 'error', title: 'Draft failed', description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setAiBusy(false);
    }
  }

  async function handleCreateDeal(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/deals', {
        method: 'POST',
        body: JSON.stringify({
          title: newDealTitle,
          amountCents: Math.round(Number(newDealDollars || '0') * 100),
        }),
      });
      setCreateOpen(false);
      setNewDealTitle('');
      notify({ type: 'success', title: 'Deal created' });
      await qc.invalidateQueries({ queryKey: ['board'] });
    } catch (err) {
      notify({ type: 'error', title: 'Create deal failed', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Sales Pipeline Board</h1>
          <p className="text-sm text-[#475569]">
            Open pipeline:{' '}
            <span className="font-mono-tabular font-semibold text-[#0F172A]">
              {formatMoneyCents(boardQ.data?.summary.totalOpenPipelineCents)}
            </span>{' '}
            · Weighted forecast:{' '}
            <span className="font-mono-tabular font-semibold text-[#2563EB]">
              {formatMoneyCents(boardQ.data?.summary.totalWeightedForecastCents)}
            </span>
          </p>
        </div>
        {canWrite ? (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-md bg-[#2563EB] hover:bg-blue-700 text-white px-3.5 py-2 text-sm font-semibold flex items-center gap-1.5 self-start"
          >
            <Plus className="w-4 h-4" /> New Deal
          </button>
        ) : null}
      </div>

      {boardQ.isLoading ? (
        <div className="p-8 text-sm text-[#475569]">Loading Kanban pipeline...</div>
      ) : (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div className="flex gap-4 overflow-x-auto pb-4">
            {(boardQ.data?.columns ?? []).map((col) => (
              <KanbanColumn
                key={col.stage.id}
                col={col}
                stages={stages}
                canWrite={canWrite}
                onSelectDeal={(id) => setSelectedDealId(id)}
                onMoveSelect={(dealId, stageId) => void executeMoveStage(dealId, stageId)}
              />
            ))}
          </div>
        </DndContext>
      )}

      {/* Slide-over Deal Inspector Drawer */}
      {selectedDealId ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="bg-white w-full max-w-lg h-full border-l border-[#E2E8F0] flex flex-col">
            <div className="p-5 border-b border-[#E2E8F0] flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#0F172A]">{detailQ.data?.title ?? 'Loading deal...'}</h2>
                <div className="text-xs text-[#475569] mt-0.5">
                  {detailQ.data?.company?.name ?? 'Account'} ·{' '}
                  <span className="font-mono-tabular font-semibold">{formatMoneyCents(detailQ.data?.amountCents)}</span>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedDealId(null)} aria-label="Close deal drawer">
                <X className="w-5 h-5 text-[#475569]" />
              </button>
            </div>

            <div className="flex border-b border-[#E2E8F0] px-5 gap-4 text-sm">
              {(['timeline', 'tasks', 'ai'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setDrawerTab(tab)}
                  className={`py-2.5 font-medium border-b-2 capitalize ${
                    drawerTab === tab ? 'border-[#2563EB] text-[#2563EB]' : 'border-transparent text-[#475569]'
                  }`}
                >
                  {tab === 'ai' ? 'AI Copilot' : tab}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {drawerTab === 'timeline' ? (
                <>
                  {canWrite ? (
                    <form onSubmit={handleAddNote} className="space-y-2 border border-[#E2E8F0] rounded-lg p-3 bg-[#F8FAFC]">
                      <input
                        required
                        value={noteSubject}
                        onChange={(e) => setNoteSubject(e.target.value)}
                        placeholder="Log call outcome or deal note..."
                        className="w-full rounded border border-[#E2E8F0] bg-white px-3 py-1.5 text-sm"
                      />
                      <textarea
                        rows={2}
                        value={noteBody}
                        onChange={(e) => setNoteBody(e.target.value)}
                        placeholder="Optional details..."
                        className="w-full rounded border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs"
                      />
                      <button type="submit" className="rounded bg-[#2563EB] text-white px-3 py-1.5 text-xs font-semibold">
                        Log Activity
                      </button>
                    </form>
                  ) : null}

                  <div className="space-y-3">
                    {(detailQ.data?.activities ?? []).map((act) => (
                      <div key={act.id} className="border-l-2 border-[#2563EB] pl-3 py-1">
                        <div className="text-xs font-semibold text-[#0F172A]">{act.subject}</div>
                        {act.body ? <div className="text-xs text-[#475569] mt-0.5">{act.body}</div> : null}
                        <div className="text-[11px] text-slate-400 mt-1">
                          {act.activityType} · {new Date(act.occurredAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}

              {drawerTab === 'tasks' ? (
                <div className="space-y-2.5">
                  {(detailQ.data?.tasks ?? []).length === 0 ? (
                    <div className="text-sm text-[#475569]">No follow-up tasks linked to this deal.</div>
                  ) : (
                    (detailQ.data?.tasks ?? []).map((t) => (
                      <div key={t.id} className="p-3 rounded border border-[#E2E8F0] flex items-center justify-between text-sm">
                        <div>
                          <div className="font-medium">{t.title}</div>
                          <div className="text-xs text-[#475569]">Due {new Date(t.dueAt).toLocaleDateString()}</div>
                        </div>
                        <span className="text-xs px-2 py-0.5 rounded bg-slate-100">{t.status}</span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {drawerTab === 'ai' ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={aiBusy || !canWrite}
                      onClick={() => void handleGenerateDealSummary()}
                      className="rounded-md bg-[#4F46E5] hover:bg-indigo-700 disabled:opacity-60 text-white px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {aiBusy ? 'Analyzing...' : 'Generate Executive Brief'}
                    </button>
                    <button
                      type="button"
                      disabled={aiBusy || !canWrite}
                      onClick={() => void handleDraftFollowUpEmail()}
                      className="rounded-md border border-[#4F46E5] text-[#4F46E5] hover:bg-indigo-50 px-3.5 py-2 text-xs font-semibold"
                    >
                      Draft Follow-Up Email
                    </button>
                  </div>

                  {detailQ.data?.aiSummary ? (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 text-sm">
                      <div className="flex justify-between text-xs font-semibold text-[#4F46E5]">
                        <span>Grounded Deal Summary</span>
                        <span>Confidence: {detailQ.data.aiSummary.confidence}</span>
                      </div>
                      {detailQ.data.aiSummary.groundingNotice ? (
                        <div className="text-xs rounded bg-amber-50 border border-amber-200 text-[#D97706] p-2">
                          {detailQ.data.aiSummary.groundingNotice}
                        </div>
                      ) : null}
                      <p className="text-xs leading-relaxed text-[#0F172A]">{detailQ.data.aiSummary.executiveSummary}</p>
                      <div>
                        <div className="text-xs font-semibold text-[#0F172A]">Next Best Action</div>
                        <p className="text-xs text-[#475569] mt-0.5">{detailQ.data.aiSummary.nextBestAction}</p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#475569]">
                      Generate an executive deal summary grounded in CRM timeline activities.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Closed Lost Reason Modal */}
      {lostModal ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E2E8F0] max-w-md w-full p-6 space-y-4">
            <h2 className="text-lg font-bold">Capture Closed Lost Reason</h2>
            <p className="text-xs text-[#475569]">Why did this opportunity stall or close lost?</p>
            <input
              autoFocus
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              placeholder="e.g., Budget freeze until Q1"
              className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLostModal(null)} className="px-3.5 py-2 text-sm rounded border border-[#E2E8F0]">Cancel</button>
              <button
                type="button"
                disabled={!lostReason.trim()}
                onClick={() => void executeMoveStage(lostModal.dealId, lostModal.stageId, lostReason.trim())}
                className="px-4 py-2 text-sm rounded bg-[#DC2626] text-white font-semibold disabled:opacity-50"
              >
                Confirm Closed Lost
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Create Deal Modal */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E2E8F0] max-w-md w-full p-6">
            <h2 className="text-lg font-bold mb-4">Create Opportunity</h2>
            <form onSubmit={handleCreateDeal} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Deal Title</label>
                <input required value={newDealTitle} onChange={(e) => setNewDealTitle(e.target.value)} placeholder="Acme Corp — Annual License" className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Amount (USD)</label>
                <input type="number" min={0} required value={newDealDollars} onChange={(e) => setNewDealDollars(e.target.value)} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-3.5 py-2 text-sm rounded border border-[#E2E8F0]">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm rounded bg-[#2563EB] text-white font-semibold">Create Deal</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
