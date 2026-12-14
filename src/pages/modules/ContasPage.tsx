import { useEffect, useState } from 'react';
import { Building2, CircleDollarSign, CreditCard, Landmark, Pencil, PiggyBank, Plus, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { MetricCard } from '@/components/ui/MetricCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Loader } from '@/components/ui/Loader';
import { InternalMovementPanel } from '@/components/finance/InternalMovementPanel';
import { createAccount, deactivateAccount, listAccounts, updateAccount } from '@/services/accountsService';
import type { FinancialAccount, FinancialAccountInput, FinancialAccountType } from '@/types';
import { formatCurrency } from '@/lib/format';

const inputClass = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';
const types: { value: FinancialAccountType; label: string }[] = [{ value: 'bank', label: 'Banco' }, { value: 'cash', label: 'Dinheiro' }, { value: 'savings', label: 'Poupança' }, { value: 'investment', label: 'Investimento' }, { value: 'other', label: 'Outro' }];
const iconByType: Record<FinancialAccountType, LucideIcon> = { bank: Landmark, cash: Wallet, savings: PiggyBank, investment: CircleDollarSign, other: Building2 };
const colorByType: Record<FinancialAccountType, string> = { bank: 'bg-sky-50 text-sky-700', cash: 'bg-emerald-50 text-emerald-700', savings: 'bg-violet-50 text-violet-700', investment: 'bg-amber-50 text-amber-700', other: 'bg-neutral-100 text-neutral-600' };

function AccountForm({ initial, editing, onSubmit, onCancel }: { initial: FinancialAccountInput; editing: boolean; onSubmit: (value: FinancialAccountInput) => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState(initial);
  const [balanceInput, setBalanceInput] = useState(editing ? String(initial.initialBalance) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(null);
    if (!form.name.trim()) return setError('Informe o nome da conta.');
    const initialBalance = balanceInput.trim() === '' ? Number.NaN : Number(balanceInput.replace(',','.'));
    if (!Number.isFinite(initialBalance)) return setError('Informe um saldo inicial válido; use 0 se a conta estiver zerada.');
    if (editing && Math.round(initialBalance * 100) !== Math.round(initial.initialBalance * 100)
      && !window.confirm(`Alterar o saldo inicial de ${formatCurrency(initial.initialBalance)} para ${formatCurrency(initialBalance)}? O saldo atual será recalculado sem criar uma movimentação.`)) return;
    setSaving(true);
    try { await onSubmit({ ...form, name: form.name.trim(), institution: form.institution?.trim() || null, initialBalance }); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível salvar a conta.'); }
    finally { setSaving(false); }
  };
  return <form onSubmit={submit} className="space-y-4"><div><label className="mb-1.5 block text-sm font-medium text-neutral-700">Nome da conta</label><input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} /></div><div><label className="mb-1.5 block text-sm font-medium text-neutral-700">Instituição (opcional)</label><input maxLength={100} value={form.institution ?? ''} onChange={(e) => setForm({ ...form, institution: e.target.value })} className={inputClass} /></div><div><label className="mb-1.5 block text-sm font-medium text-neutral-700">Tipo</label><select value={form.accountType} onChange={(e) => setForm({ ...form, accountType: e.target.value as FinancialAccountType })} className={inputClass}>{types.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></div><div><label className="mb-1.5 block text-sm font-medium text-neutral-700">Saldo inicial (R$)</label><input type="number" step="0.01" required value={balanceInput} onChange={(e) => setBalanceInput(e.target.value)} className={inputClass} /><p className="mt-1 text-xs text-neutral-500">Saldo inicial da conta. O saldo atual é calculado com as movimentações registradas.</p></div>{error ? <ErrorAlert message={error} /> : null}<div className="flex justify-end gap-3"><button type="button" onClick={onCancel} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700">Cancelar</button><button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60">{saving ? 'Salvando...' : 'Salvar conta'}</button></div></form>;
}

export function ContasPage() {
  const [accounts, setAccounts] = useState<FinancialAccount[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<FinancialAccount | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const load = async () => { setLoadError(null); try { setAccounts(await listAccounts()); } catch (error) { setLoadError(error instanceof Error ? error.message : 'Erro ao carregar contas.'); } };
  useEffect(() => { void load(); }, []);
  const active = (accounts ?? []).filter((account) => account.isActive);
  const total = active.length === 0 ? null : active.some((account) => account.currentBalance === null)
    ? null
    : active.reduce((sum, account) => sum + (account.currentBalance ?? 0), 0);
  const save = async (input: FinancialAccountInput) => {
    if (editing) {
      await updateAccount(editing.id, input);
    }
    else await createAccount(input);
    setShowForm(false); setEditing(null); setSuccess(editing ? 'Conta atualizada.' : 'Conta cadastrada.'); await load();
  };
  const deactivate = async (account: FinancialAccount) => {
    if (!window.confirm(`Desativar “${account.name}”? O histórico e as movimentações serão preservados.`)) return;
    setActionError(null); setSuccess(null);
    try { await deactivateAccount(account.id); setSuccess('Conta desativada. O histórico foi preservado.'); await load(); }
    catch (error) { setActionError(error instanceof Error ? error.message : 'Não foi possível desativar a conta.'); }
  };

  return <div className="space-y-6"><PageHeader title="Contas" description="Acompanhe saldos e movimentações das suas contas." action={<button type="button" onClick={() => { setEditing(null); setShowForm(true); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" />Nova conta</button>} />
    {success ? <p role="status" className="text-sm text-emerald-700">{success}</p> : null}{actionError ? <ErrorAlert message={actionError} /> : null}{loadError ? <ErrorAlert message={loadError} /> : null}
    <div className="grid gap-4 sm:grid-cols-2"><MetricCard icon={CircleDollarSign} label="Saldo total consolidado" value={total === null ? '—' : formatCurrency(total)} /><MetricCard icon={Wallet} label="Contas ativas" value={String(active.length)} accent="emerald" /></div>
    <p className="text-xs text-neutral-400">Ícones e cores são definidos pelo tipo da conta; o schema atual não armazena uma cor individual.</p>
    {!accounts && !loadError ? <Loader label="Carregando contas..." /> : accounts?.length === 0 ? <EmptyState icon={Wallet} title="Nenhuma conta cadastrada" description="Cadastre suas contas para acompanhar saldos e movimentações." /> : accounts ? <div className="grid gap-3 md:grid-cols-2">{accounts.map((account) => { const Icon = iconByType[account.accountType] ?? Building2; return <article key={account.id} className={`rounded-xl border border-neutral-200 bg-white p-5 ${!account.isActive ? 'opacity-70' : ''}`}><div className="flex items-start gap-3"><div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${colorByType[account.accountType] ?? colorByType.other}`}><Icon className="h-5 w-5" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-neutral-900">{account.name}</h2><span className={`rounded-full px-2 py-0.5 text-xs ${account.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-500'}`}>{account.isActive ? 'Ativa' : 'Inativa'}</span></div><p className="mt-0.5 text-sm text-neutral-500">{types.find((type) => type.value === account.accountType)?.label ?? account.accountType}{account.institution ? ` · ${account.institution}` : ''}</p></div><button type="button" title="Editar conta" onClick={() => { setEditing(account); setShowForm(true); }} className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-emerald-700"><Pencil className="h-4 w-4" /></button></div><p className="mt-4 text-xs text-neutral-500">Saldo inicial</p><p className="text-sm font-medium text-neutral-700">{formatCurrency(account.initialBalance)}</p><p className="mt-3 text-xs text-neutral-500">Saldo atual</p><p className="text-xl font-semibold text-neutral-900">{account.currentBalance === null ? 'Saldo indisponível' : formatCurrency(account.currentBalance)}</p>{account.isActive ? account.accountType === 'savings' ? <p className="mt-4 text-xs text-neutral-400">Desative esta conta pelo módulo Caixinhas.</p> : <button type="button" onClick={() => void deactivate(account)} className="mt-4 text-sm font-medium text-neutral-500 hover:text-red-600">Desativar conta</button> : null}</article>; })}</div> : null}
    {accounts ? <InternalMovementPanel accounts={accounts} onSaved={load} /> : null}
    {showForm ? <div className="fixed inset-0 z-40 flex items-center justify-center px-4"><button type="button" aria-label="Fechar formulário" className="absolute inset-0 bg-neutral-900/30" onClick={() => { setShowForm(false); setEditing(null); }} /><div className="relative w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-xl"><h2 className="mb-5 text-lg font-semibold text-neutral-900">{editing ? 'Editar conta' : 'Nova conta'}</h2><AccountForm key={editing?.id ?? 'new'} initial={editing ? { name: editing.name, institution: editing.institution, accountType: editing.accountType, initialBalance: editing.initialBalance } : { name: '', institution: null, accountType: 'bank', initialBalance: 0 }} editing={!!editing} onSubmit={save} onCancel={() => { setShowForm(false); setEditing(null); }} /></div></div> : null}
  </div>;
}



