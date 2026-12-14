import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, CalendarDays, CheckCircle2, CircleX, Pencil, Plus, RotateCcw, Target, Trash2, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { MetricCard } from '@/components/ui/MetricCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Loader } from '@/components/ui/Loader';
import { DateInput } from '@/components/ui/DateInput';
import { activatePiggyBank, createGoalForSavingsAccount, createPiggyBank, deactivatePiggyBank, listPiggyBanks, permanentlyDeletePiggyBank, setGoalStatus, updatePiggyBank } from '@/services/goalsService';
import { listAccounts } from '@/services/accountsService';
import { formatCurrency, formatDate } from '@/lib/format';
import type { FinancialAccount, PiggyBank, PiggyBankInput } from '@/types';

const colors = ['#059669', '#0ea5e9', '#8b5cf6', '#f59e0b', '#ef4444', '#64748b'];
const inputClass = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';
const labelClass = 'mb-1.5 block text-sm font-medium text-neutral-700';
const blankGoal: PiggyBankInput = { name: '', description: null, targetAmount: 0, targetDate: null, color: colors[0] };

function GoalForm({ initial, accounts, initialAccountId, onSave, onCancel }: { initial: PiggyBankInput; accounts: FinancialAccount[]; initialAccountId: string | null; onSave: (input: PiggyBankInput, accountId: string | null) => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState(initial);
  const [accountId, setAccountId] = useState(initialAccountId ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    if (!form.name.trim()) { setError('Informe um nome para a meta.'); return; }
    if (!Number.isFinite(form.targetAmount) || form.targetAmount <= 0) { setError('O valor-alvo deve ser maior que zero.'); return; }
    setSaving(true);
    try { await onSave({ ...form, name: form.name.trim(), description: form.description?.trim() || null }, accountId || null); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível salvar a meta.'); }
    finally { setSaving(false); }
  }
  return <form onSubmit={submit} className="space-y-4">
    <label className="block"><span className={labelClass}>Nome do objetivo</span><input required maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Ex.: Reserva de emergência" className={inputClass} /></label>
    <label className="block"><span className={labelClass}>Descrição</span><textarea rows={3} maxLength={300} value={form.description ?? ''} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Detalhes do objetivo" className={inputClass} /></label>
    <label className="block"><span className={labelClass}>Caixinha vinculada</span><select disabled={initialAccountId !== null} value={accountId} onChange={(event) => setAccountId(event.target.value)} className={inputClass}><option value="">Criar uma nova caixinha</option>{accounts.filter((account) => account.accountType === 'savings' && account.isActive).map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currentBalance === null ? 'saldo indisponível' : formatCurrency(account.currentBalance)}</option>)}</select><span className="mt-1 block text-xs text-neutral-500">A meta usa o saldo real da conta. Uma caixinha vinculada a outra meta não pode ser selecionada.</span></label>
    <div className="grid gap-4 sm:grid-cols-2"><label><span className={labelClass}>Valor-alvo (R$)</span><input required type="number" min="0.01" step="0.01" value={form.targetAmount || ''} onChange={(event) => setForm({ ...form, targetAmount: Number(event.target.value) })} className={inputClass} /></label><label><span className={labelClass}>Data prevista (opcional)</span><input type="date" value={form.targetDate ?? ''} onChange={(event) => setForm({ ...form, targetDate: event.target.value || null })} className={inputClass} /></label></div>
    <div><span className={labelClass}>Cor da meta</span><div className="mt-2 flex gap-2">{colors.map((color) => <button key={color} type="button" aria-label={`Selecionar cor ${color}`} onClick={() => setForm({ ...form, color })} className={`h-8 w-8 rounded-full ${form.color === color ? 'ring-2 ring-neutral-900 ring-offset-2' : ''}`} style={{ backgroundColor: color }} />)}</div></div>
    <p className="rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">A meta fica vinculada a uma caixinha para que o progresso use o saldo real da conta. Nenhum saldo inicial é criado além de zero.</p>
    {error ? <ErrorAlert message={error} /> : null}
    <div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700">Cancelar</button><button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{saving ? 'Salvando…' : 'Salvar meta'}</button></div>
  </form>;
}

export function MetasPage() {
  const [goals, setGoals] = useState<PiggyBank[] | null>(null);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PiggyBank | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const [nextGoals, nextAccounts] = await Promise.all([listPiggyBanks(), listAccounts()]); setGoals(nextGoals); setAccounts(nextAccounts); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as metas.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const activeGoals = useMemo(() => (goals ?? []).filter((goal) => goal.status === 'active'), [goals]);
  const currentTotal = activeGoals.some((goal) => goal.currentBalance === null) ? null : activeGoals.reduce((sum, goal) => sum + (goal.currentBalance ?? 0), 0);
  const completedCount = (goals ?? []).filter((goal) => goal.currentBalance !== null && goal.currentBalance >= goal.targetAmount && goal.status === 'active').length;

  async function save(input: PiggyBankInput, accountId: string | null) {
    setError(''); setSuccess('');
    if (editing) await updatePiggyBank(editing.goalId, editing.accountId, input);
    else if (accountId) await createGoalForSavingsAccount(input, accountId);
    else await createPiggyBank(input);
    setShowForm(false); setSuccess(editing ? 'Meta atualizada com o saldo real da caixinha.' : 'Meta criada com uma caixinha vinculada.'); setEditing(null);
    await load();
  }

  async function archive(goal: PiggyBank) {
    setBusyId(goal.goalId); setError(''); setSuccess('');
    try { await deactivatePiggyBank(goal.goalId, goal.accountId); setSuccess('Meta desativada. O histórico e os registros da caixinha foram preservados.'); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível desativar a meta.'); }
    finally { setBusyId(null); }
  }

  async function changeStatus(goal: PiggyBank, status: 'completed' | 'cancelled') {
    setBusyId(goal.goalId); setError(''); setSuccess('');
    try { await setGoalStatus(goal.goalId, status); setSuccess(status === 'completed' ? 'Meta concluída.' : 'Meta cancelada.'); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível atualizar a meta.'); }
    finally { setBusyId(null); }
  }

  async function reactivate(goal: PiggyBank) {
    setBusyId(goal.goalId); setError(''); setSuccess('');
    try { await activatePiggyBank(goal.goalId, goal.accountId); setSuccess('Meta reativada.'); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível reativar a meta.'); }
    finally { setBusyId(null); }
  }

  async function remove(goal: PiggyBank) {
    if (!window.confirm(`Excluir definitivamente a meta “${goal.name}”? Esta ação não pode ser desfeita. A conta e as movimentações da caixinha serão mantidas no histórico.`)) return;
    setBusyId(goal.goalId); setError(''); setSuccess('');
    try { await permanentlyDeletePiggyBank(goal.goalId, goal.accountId); setSuccess('Meta excluída. A conta e o histórico financeiro foram preservados.'); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível excluir a meta.'); }
    finally { setBusyId(null); }
  }

  const statusLabel = (status: PiggyBank['status']) => ({ active: 'Ativa', paused: 'Pausada', completed: 'Concluída', cancelled: 'Cancelada' })[status];

  return <div className="space-y-6">
    <PageHeader title="Metas" description="Acompanhe objetivos com base no saldo real das caixinhas vinculadas." action={<button type="button" onClick={() => { setEditing(null); setShowForm(true); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" />Nova meta</button>} />
    {error ? <ErrorAlert message={error} /> : null}{success ? <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p> : null}
    <div className="grid gap-4 sm:grid-cols-3"><MetricCard icon={Target} label="Metas ativas" value={String(activeGoals.length)} /><MetricCard icon={Wallet} label="Saldo real vinculado" value={currentTotal === null ? '—' : formatCurrency(currentTotal)} accent="emerald" /><MetricCard icon={CheckCircle2} label="Alvos alcançados" value={`${completedCount} de ${activeGoals.length}`} /></div>
    {loading ? <Loader label="Carregando metas e saldos reais…" /> : !goals?.length ? <EmptyState icon={Target} title="Nenhuma meta cadastrada" description="Crie uma meta para acompanhar um objetivo financeiro e vincule uma caixinha." /> : <div className="grid gap-4 lg:grid-cols-2">{goals.map((goal) => {
      const hasBalance = goal.currentBalance !== null;
      const progress = hasBalance && goal.targetAmount > 0 ? Math.max(0, Math.min(100, (goal.currentBalance! / goal.targetAmount) * 100)) : null;
      return <article key={goal.goalId} className={`rounded-xl border border-neutral-200 bg-white p-5 ${goal.status !== 'active' ? 'opacity-70' : ''}`}>
        <div className="flex items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${goal.color}1a`, color: goal.color }}><Target className="h-5 w-5" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-neutral-900">{goal.name}</h2><span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">{statusLabel(goal.status)}</span></div><p className="mt-1 text-sm text-neutral-500">{goal.description || 'Objetivo financeiro'}</p></div>{goal.status === 'active' ? <div className="flex"><button type="button" aria-label={`Editar meta ${goal.name}`} onClick={() => { setEditing(goal); setShowForm(true); }} className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100"><Pencil className="h-4 w-4" /></button><button type="button" aria-label={`Concluir meta ${goal.name}`} title="Concluir meta" disabled={busyId === goal.goalId} onClick={() => void changeStatus(goal, 'completed')} className="rounded-lg p-2 text-neutral-400 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50"><CheckCircle2 className="h-4 w-4" /></button><button type="button" aria-label={`Cancelar meta ${goal.name}`} title="Cancelar meta" disabled={busyId === goal.goalId} onClick={() => void changeStatus(goal, 'cancelled')} className="rounded-lg p-2 text-neutral-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"><CircleX className="h-4 w-4" /></button><button type="button" aria-label={`Pausar meta ${goal.name}`} title="Pausar meta" disabled={busyId === goal.goalId} onClick={() => void archive(goal)} className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-rose-700 disabled:opacity-50"><Archive className="h-4 w-4" /></button></div> : <div className="flex">{goal.status === 'paused' ? <button type="button" title="Reativar" aria-label={`Reativar meta ${goal.name}`} disabled={busyId === goal.goalId} onClick={() => void reactivate(goal)} className="rounded-lg p-2 text-neutral-400 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50"><RotateCcw className="h-4 w-4" /></button> : null}<button type="button" title="Excluir definitivamente" aria-label={`Excluir meta ${goal.name}`} disabled={busyId === goal.goalId} onClick={() => void remove(goal)} className="rounded-lg p-2 text-neutral-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button></div>}</div>
        <div className="mt-5 grid grid-cols-2 gap-4"><div><p className="text-xs text-neutral-500">Saldo acumulado</p><p className="mt-1 font-semibold text-neutral-900">{hasBalance ? formatCurrency(goal.currentBalance!) : 'Saldo indisponível'}</p></div><div className="text-right"><p className="text-xs text-neutral-500">Valor-alvo</p><p className="mt-1 font-semibold text-neutral-900">{formatCurrency(goal.targetAmount)}</p></div></div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-100">{progress !== null ? <div className="h-full rounded-full transition-all" style={{ width: `${progress}%`, backgroundColor: goal.color }} /> : null}</div>
        <div className="mt-2 flex items-center justify-between text-xs text-neutral-500"><span>{progress === null ? 'Progresso indisponível' : `${progress.toFixed(0)}% do alvo`}</span><span>{goal.targetDate ? <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{formatDate(goal.targetDate)}</span> : 'Sem data prevista'}</span></div>
        <p className="mt-3 text-xs text-neutral-500">Caixinha vinculada · {goal.progressEntries === null ? 'histórico de progresso indisponível' : `${goal.progressEntries} registro(s) de progresso`}</p>
      </article>;
    })}</div>}
    {showForm ? <div className="fixed inset-0 z-40 flex items-center justify-center px-4"><button type="button" aria-label="Fechar formulário" onClick={() => { setShowForm(false); setEditing(null); }} className="absolute inset-0 bg-neutral-900/40" /><div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-xl"><h2 className="mb-5 text-lg font-semibold text-neutral-900">{editing ? 'Editar meta' : 'Criar meta'}</h2><GoalForm key={editing?.goalId ?? 'new'} accounts={accounts} initialAccountId={editing?.accountId ?? null} initial={editing ? { name: editing.name, description: editing.description, targetAmount: editing.targetAmount, targetDate: editing.targetDate, color: editing.color } : blankGoal} onSave={save} onCancel={() => { setShowForm(false); setEditing(null); }} /></div></div> : null}
  </div>;
}
