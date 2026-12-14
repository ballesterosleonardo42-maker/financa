import { useEffect, useState } from 'react';
import { CalendarDays, Goal, Pencil, PiggyBank, Plus, RotateCcw, Target, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { MetricCard } from '@/components/ui/MetricCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Loader } from '@/components/ui/Loader';
import { DateInput } from '@/components/ui/DateInput';
import { InternalMovementPanel } from '@/components/finance/InternalMovementPanel';
import { listAccounts } from '@/services/accountsService';
import { activatePiggyBank, createPiggyBank, deactivatePiggyBank, listPiggyBanks, permanentlyDeletePiggyBank, updatePiggyBank } from '@/services/goalsService';
import type { FinancialAccount, PiggyBank as PiggyBankModel, PiggyBankInput } from '@/types';
import { formatCurrency, formatDate } from '@/lib/format';

const inputClass = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';
const colors = ['#059669', '#0ea5e9', '#8b5cf6', '#f59e0b', '#ef4444', '#64748b'];

function PiggyForm({ initial, onSubmit, onCancel }: { initial: PiggyBankInput; onSubmit: (value: PiggyBankInput) => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(null);
    if (!form.name.trim()) return setError('Informe o nome da caixinha.');
    if (!Number.isFinite(form.targetAmount) || form.targetAmount <= 0) return setError('O valor-alvo precisa ser maior que zero.');
    if (form.targetDate && Number.isNaN(new Date(`${form.targetDate}T12:00:00`).getTime())) return setError('Informe uma data válida.');
    setSaving(true);
    try { await onSubmit({ ...form, name: form.name.trim(), description: form.description?.trim() || null }); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível salvar a caixinha.'); }
    finally { setSaving(false); }
  };
  return <form onSubmit={submit} className="space-y-4"><div><label className="mb-1.5 block text-sm font-medium text-neutral-700">Nome</label><input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} /></div><div><label className="mb-1.5 block text-sm font-medium text-neutral-700">Objetivo</label><textarea rows={3} maxLength={300} value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} /></div><div className="grid gap-4 sm:grid-cols-2"><div><label className="mb-1.5 block text-sm font-medium text-neutral-700">Valor-alvo (R$)</label><input required type="number" min="0.01" step="0.01" value={form.targetAmount} onChange={(e) => setForm({ ...form, targetAmount: Number(e.target.value) })} className={inputClass} /></div><div><label className="mb-1.5 block text-sm font-medium text-neutral-700">Data prevista (opcional)</label><input type="date" value={form.targetDate ?? ''} onChange={(e) => setForm({ ...form, targetDate: e.target.value || null })} className={inputClass} /></div></div><div><span className="mb-2 block text-sm font-medium text-neutral-700">Cor</span><div className="flex gap-2">{colors.map((color) => <button key={color} type="button" aria-label={`Selecionar cor ${color}`} onClick={() => setForm({ ...form, color })} className={`h-8 w-8 rounded-full border-2 ${form.color === color ? 'border-neutral-900 ring-2 ring-neutral-200' : 'border-white'}`} style={{ backgroundColor: color }} />)}</div></div>{error ? <ErrorAlert message={error} /> : null}<div className="flex justify-end gap-3"><button type="button" onClick={onCancel} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700">Cancelar</button><button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60">{saving ? 'Salvando...' : 'Salvar caixinha'}</button></div></form>;
}

export function CaixinhasPage() {
  const [goals, setGoals] = useState<PiggyBankModel[] | null>(null);
  const [accounts, setAccounts] = useState<FinancialAccount[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PiggyBankModel | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const load = async () => { setLoadError(null); try { const [nextGoals, nextAccounts] = await Promise.all([listPiggyBanks(), listAccounts()]); setGoals(nextGoals); setAccounts(nextAccounts); } catch (error) { setLoadError(error instanceof Error ? error.message : 'Erro ao carregar caixinhas.'); } };
  useEffect(() => { void load(); }, []);
  const active = (goals ?? []).filter((goal) => goal.status === 'active');
  const reserved = active.length === 0 || active.some((goal) => goal.currentBalance === null) ? null : active.reduce((sum, goal) => sum + (goal.currentBalance ?? 0), 0);
  const targetTotal = active.length === 0 ? null : active.reduce((sum, goal) => sum + goal.targetAmount, 0);
  const submit = async (input: PiggyBankInput) => {
    setActionError(null);
    try {
      if (editing) await updatePiggyBank(editing.goalId, editing.accountId, input);
      else await createPiggyBank(input);
      setShowForm(false); setEditing(null);
      setSuccess(editing ? 'Caixinha atualizada.' : 'Caixinha criada com conta e meta vinculadas.');
      await load();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível salvar a caixinha.';
      if (!editing && (message.includes('conta sem meta') || message.includes('conta recém-criada'))) {
        setShowForm(false); setActionError(message); await load(); return;
      }
      throw error;
    }
  };
  const deactivate = async (goal: PiggyBankModel) => { if (!window.confirm(`Desativar “${goal.name}”? A conta, a meta e todo o histórico serão preservados.`)) return; setActionError(null); setSuccess(null); try { await deactivatePiggyBank(goal.goalId, goal.accountId); setSuccess('Caixinha desativada. O histórico foi preservado.'); await load(); } catch (error) { setActionError(error instanceof Error ? error.message : 'Não foi possível desativar a caixinha.'); await load(); } };
  const reactivate = async (goal: PiggyBankModel) => { setBusyId(goal.goalId); setActionError(null); try { await activatePiggyBank(goal.goalId, goal.accountId); setSuccess('Caixinha reativada.'); await load(); } catch (error) { setActionError(error instanceof Error ? error.message : 'Não foi possível reativar a caixinha.'); } finally { setBusyId(null); } };
  const remove = async (goal: PiggyBankModel) => { if (!window.confirm(`Excluir definitivamente “${goal.name}”? Esta ação não pode ser desfeita. A conta e as movimentações serão mantidas no histórico.`)) return; setBusyId(goal.goalId); setActionError(null); setSuccess(null); try { await permanentlyDeletePiggyBank(goal.goalId, goal.accountId); setSuccess('Caixinha excluída. A conta e o histórico foram preservados.'); await load(); } catch (error) { setActionError(error instanceof Error ? error.message : 'Não foi possível excluir a caixinha.'); } finally { setBusyId(null); } };

  return <div className="space-y-6"><PageHeader title="Caixinhas" description="Separe valores por objetivo e acompanhe o progresso." action={<button type="button" onClick={() => { setEditing(null); setShowForm(true); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" />Nova caixinha</button>} />
    {success ? <p role="status" className="text-sm text-emerald-700">{success}</p> : null}{actionError ? <ErrorAlert message={actionError} /> : null}{loadError ? <ErrorAlert message={loadError} /> : null}
    <div className="grid gap-4 sm:grid-cols-3"><MetricCard icon={PiggyBank} label="Total reservado" value={reserved === null ? '—' : formatCurrency(reserved)} /><MetricCard icon={Target} label="Caixinhas ativas" value={String(active.length)} accent="emerald" /><MetricCard icon={Goal} label="Total das metas" value={targetTotal === null ? '—' : formatCurrency(targetTotal)} /></div>
    {!goals && !loadError ? <Loader label="Carregando caixinhas..." /> : goals?.length === 0 ? <EmptyState icon={PiggyBank} title="Nenhuma caixinha criada" description="Crie uma caixinha para vincular uma conta de reserva e uma meta." /> : goals ? <div className="grid gap-4 md:grid-cols-2">{goals.map((goal) => { const ratio = goal.currentBalance !== null && goal.targetAmount > 0 ? Math.max(0, Math.min(100, goal.currentBalance / goal.targetAmount * 100)) : null; const remaining = goal.currentBalance === null ? null : Math.max(0, goal.targetAmount - goal.currentBalance); return <article key={goal.goalId} className={`rounded-xl border border-neutral-200 bg-white p-5 ${goal.status !== 'active' ? 'opacity-70' : ''}`}><div className="flex items-start gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-lg" style={{ backgroundColor: `${goal.color}20`, color: goal.color }}><PiggyBank className="h-5 w-5" /></div><div className="min-w-0 flex-1"><h2 className="font-semibold text-neutral-900">{goal.name}</h2><p className="mt-0.5 text-sm text-neutral-500">{goal.description || 'Sem descrição'}</p></div><span className={`rounded-full px-2 py-0.5 text-xs ${goal.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-500'}`}>{{ active: 'Ativa', paused: 'Pausada', completed: 'Concluída', cancelled: 'Cancelada' }[goal.status]}</span>{goal.status === 'paused' ? <><button type="button" title="Reativar caixinha" disabled={busyId === goal.goalId} onClick={() => void reactivate(goal)} className="rounded-lg p-2 text-neutral-400 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50"><RotateCcw className="h-4 w-4" /></button><button type="button" title="Excluir definitivamente" disabled={busyId === goal.goalId} onClick={() => void remove(goal)} className="rounded-lg p-2 text-neutral-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button></> : null}{goal.status === 'completed' || goal.status === 'cancelled' ? <button type="button" title="Excluir definitivamente" disabled={busyId === goal.goalId} onClick={() => void remove(goal)} className="rounded-lg p-2 text-neutral-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button> : null}{goal.status === 'active' ? <button type="button" title="Editar caixinha" onClick={() => { setEditing(goal); setShowForm(true); }} className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-emerald-700"><Pencil className="h-4 w-4" /></button> : null}</div><div className="mt-5 flex items-end justify-between gap-3"><div><p className="text-xs text-neutral-500">Reservado</p><p className="text-lg font-semibold text-neutral-900">{goal.currentBalance === null ? '—' : formatCurrency(goal.currentBalance)}</p></div><div className="text-right"><p className="text-xs text-neutral-500">Meta</p><p className="font-medium text-neutral-700">{formatCurrency(goal.targetAmount)}</p></div></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full transition-all" style={{ width: `${ratio ?? 0}%`, backgroundColor: goal.color }} /></div><div className="mt-2 flex justify-between text-xs text-neutral-500"><span>{ratio === null || remaining === null ? 'Progresso indisponível' : `${ratio.toFixed(0)}% concluído · faltam ${formatCurrency(remaining)}`}</span>{goal.targetDate ? <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{formatDate(goal.targetDate)}</span> : null}</div>{goal.progressEntries !== null ? <p className="mt-2 text-xs text-neutral-400">{goal.progressEntries} registro(s) de progresso</p> : null}{goal.status === 'active' ? <button type="button" onClick={() => void deactivate(goal)} className="mt-4 text-sm font-medium text-neutral-500 hover:text-red-600">Desativar caixinha</button> : null}</article>; })}</div> : null}
    {accounts ? <InternalMovementPanel accounts={accounts} onSaved={load} /> : null}
    {showForm ? <div className="fixed inset-0 z-40 flex items-center justify-center px-4"><button type="button" aria-label="Fechar formulário" className="absolute inset-0 bg-neutral-900/30" onClick={() => { setShowForm(false); setEditing(null); }} /><div className="relative w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-6 shadow-xl"><h2 className="mb-5 text-lg font-semibold text-neutral-900">{editing ? 'Editar caixinha' : 'Nova caixinha'}</h2><PiggyForm key={editing?.goalId ?? 'new'} initial={editing ? { name: editing.name, description: editing.description, targetAmount: editing.targetAmount, targetDate: editing.targetDate, color: editing.color } : { name: '', description: null, targetAmount: 0, targetDate: null, color: colors[0] }} onSubmit={submit} onCancel={() => { setShowForm(false); setEditing(null); }} /></div></div> : null}
  </div>;
}



