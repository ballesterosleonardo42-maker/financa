import { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Ban, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loader } from '@/components/ui/Loader';
import { DateInput } from '@/components/ui/DateInput';
import { CardPurchaseForm } from '@/components/transactions/CardPurchaseForm';
import { listAccounts } from '@/services/accountsService';
import { createCreditCardPurchase, listCreditCards } from '@/services/creditCardsService';
import { listCategories } from '@/services/categoriesService';
import { cancelFinancialTransaction, createFinancialTransaction, listTransactions, permanentlyDeleteFinancialTransaction, updateFinancialTransaction } from '@/services/transactionsService';
import type { Category, CategoryType, CreditCard, FinancialAccount, FinancialTransaction } from '@/types';
import { formatCurrency, formatDate, localDateInputValue } from '@/lib/format';

const inputClass = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';
const labelClass = 'mb-1.5 block text-sm font-medium text-neutral-700';
type Direction = 'income' | 'expense';
type StatusFilter = 'all' | 'active' | 'cancelled';
interface FormValue { type: Direction; method: 'account' | 'card'; description: string; amount: string; transactionDate: string; categoryId: string; accountId: string; cardId: string; installmentsCount: string; notes: string; requestId: string; }
const blankForm = (): FormValue => ({ type: 'expense', method: 'account', description: '', amount: '', transactionDate: localDateInputValue(), categoryId: '', accountId: '', cardId: '', installmentsCount: '1', notes: '', requestId: '' });

function TransactionForm({ initial, categories, accounts, cards, onManageCategories, onSubmit, onCancel }: { initial: FormValue; categories: Category[]; accounts: FinancialAccount[]; cards: CreditCard[]; onManageCategories: () => void; onSubmit: (value: FormValue) => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const categoryType: CategoryType = form.type;
  const matchingCategories = categories.filter((category) => category.type === categoryType);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(null);
    if (!form.description.trim()) return setError('Informe a descrição do lançamento.');
    const amount = Number(form.amount.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) return setError('Informe um valor maior que zero.');
    if (!form.transactionDate) return setError('Informe a data do lançamento.');
    if (!form.categoryId || !matchingCategories.some((category) => category.id === form.categoryId)) return setError('Selecione uma categoria do tipo correto.');
    if (form.type === 'income' || form.method === 'account') {
      if (!form.accountId || !accounts.some((account) => account.id === form.accountId && account.isActive)) return setError('Selecione uma conta ativa.');
    } else {
      if (!form.cardId || !cards.some((card) => card.id === form.cardId && card.isActive)) return setError('Selecione um cartão ativo.');
      if (!Number.isInteger(Number(form.installmentsCount)) || Number(form.installmentsCount) < 1) return setError('Selecione uma quantidade de parcelas válida.');
    }
    setSaving(true);
    try { await onSubmit({ ...form, amount: String(amount) }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível salvar o lançamento.'); }
    finally { setSaving(false); }
  };
  if (form.type === 'expense' && form.method === 'card') {
    return <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-200 bg-violet-50 p-3"><span className="text-sm font-medium text-violet-800">Despesa paga com cartão de crédito</span><div className="flex gap-2"><button type="button" onClick={() => setForm({ ...form, type: 'income', method: 'account' })} className="rounded-md border border-violet-200 bg-white px-3 py-1.5 text-xs font-medium text-violet-700">Mudar para receita</button><button type="button" onClick={() => setForm({ ...form, method: 'account', cardId: '' })} className="rounded-md border border-violet-200 bg-white px-3 py-1.5 text-xs font-medium text-violet-700">Usar conta/dinheiro</button></div></div>
      <CardPurchaseForm cards={cards} categories={categories} initialCardId={form.cardId || undefined} onSubmit={(input) => onSubmit({ ...form, ...input, amount: String(input.amount), transactionDate: input.purchaseDate, installmentsCount: String(input.installmentsCount), notes: input.notes ?? '', requestId: input.requestId })} onCancel={onCancel} />
    </div>;
  }
  return <form onSubmit={submit} className="space-y-4">
    <div><span className={labelClass}>Tipo</span><div className="grid grid-cols-2 gap-2">{([{ value: 'expense', label: 'Despesa', icon: ArrowDownLeft }, { value: 'income', label: 'Receita', icon: ArrowUpRight }] as const).map(({ value, label, icon: Icon }) => <button key={value} type="button" onClick={() => setForm({ ...form, type: value, method: value === 'income' ? 'account' : form.method, categoryId: '', accountId: '', cardId: '' })} className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${form.type === value ? value === 'income' ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-rose-400 bg-rose-50 text-rose-700' : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'}`}><Icon className="h-4 w-4" />{label}</button>)}</div></div>
    {form.type === 'expense' ? <div><span className={labelClass}>Forma de pagamento</span><div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setForm({ ...form, method: 'account', cardId: '', installmentsCount: '1' })} className={`rounded-lg border px-3 py-2 text-sm font-medium ${form.method === 'account' ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'}`}>Conta bancária / dinheiro</button><button type="button" onClick={() => setForm({ ...form, method: 'card', accountId: '' })} className={`rounded-lg border px-3 py-2 text-sm font-medium ${form.method === 'card' ? 'border-violet-500 bg-violet-50 text-violet-700' : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'}`}>Cartão de crédito</button></div></div> : null}
    <div><label className={labelClass}>Descrição</label><input required maxLength={160} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} placeholder={form.type === 'income' ? 'Ex.: Salário' : 'Ex.: Mercado'} /></div>
    <div className="grid gap-4 sm:grid-cols-2"><div><label className={labelClass}>Valor (R$)</label><input required type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputClass} /></div><div><label className={labelClass}>Data</label><DateInput required value={form.transactionDate} onChange={(transactionDate) => setForm({ ...form, transactionDate })} className={inputClass} /></div></div>
    <div><label className={labelClass}>Categoria</label><select required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={inputClass}><option value="">Selecione uma categoria</option>{matchingCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>{matchingCategories.length === 0 ? <><p className="mt-1 text-xs text-neutral-500">Não há categorias de {form.type === 'income' ? 'receita' : 'despesa'} disponíveis para sua conta.</p><button type="button" onClick={onManageCategories} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"><Tags className="h-3.5 w-3.5" />Gerenciar categorias</button></> : null}</div>
    <div><label className={labelClass}>{form.type === 'income' ? 'Conta de destino' : 'Conta de origem'}</label><select required value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })} className={inputClass}><option value="">Selecione uma conta ativa</option>{accounts.filter((account) => account.isActive).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div>
    <div><label className={labelClass}>Observações (opcional)</label><textarea rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} /></div>
    {error ? <ErrorAlert message={error} /> : null}<div className="flex justify-end gap-3"><button type="button" onClick={onCancel} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700">Cancelar</button><button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60">{saving ? 'Salvando...' : 'Salvar lançamento'}</button></div>
  </form>;
}

export function LancamentosPage({ onManageCategories }: { onManageCategories: () => void }) {
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [rows, setRows] = useState<FinancialTransaction[] | null>(null);
  const [loadingBase, setLoadingBase] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [month, setMonth] = useState(localDateInputValue().slice(0, 7));
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<FinancialTransaction | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const startDate = month ? `${month}-01` : undefined;
  const endDate = useMemo(() => {
    if (!month) return undefined;
    const [year, monthNumber] = month.split('-').map(Number);
    const lastDay = new Date(year, monthNumber, 0).getDate();
    return `${month}-${String(lastDay).padStart(2, '0')}`;
  }, [month]);

  const loadBase = async () => {
    setLoadingBase(true); setLoadError(null);
    try { const [nextAccounts, nextCategories, nextCards] = await Promise.all([listAccounts(), listCategories(), listCreditCards()]); setAccounts(nextAccounts); setCategories(nextCategories); setCards(nextCards); }
    catch (reason) { setLoadError(reason instanceof Error ? reason.message : 'Erro ao carregar contas e categorias.'); }
    finally { setLoadingBase(false); }
  };
  const loadRows = async () => {
    setLoadError(null);
    try { setRows(await listTransactions({ startDate, endDate, type: typeFilter || undefined, categoryId: categoryFilter || undefined, accountId: accountFilter || undefined, status: statusFilter === 'all' ? undefined : statusFilter })); }
    catch (reason) { setLoadError(reason instanceof Error ? reason.message : 'Erro ao carregar lançamentos.'); }
  };
  useEffect(() => { void loadBase(); }, []);
  useEffect(() => { void loadRows(); }, [startDate, endDate, typeFilter, categoryFilter, accountFilter, statusFilter]);

  const accountNames = useMemo(() => new Map(accounts.map((account) => [account.id, account.name])), [accounts]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const openNew = () => { setEditing(null); setActionError(null); setSuccess(null); setShowForm(true); };
  const formInitial: FormValue = editing ? { type: editing.transactionType === 'income' ? 'income' : 'expense', method: 'account', description: editing.description, amount: String(editing.amount), transactionDate: editing.transactionDate.slice(0, 10), categoryId: editing.categoryId ?? '', accountId: (editing.transactionType === 'income' ? editing.destinationAccountId : editing.sourceAccountId) ?? '', cardId: '', installmentsCount: '1', notes: editing.notes ?? '', requestId: '' } : blankForm();
  const submitForm = async (value: FormValue) => {
    setActionError(null); setSuccess(null);
    const isCardPurchase = !editing && value.type === 'expense' && value.method === 'card';
    if (isCardPurchase) {
      await createCreditCardPurchase({ cardId: value.cardId, description: value.description, amount: Number(value.amount), purchaseDate: value.transactionDate, categoryId: value.categoryId, installmentsCount: Number(value.installmentsCount), notes: value.notes.trim() || null, requestId: value.requestId });
    } else {
      const input = { type: value.type, description: value.description, amount: Number(value.amount), transactionDate: value.transactionDate, categoryId: value.categoryId, accountId: value.accountId, notes: value.notes.trim() || null };
      if (editing) await updateFinancialTransaction(editing.id, input); else await createFinancialTransaction(input);
    }
    setShowForm(false); setEditing(null); setSuccess(editing ? 'Lançamento atualizado.' : isCardPurchase ? 'Compra no cartão, parcelas e faturas confirmadas pelo Supabase.' : 'Lançamento cadastrado.');
    await Promise.all([loadRows(), loadBase()]);
  };
  const cancel = async (transaction: FinancialTransaction) => {
    if (!window.confirm(`Cancelar “${transaction.description}” de ${formatCurrency(transaction.amount)}? O registro será preservado no histórico e os saldos das contas relacionadas serão recalculados.`)) return;
    setBusyId(transaction.id); setActionError(null); setSuccess(null);
    try { await cancelFinancialTransaction(transaction.id); setSuccess('Lançamento cancelado; o histórico foi preservado.'); await Promise.all([loadRows(), loadBase()]); }
    catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Não foi possível cancelar o lançamento.'); }
    finally { setBusyId(null); }
  };
  const remove = async (transaction: FinancialTransaction) => {
    if (!window.confirm(`Excluir definitivamente “${transaction.description}” de ${formatCurrency(transaction.amount)}? Esta operação não poderá ser desfeita e os saldos relacionados serão recalculados. Lançamentos vinculados a faturas, compras ou planejamentos serão preservados.`)) return;
    setBusyId(transaction.id); setActionError(null); setSuccess(null);
    try { await permanentlyDeleteFinancialTransaction(transaction.id); setSuccess('Lançamento excluído definitivamente.'); await Promise.all([loadRows(), loadBase()]); }
    catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Não foi possível excluir o lançamento.'); }
    finally { setBusyId(null); }
  };

  return <div className="space-y-6"><PageHeader title="Lançamentos" description="Registre e acompanhe receitas e despesas." action={<div className="flex gap-2"><button type="button" onClick={onManageCategories} className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"><Tags className="h-4 w-4" />Categorias</button><button type="button" onClick={openNew} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" />Novo lançamento</button></div>} />
    {success ? <p role="status" className="text-sm text-emerald-700">{success}</p> : null}{actionError ? <ErrorAlert message={actionError} /> : null}{loadError ? <ErrorAlert message={loadError} /> : null}
    <section className="rounded-xl border border-neutral-200 bg-white p-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><div><label className={labelClass}>Mês</label><input lang="pt-BR" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={inputClass} /></div><div><label className={labelClass}>Tipo</label><select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={inputClass}><option value="">Todos</option><option value="income">Receitas</option><option value="expense">Despesas</option><option value="contribution">Aportes</option><option value="transfer">Transferências</option></select></div><div><label className={labelClass}>Categoria</label><select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className={inputClass}><option value="">Todas</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name} · {category.type === 'income' ? 'Receita' : 'Despesa'}</option>)}</select></div><div><label className={labelClass}>Conta</label><select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className={inputClass}><option value="">Todas</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div><div><label className={labelClass}>Status</label><select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} className={inputClass}><option value="active">Ativos</option><option value="cancelled">Cancelados</option><option value="all">Todos</option></select></div></div></section>
    {loadingBase && !rows ? <Loader label="Carregando lançamentos..." /> : null}
    {!rows && !loadError ? <Loader label="Carregando lançamentos..." /> : rows?.length === 0 ? <EmptyState icon={Tags} title="Nenhum lançamento neste período" description="Ajuste os filtros ou cadastre uma receita ou despesa." /> : rows ? <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white"><table className="w-full min-w-[900px] text-left text-sm"><thead className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500"><tr>{['Descrição','Valor','Categoria','Data','Conta / cartão','Tipo','Status',''].map((head) => <th key={head} className="px-4 py-3 font-medium">{head}</th>)}</tr></thead><tbody className="divide-y divide-neutral-100">{rows.map((row) => {
      const isIncome = row.transactionType === 'income';
      const isRegular = isIncome || row.transactionType === 'expense';
      const canMutate = !row.isCardPurchase && !row.invoiceId;
      const accountId = isIncome ? row.destinationAccountId : row.sourceAccountId;
      const category = row.categoryId ? categoryById.get(row.categoryId) : null;
      const canceled = row.status === 'cancelled';
      return <tr key={row.id} className={canceled ? 'bg-neutral-50 text-neutral-400' : ''}>
        <td className="px-4 py-3"><div className="font-medium text-neutral-900">{row.description}</div>{row.notes ? <div className="mt-0.5 max-w-56 truncate text-xs text-neutral-500" title={row.notes}>{row.notes}</div> : null}{row.isCardPurchase ? <span className="text-xs text-violet-700">Compra no cartão</span> : null}{row.invoiceId ? <span className="text-xs text-neutral-400">Fatura vinculada</span> : null}</td>
        <td className={`px-4 py-3 font-medium ${canceled ? 'line-through' : isIncome ? 'text-emerald-700' : row.transactionType === 'expense' ? 'text-rose-700' : 'text-neutral-700'}`}>{formatCurrency(row.amount)}</td>
        <td className="px-4 py-3">{category?.name ?? '—'}</td>
        <td className="px-4 py-3">{formatDate(row.transactionDate)}</td>
        <td className="px-4 py-3">{row.isCardPurchase ? `Cartão · ${row.paymentCardName ?? 'indisponível'}` : !isRegular && row.sourceAccountId && row.destinationAccountId ? `${accountNames.get(row.sourceAccountId) ?? 'Conta'} → ${accountNames.get(row.destinationAccountId) ?? 'Conta'}` : accountId ? accountNames.get(accountId) ?? 'Conta indisponível' : '—'}</td>
        <td className="px-4 py-3">{row.transactionType === 'income' ? 'Receita' : row.isCardPurchase ? 'Despesa · cartão' : row.transactionType === 'expense' ? 'Despesa' : row.transactionType === 'contribution' ? 'Aporte' : row.transactionType === 'transfer' ? 'Transferência' : row.transactionType}</td>
        <td className="px-4 py-3">{canceled ? 'Cancelado' : row.status || '—'}</td>
        <td className="px-4 py-3"><div className="flex items-center justify-end gap-1">
          {isRegular && !canceled && canMutate ? <button type="button" title="Editar lançamento" aria-label={`Editar lançamento ${row.description}`} onClick={() => { setEditing(row); setActionError(null); setShowForm(true); }} className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-emerald-700"><Pencil className="h-4 w-4" /></button> : null}
          {!canceled && canMutate ? <button type="button" title="Cancelar lançamento" aria-label={`Cancelar lançamento ${row.description}`} disabled={busyId === row.id} onClick={() => void cancel(row)} className="rounded-lg p-2 text-neutral-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"><Ban className="h-4 w-4" /></button> : null}
          {canMutate ? <button type="button" title="Excluir definitivamente" aria-label={`Excluir lançamento ${row.description}`} disabled={busyId === row.id} onClick={() => void remove(row)} className="rounded-lg p-2 text-neutral-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button> : null}
        </div></td>
      </tr>;
    })}</tbody></table></div> : null}
    {showForm ? <div className="fixed inset-0 z-40 flex items-center justify-center px-4"><button type="button" aria-label="Fechar formulário" className="absolute inset-0 bg-neutral-900/30" onClick={() => { setShowForm(false); setEditing(null); }} /><div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-xl"><h2 className="mb-5 text-lg font-semibold text-neutral-900">{editing ? 'Editar lançamento' : 'Novo lançamento'}</h2><TransactionForm key={editing?.id ?? 'new'} initial={formInitial} categories={categories} accounts={accounts} cards={cards} onManageCategories={onManageCategories} onSubmit={submitForm} onCancel={() => { setShowForm(false); setEditing(null); }} /></div></div> : null}
  </div>;
}

