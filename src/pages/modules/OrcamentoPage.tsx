import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Check, CircleDollarSign, LayoutList, Pencil, Plus, Save, Trash2, TrendingDown, Wallet } from 'lucide-react';
import { ModuleShell } from '@/components/ModuleShell';
import { MetricCard } from '@/components/ui/MetricCard';
import { MonthNav } from '@/components/ui/MonthNav';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Loader } from '@/components/ui/Loader';
import { DateInput } from '@/components/ui/DateInput';
import { useMonth } from '@/hooks/useMonth';
import { formatCurrency, localDateInputValue, toISODateLocal } from '@/lib/format';
import { listCategories } from '@/services/categoriesService';
import { listAccounts } from '@/services/accountsService';
import { deleteBudgetBaseItem, listBudgetBase, listCardInstallments, listMonthBudget, listMonthlyRealized, listRealizedExpensesByCategory, saveBudgetBaseItem, saveMonthlyBudget, setBudgetBaseItemActive, setMonthlyBudgetStatus, type BudgetAllocationType, type DataRow } from '@/services/budgetPlanningService';
import type { Category, FinancialAccount } from '@/types';

const inputClass = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';
const labelClass = 'mb-1.5 block text-sm font-medium text-neutral-700';
const value = (row: DataRow, ...keys: string[]) => { for (const key of keys) if (row[key] !== undefined && row[key] !== null) return row[key]; return null; };
const allocationOptions: { value: BudgetAllocationType; label: string }[] = [
  { value: 'expense', label: 'Despesa' }, { value: 'provision', label: 'Provisão' }, { value: 'contribution', label: 'Aporte' },
];
const decisionOptions = [
  { value: 'pending', label: 'Pendente' }, { value: 'confirmed', label: 'Confirmado' },
  { value: 'adjusted', label: 'Ajustado' }, { value: 'skipped', label: 'Zerado / ignorado' },
];
const statusLabel = (status: string) => ({ draft: 'Rascunho', approved: 'Aprovado', closed: 'Fechado' }[status] ?? 'Não iniciado');

export function OrcamentoPage() {
  const month = useMonth();
  const monthKey = `${month.date.getFullYear()}-${String(month.date.getMonth() + 1).padStart(2, '0')}-01`;
  const startDate = monthKey;
  const endDate = toISODateLocal(new Date(month.date.getFullYear(), month.date.getMonth() + 1, 0));
  const [baseItems, setBaseItems] = useState<DataRow[]>([]);
  const [monthItems, setMonthItems] = useState<DataRow[]>([]);
  const [monthlyState, setMonthlyState] = useState<DataRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [realized, setRealized] = useState({ expenses: 0, income: 0 });
  const [realizedByCategory, setRealizedByCategory] = useState<Map<string, number>>(new Map());
  const [installments, setInstallments] = useState<DataRow[]>([]);
  const [reviewItems, setReviewItems] = useState<DataRow[]>([]);
  const [reviewMode, setReviewMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<DataRow | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true); setError('');
    try {
      const [base, monthly, cats, accountRows, totals, cardParts, categoryTotals] = await Promise.all([
        listBudgetBase(), listMonthBudget(monthKey), listCategories(), listAccounts(),
        listMonthlyRealized(startDate, endDate), listCardInstallments(startDate, endDate), listRealizedExpensesByCategory(startDate, endDate),
      ]);
      setBaseItems(base); setMonthItems(monthly.items); setMonthlyState(monthly.budgets); setCategories(cats); setAccounts(accountRows);
      setRealized(totals); setInstallments(cardParts); setRealizedByCategory(categoryTotals);
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível carregar o orçamento.'); return false; }
    finally { setLoading(false); }
  }, [endDate, monthKey, startDate]);
  useEffect(() => { void load(); }, [load]);

  const activeBase = baseItems.filter((row) => row.is_active !== false);
  const baseTotal = activeBase.reduce((sum, row) => sum + Number(row.reference_amount ?? 0), 0);
  const hasSnapshot = monthlyState.length > 0;
  const currentStatus = String(monthlyState[0]?.status ?? 'draft');
  const editableMonth = currentStatus === 'draft';
  const plannedSource = reviewMode ? reviewItems : monthItems;
  const plannedTotal = plannedSource.filter((row) => row.decision_status !== 'skipped').reduce((sum, row) => sum + Number(value(row, 'planned_amount', 'reference_amount') ?? 0), 0);
  const installmentTotal = installments.filter((row) => row.status !== 'cancelled').reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
  const freeAmount = hasSnapshot ? plannedTotal - realized.expenses : null;
  const freeCash = hasSnapshot ? realized.income - plannedTotal : null;
  const shownItems = reviewMode ? reviewItems : monthItems;
  const allocationTotal = (kind: BudgetAllocationType) => shownItems.filter((row) => row.allocation_type === kind && row.decision_status !== 'skipped').reduce((sum, row) => sum + Number(value(row, 'planned_amount', 'reference_amount') ?? 0), 0);
  const pendingCount = monthItems.filter((row) => (row.decision_status ?? row.decision ?? 'pending') === 'pending').length;
  const activeCategories = useMemo(() => categories.filter((category) => category.type === 'expense'), [categories]);

  async function submitBaseItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError('');
    const form = new FormData(event.currentTarget);
    try {
      await saveBudgetBaseItem({
        id: editing?.id ? String(editing.id) : undefined,
        name: String(form.get('name') ?? ''), categoryId: String(form.get('category_id') ?? '') || null,
        allocationType: String(form.get('allocation_type') ?? '') as BudgetAllocationType,
        destinationAccountId: String(form.get('destination_account_id') ?? '') || null,
        startsOn: String(form.get('starts_on') ?? '') || (editing ? String(editing.starts_on ?? '').slice(0, 10) || null : localDateInputValue()),
        endsOn: String(form.get('ends_on') ?? '') || null,
        amount: Number(String(form.get('amount') ?? '').replace(',', '.')), notes: String(form.get('notes') ?? '') || null,
      });
      setShowForm(false); setEditing(null); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o item-base.'); }
    finally { setSaving(false); }
  }

  function beginMonthlyReview() {
    setError('');
    const source = hasSnapshot ? monthItems : activeBase.filter((row) => {
      const from = row.starts_on ? String(row.starts_on).slice(0, 10) : '';
      const to = row.ends_on ? String(row.ends_on).slice(0, 10) : '';
      // This must match save_monthly_budget_v1: items must be valid on the
      // first day stored in monthly_budgets.reference_month.
      return Boolean(from && from <= monthKey && (!to || to >= monthKey));
    });
    setReviewItems(source.map((row) => ({
      budget_item_id: hasSnapshot ? String(row.budget_item_id ?? '') : String(row.id ?? ''), name: String(row.name ?? 'Item'),
      category_id: row.category_id ?? null, allocation_type: row.allocation_type ?? 'expense',
      reference_amount: Number(row.reference_amount ?? 0), planned_amount: String(row.decision_status ?? row.decision) === 'skipped' ? 0 : Number(value(row, 'planned_amount', 'reference_amount') ?? 0),
      decision_status: String(row.decision_status ?? row.decision ?? 'pending'),
    })));
    setReviewMode(true);
  }

  async function saveMonthReview() {
    setSaving(true); setError('');
    try {
      await saveMonthlyBudget(monthKey, reviewItems.map((row) => ({
        budgetItemId: String(row.budget_item_id ?? ''), itemName: String(row.name ?? 'Item'), plannedAmount: Number(row.planned_amount ?? 0),
        decisionStatus: String(row.decision_status ?? 'pending') as 'pending' | 'confirmed' | 'adjusted' | 'skipped',
      })));
      setReviewMode(false); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o orçamento mensal.'); }
    finally { setSaving(false); }
  }

  async function changeMonthlyStatus(status: 'approved' | 'closed') {
    const id = monthlyState[0]?.id;
    if (!id) return;
    setSaving(true); setError(''); setStatusNotice('');
    try {
      const result = await setMonthlyBudgetStatus(String(id), status);
      setMonthlyState((current) => current.map((budget) => String(budget.id) === result.budgetId
        ? { ...budget, status: result.status }
        : budget));
      setStatusNotice(`A RPC confirmou o status "${statusLabel(result.status)}" para este orçamento.`);
    }
    catch (cause) {
      if (import.meta.env.DEV) console.error('[budget-approval] falha capturada pelo handler do botão', cause);
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o status do orçamento.');
    }
    finally { setSaving(false); }
  }

  async function toggleBase(row: DataRow) {
    try { await setBudgetBaseItemActive(String(row.id), row.is_active === false); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o item-base.'); }
  }

  async function deleteBase(row: DataRow) {
    if (!window.confirm(`Excluir o item "${String(row.name ?? 'Item')}"?`)) return;
    try { await deleteBudgetBaseItem(String(row.id)); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível excluir o item-base.'); }
  }

  function updateReview(index: number, key: string, nextValue: string | number) {
    setReviewItems((rows) => rows.map((row, rowIndex) => rowIndex === index
      ? { ...row, [key]: nextValue, ...(key === 'decision_status' && nextValue === 'skipped' ? { planned_amount: 0 } : {}) }
      : row));
  }

  return <ModuleShell title="Orçamento" description="Planeje valores mensais e acompanhe despesas realizadas e parcelas previstas."
    toolbar={<div className="flex flex-wrap items-center gap-3"><MonthNav label={month.label} onPrev={month.prev} onNext={month.next} /><button type="button" onClick={() => { setEditing(null); setShowForm((open) => !open); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" />Item do orçamento-base</button></div>}>
    {error && <ErrorAlert message={error} />}{statusNotice ? <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{statusNotice}</p> : null}
    {loading ? <Loader label="Carregando orçamento..." /> : null}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard icon={LayoutList} label="Total planejado" value={hasSnapshot || reviewMode ? formatCurrency(plannedTotal) : '—'} />
      <MetricCard icon={TrendingDown} label="Despesas planejadas" value={hasSnapshot || reviewMode ? formatCurrency(allocationTotal('expense')) : '—'} accent="rose" />
      <MetricCard icon={Wallet} label="Provisões planejadas" value={hasSnapshot || reviewMode ? formatCurrency(allocationTotal('provision')) : '—'} />
      <MetricCard icon={Wallet} label="Aportes planejados" value={hasSnapshot || reviewMode ? formatCurrency(allocationTotal('contribution')) : '—'} />
      <MetricCard icon={TrendingDown} label="Despesas realizadas" value={formatCurrency(realized.expenses)} accent="rose" />
      <MetricCard icon={CircleDollarSign} label="Restante do planejado" value={freeAmount === null ? '—' : formatCurrency(freeAmount)} accent="emerald" />
      <MetricCard icon={Wallet} label="Dinheiro livre projetado" value={freeCash === null ? '—' : formatCurrency(freeCash)} accent="emerald" />
      <MetricCard icon={Wallet} label="Parcelas previstas no mês" value={formatCurrency(installmentTotal)} />
      <MetricCard icon={LayoutList} label="Itens pendentes" value={hasSnapshot ? String(pendingCount) : '—'} />
    </div>

    <section className="rounded-xl border border-neutral-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-sm font-semibold text-neutral-900">Revisão de {month.label}</h2><p className="mt-1 text-xs text-neutral-500">{hasSnapshot ? `Orçamento mensal ${statusLabel(currentStatus).toLowerCase()}. Alterações ficam restritas a este mês.` : 'Ainda não há orçamento mensal. O orçamento-base é apenas uma referência.'}</p></div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">{statusLabel(currentStatus)}</span>{!reviewMode && !hasSnapshot && <button type="button" disabled={loading || activeBase.length === 0} onClick={beginMonthlyReview} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">Criar orçamento do mês</button>}{!reviewMode && hasSnapshot && editableMonth && <button type="button" onClick={beginMonthlyReview} className="rounded-lg border border-neutral-300 px-3 py-2 text-sm">Revisar valores</button>}{hasSnapshot && currentStatus === 'draft' && !reviewMode ? <button type="button" disabled={saving} onClick={() => void changeMonthlyStatus('approved')} className="rounded-lg border border-emerald-300 px-3 py-2 text-sm text-emerald-700">Aprovar orçamento</button> : null}{hasSnapshot && currentStatus === 'approved' ? <button type="button" disabled={saving} onClick={() => void changeMonthlyStatus('closed')} className="rounded-lg border border-neutral-300 px-3 py-2 text-sm">Fechar mês</button> : null}</div></div>
      {reviewMode ? <div className="mt-4 space-y-3">{reviewItems.length === 0 ? <p className="rounded-lg bg-neutral-50 p-4 text-sm text-neutral-500">Não há itens-base vigentes para este mês.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b text-xs text-neutral-500"><tr><th className="py-2 pr-3">Item</th><th className="py-2 pr-3">Natureza</th><th className="py-2 pr-3">Referência</th><th className="py-2 pr-3">Planejado neste mês</th><th className="py-2">Decisão</th></tr></thead><tbody className="divide-y">{reviewItems.map((row, index) => <tr key={String(row.budget_item_id)}><td className="py-2 pr-3">{String(row.name)}</td><td className="py-2 pr-3">{allocationOptions.find((option) => option.value === row.allocation_type)?.label ?? 'Despesa'}</td><td className="py-2 pr-3">{formatCurrency(Number(row.reference_amount ?? 0))}</td><td className="py-2 pr-3"><input type="number" min="0" step="0.01" value={String(row.planned_amount ?? 0)} onChange={(event) => updateReview(index, 'planned_amount', Number(event.target.value))} className={`${inputClass} max-w-40`} /></td><td className="py-2"><select value={String(row.decision_status ?? 'pending')} onChange={(event) => updateReview(index, 'decision_status', event.target.value)} className={inputClass}>{decisionOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></td></tr>)}</tbody></table></div>}<div className="flex justify-end gap-2"><button type="button" onClick={() => setReviewMode(false)} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm">Cancelar</button><button type="button" disabled={saving || reviewItems.length === 0} onClick={() => void saveMonthReview()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'Salvando...' : 'Salvar orçamento mensal'}</button></div></div>
        : hasSnapshot ? monthItems.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b text-xs text-neutral-500"><tr><th className="py-3 pr-4">Categoria</th><th className="py-3 pr-4">Item</th><th className="py-3 pr-4">Natureza</th><th className="py-3 pr-4">Planejado</th><th className="py-3 pr-4">Realizado</th><th className="py-3 pr-4">Restante</th><th className="py-3">Decisão</th></tr></thead><tbody className="divide-y">{monthItems.map((row) => { const catId = String(row.category_id ?? ''); const planned = Number(value(row, 'planned_amount', 'reference_amount') ?? 0); const spent = realizedByCategory.get(catId || 'uncategorized') ?? 0; return <tr key={String(row.id)}><td className="py-3 pr-4">{activeCategories.find((category) => category.id === catId)?.name ?? 'Sem categoria'}</td><td className="py-3 pr-4 font-medium">{String(row.name ?? 'Item')}</td><td className="py-3 pr-4">{allocationOptions.find((option) => option.value === row.allocation_type)?.label ?? 'Despesa'}</td><td className="py-3 pr-4">{formatCurrency(planned)}</td><td className="py-3 pr-4">{row.allocation_type === 'expense' ? formatCurrency(spent) : '—'}</td><td className="py-3 pr-4">{row.allocation_type === 'expense' ? formatCurrency(planned - spent) : '—'}</td><td className="py-3">{decisionOptions.find((option) => option.value === (row.decision_status ?? row.decision))?.label ?? 'Pendente'}</td></tr>; })}</tbody></table></div> : <p className="mt-4 text-sm text-neutral-500">O orçamento mensal não possui itens.</p> : <p className="mt-4 text-sm text-neutral-500">Nenhum orçamento mensal foi criado para este mês.</p>}
      <p className="mt-4 text-xs text-neutral-500">Despesas realizadas: {formatCurrency(realized.expenses)}. Parcelas com vencimento neste mês: {formatCurrency(installmentTotal)}; previsão separada das despesas realizadas. Receitas realizadas: {formatCurrency(realized.income)}.</p>
    </section>

    <section className="rounded-xl border border-neutral-200 bg-white p-5">
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-neutral-900">Orçamento-base</h2><p className="mt-1 text-xs text-neutral-500">Alterar este modelo não modifica orçamentos mensais existentes.</p></div><span className="text-sm font-semibold text-neutral-800">{formatCurrency(baseTotal)}</span></div>
      {showForm && <form onSubmit={submitBaseItem} className="mt-5 grid gap-4 rounded-lg bg-neutral-50 p-4 md:grid-cols-2"><label><span className={labelClass}>Descrição</span><input required name="name" defaultValue={String(editing?.name ?? '')} className={inputClass} /></label><label><span className={labelClass}>Categoria</span><select name="category_id" defaultValue={String(editing?.category_id ?? '')} className={inputClass}><option value="">Sem categoria</option>{activeCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label><span className={labelClass}>Natureza da alocação</span><select required name="allocation_type" defaultValue={String(editing?.allocation_type ?? 'expense')} className={inputClass}>{allocationOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label><span className={labelClass}>Valor de referência (R$)</span><input required min="0" step="0.01" type="number" name="amount" defaultValue={String(editing?.reference_amount ?? '0')} className={inputClass} /></label><label><span className={labelClass}>Conta de destino</span><select name="destination_account_id" defaultValue={String(editing?.destination_account_id ?? '')} className={inputClass}><option value="">Sem conta vinculada</option>{accounts.filter((account) => account.isActive).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label><label><span className={labelClass}>Início da vigência</span><DateInput required name="starts_on" defaultValue={String(editing?.starts_on ?? localDateInputValue()).slice(0, 10)} className={inputClass} /></label><label><span className={labelClass}>Término da vigência (opcional)</span><DateInput name="ends_on" defaultValue={String(editing?.ends_on ?? '').slice(0, 10)} className={inputClass} /></label><label><span className={labelClass}>Observações</span><input name="notes" defaultValue={String(editing?.notes ?? '')} className={inputClass} /></label><div className="flex gap-2 md:col-span-2"><button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"><Check className="h-4 w-4" />{saving ? 'Salvando...' : 'Salvar item-base'}</button><button type="button" onClick={() => { setShowForm(false); setEditing(null); }} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700">Cancelar</button></div></form>}
      {loading ? <div className="py-8"><Loader /></div> : baseItems.length === 0 ? <p className="mt-4 text-sm text-neutral-500">Nenhum item no orçamento-base.</p> : <div className="mt-4 divide-y divide-neutral-100">{baseItems.map((row) => <div key={String(row.id)} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${row.is_active === false ? 'opacity-50' : ''}`}><div><p className="text-sm font-medium text-neutral-900">{String(row.name ?? 'Item')}</p><p className="text-xs text-neutral-500">{activeCategories.find((category) => category.id === String(row.category_id ?? ''))?.name ?? 'Sem categoria'}{row.notes ? ` · ${String(row.notes)}` : ''} · {row.is_active === false ? 'Inativo' : 'Ativo'}</p></div><div className="flex items-center gap-2"><span className="mr-2 text-sm font-semibold">{formatCurrency(Number(row.reference_amount ?? 0))}</span><button type="button" title="Editar" onClick={() => { setEditing(row); setShowForm(true); }} className="rounded-md p-2 text-neutral-500 hover:bg-neutral-100"><Pencil className="h-4 w-4" /></button><button type="button" title={row.is_active === false ? 'Ativar' : 'Desativar'} onClick={() => void toggleBase(row)} className="rounded-md p-2 text-neutral-500 hover:bg-neutral-100"><Archive className="h-4 w-4" /></button><button type="button" title="Excluir" onClick={() => void deleteBase(row)} className="rounded-md p-2 text-neutral-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4" /></button></div></div>)}</div>}
    </section>
  </ModuleShell>;
}
