import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, ArrowDownToLine, CalendarClock, CircleCheck, CreditCard, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react';
import { ModuleShell } from '@/components/ModuleShell';
import { MonthNav } from '@/components/ui/MonthNav';
import { MetricCard } from '@/components/ui/MetricCard';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Loader } from '@/components/ui/Loader';
import { DateInput } from '@/components/ui/DateInput';
import { useMonth } from '@/hooks/useMonth';
import { formatCurrency, formatDate, localDateInputValue } from '@/lib/format';
import { listCardInstallments, listMonthlyViewRows, listScheduledEntries, listScheduledOccurrences, permanentlyDeleteScheduledEntry, saveScheduledEntry, setScheduledEntryActive, type DataRow } from '@/services/budgetPlanningService';
import { listCategories } from '@/services/categoriesService';
import { listAccounts } from '@/services/accountsService';
import type { Category, FinancialAccount } from '@/types';
import type { RecurrenceType, ScheduledEntryType } from '@/services/budgetPlanningService';

const field = (row: DataRow, ...keys: string[]) => {
  for (const key of keys) if (row[key] !== undefined && row[key] !== null) return row[key];
  return null;
};
const dateInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const inputClass = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';
const labelClass = 'mb-1.5 block text-sm font-medium text-neutral-700';

interface ScheduledFormValue {
  description: string;
  amount: number;
  categoryId: string | null;
  entryType: ScheduledEntryType;
  sourceAccountId: string | null;
  destinationAccountId: string | null;
  recurrenceType: RecurrenceType;
  recurrenceInterval: number;
  startDate: string;
  endDate: string | null;
  dayOfMonth: number | null;
  notes: string | null;
}

function ScheduledEntryForm({ initial, categories, accounts, onSave, onCancel }: { initial: ScheduledFormValue; categories: Category[]; accounts: FinancialAccount[]; onSave: (input: ScheduledFormValue) => Promise<void>; onCancel: () => void }) {
  const [description, setDescription] = useState(initial.description);
  const [amount, setAmount] = useState(String(initial.amount));
  const [entryType, setEntryType] = useState<ScheduledEntryType>(initial.entryType);
  const [categoryId, setCategoryId] = useState(initial.categoryId ?? '');
  const [accountId, setAccountId] = useState(initial.entryType === 'income' ? initial.destinationAccountId ?? '' : initial.sourceAccountId ?? '');
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>(initial.recurrenceType);
  const [recurrenceInterval, setRecurrenceInterval] = useState(String(initial.recurrenceInterval));
  const [startDate, setStartDate] = useState(initial.startDate);
  const [endDate, setEndDate] = useState(initial.endDate ?? '');
  const [dayOfMonth, setDayOfMonth] = useState(initial.dayOfMonth ? String(initial.dayOfMonth) : '');
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const matchingCategories = categories.filter((category) => category.type === (entryType === 'income' ? 'income' : 'expense'));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    const value = Number(amount.replace(',', '.'));
    const interval = Number(recurrenceInterval);
    const day = dayOfMonth ? Number(dayOfMonth) : null;
    if (!description.trim()) return setError('Informe uma descrição.');
    if (!Number.isFinite(value) || value < 0) return setError('O valor deve ser igual ou maior que zero.');
    if (!Number.isInteger(interval) || interval <= 0) return setError('O intervalo da recorrência deve ser maior que zero.');
    if (!startDate || (endDate && endDate < startDate)) return setError('Confira as datas de início e término.');
    if (day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) return setError('O dia do mês deve estar entre 1 e 31.');
    if (!accountId || !accounts.some((account) => account.id === accountId && account.isActive)) return setError('Selecione uma conta ativa.');
    if (entryType !== 'contribution' && categoryId && !matchingCategories.some((category) => category.id === categoryId)) return setError('Selecione uma categoria compatível com o tipo do compromisso.');
    setSaving(true);
    try {
      await onSave({ description: description.trim(), amount: value, categoryId: entryType === 'contribution' ? null : categoryId || null,
        entryType, sourceAccountId: entryType === 'income' ? null : accountId, destinationAccountId: entryType === 'income' ? accountId : null,
        recurrenceType, recurrenceInterval: interval, startDate, endDate: endDate || null, dayOfMonth: day, notes: notes.trim() || null });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o modelo.'); }
    finally { setSaving(false); }
  }

  return <form onSubmit={submit} className="mt-4 grid gap-3 rounded-lg bg-neutral-50 p-4">
    <label><span className={labelClass}>Descrição</span><input required maxLength={160} value={description} onChange={(event) => setDescription(event.target.value)} className={inputClass} /></label>
    <div className="grid gap-3 sm:grid-cols-2"><label><span className={labelClass}>Tipo</span><select value={entryType} onChange={(event) => { setEntryType(event.target.value as ScheduledEntryType); setAccountId(''); setCategoryId(''); }} className={inputClass}><option value="income">Recebimento</option><option value="expense">Despesa</option><option value="contribution">Aporte</option></select></label><label><span className={labelClass}>Valor (R$)</span><input required min="0" step="0.01" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} className={inputClass} /></label></div>
    {entryType !== 'contribution' ? <label><span className={labelClass}>Categoria (opcional)</span><select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className={inputClass}><option value="">Sem categoria</option>{matchingCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>{matchingCategories.length === 0 ? <span className="mt-1 block text-xs text-amber-700">Nenhuma categoria compatível. Cadastre uma categoria de {entryType === 'income' ? 'receita' : 'despesa'} no módulo Categorias.</span> : null}</label> : null}
    <label><span className={labelClass}>{entryType === 'income' ? 'Conta de destino' : 'Conta de origem'}</span><select required value={accountId} onChange={(event) => setAccountId(event.target.value)} className={inputClass}><option value="">Selecione uma conta ativa</option>{accounts.filter((account) => account.isActive).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
    <div className="grid gap-3 sm:grid-cols-2"><label><span className={labelClass}>Frequência</span><select value={recurrenceType} onChange={(event) => setRecurrenceType(event.target.value as RecurrenceType)} className={inputClass}><option value="monthly">Mensal</option><option value="weekly">Semanal</option><option value="yearly">Anual</option></select></label><label><span className={labelClass}>A cada</span><div className="flex items-center gap-2"><input required min="1" step="1" type="number" value={recurrenceInterval} onChange={(event) => setRecurrenceInterval(event.target.value)} className={inputClass} /><span className="text-sm text-neutral-500">{recurrenceType === 'monthly' ? 'mês(es)' : recurrenceType === 'weekly' ? 'semana(s)' : 'ano(s)'}</span></div></label></div>
    <div className="grid gap-3 sm:grid-cols-3"><label><span className={labelClass}>Início</span><DateInput required value={startDate} onChange={setStartDate} className={inputClass} /></label><label><span className={labelClass}>Término (opcional)</span><DateInput value={endDate} onChange={setEndDate} className={inputClass} /></label><label><span className={labelClass}>Dia do mês (opcional)</span><input min="1" max="31" type="number" value={dayOfMonth} onChange={(event) => setDayOfMonth(event.target.value)} className={inputClass} /></label></div>
    <label><span className={labelClass}>Observações</span><input maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} className={inputClass} /></label>
    {error ? <ErrorAlert message={error} /> : null}<div className="flex gap-2"><button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{saving ? 'Salvando…' : 'Salvar modelo'}</button><button type="button" onClick={onCancel} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700">Cancelar</button></div>
  </form>;
}

export function PlanejamentoPage() {
  const month = useMonth();
  const start = dateInput(new Date(month.date.getFullYear(), month.date.getMonth(), 1));
  const end = dateInput(new Date(month.date.getFullYear(), month.date.getMonth() + 1, 0));
  const [entries, setEntries] = useState<DataRow[]>([]);
  const [occurrences, setOccurrences] = useState<DataRow[]>([]);
  const [installments, setInstallments] = useState<DataRow[]>([]);
  const [budgetForecast, setBudgetForecast] = useState<DataRow[]>([]);
  const [installmentForecast, setInstallmentForecast] = useState<DataRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<DataRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const referenceMonth = start;
      const [scheduled, plannedDates, cardParts, budgetRows, installmentRows, cats, accountRows] = await Promise.all([
        listScheduledEntries(), listScheduledOccurrences(start, end), listCardInstallments(start, end),
        listMonthlyViewRows('monthly_financial_overview', referenceMonth), listMonthlyViewRows('monthly_installment_summary', referenceMonth), listCategories(), listAccounts(),
      ]);
      setEntries(scheduled); setOccurrences(plannedDates); setInstallments(cardParts); setBudgetForecast(budgetRows); setInstallmentForecast(installmentRows); setCategories(cats); setAccounts(accountRows);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível carregar o planejamento.'); }
    finally { setLoading(false); }
  }, [end, start]);
  useEffect(() => { void load(); }, [load]);

  const today = localDateInputValue();
  const upcomingIncome = occurrences.filter((row) => row.entry_type === 'income' && !row.transaction_id && String(row.scheduled_date ?? '') >= today).sort((a, b) => String(a.scheduled_date).localeCompare(String(b.scheduled_date)))[0];
  const confirmedCount = occurrences.filter((row) => Boolean(row.transaction_id)).length;
  const predictedCount = occurrences.filter((row) => !row.transaction_id).length;
  const predictedEvents = useMemo(() => [
    ...occurrences.map((row) => ({ date: String(row.scheduled_date ?? ''), title: String(row.description ?? 'Compromisso previsto'), amount: Number(row.amount ?? 0), type: String(row.entry_type ?? ''), status: row.transaction_id ? 'Confirmado' : 'Previsto', origin: 'Planejamento' })),
    ...installments.map((row) => {
      const purchase = row.purchase as DataRow | null;
      const invoice = row.invoice as DataRow | null;
      return { date: String(row.due_date ?? ''), title: String(purchase?.description ?? 'Parcela do cartão'), amount: Number(row.amount ?? 0), type: 'expense', status: String(row.status ?? 'Previsto'), origin: `Cartão · fatura ${String(invoice?.reference_month ?? '')}` };
    }),
  ].filter((item) => item.date).sort((a, b) => a.date.localeCompare(b.date)), [installments, occurrences]);
  const upcomingCommitment = predictedEvents.find((item) => item.type !== 'income' && item.date >= today && item.status !== 'paid' && item.status !== 'cancelled');
  const incomeLabel = upcomingIncome ? `${formatDate(String(upcomingIncome.scheduled_date))} · ${formatCurrency(Number(upcomingIncome.amount ?? 0))}` : '—';

  const formInitial: ScheduledFormValue = editing ? {
    description: String(editing.description ?? ''), amount: Number(editing.amount ?? 0),
    categoryId: editing.category_id ? String(editing.category_id) : null, entryType: editing.entry_type as ScheduledEntryType,
    sourceAccountId: editing.source_account_id ? String(editing.source_account_id) : null,
    destinationAccountId: editing.destination_account_id ? String(editing.destination_account_id) : null,
    recurrenceType: editing.recurrence_type as RecurrenceType, recurrenceInterval: Number(editing.recurrence_interval ?? 1),
    startDate: String(editing.start_date ?? dateInput(month.date)).slice(0, 10), endDate: editing.end_date ? String(editing.end_date).slice(0, 10) : null,
    dayOfMonth: editing.day_of_month ? Number(editing.day_of_month) : null, notes: editing.notes ? String(editing.notes) : null,
  } : { description: '', amount: 0, categoryId: null, entryType: 'expense', sourceAccountId: null, destinationAccountId: null, recurrenceType: 'monthly', recurrenceInterval: 1, startDate: dateInput(month.date), endDate: null, dayOfMonth: null, notes: null };

  async function submitEntry(value: ScheduledFormValue) {
    setError('');
    await saveScheduledEntry({ id: editing?.id ? String(editing.id) : undefined, ...value });
    setShowForm(false); setEditing(null); await load();
  }

  async function toggleEntry(row: DataRow) {
    try { await setScheduledEntryActive(String(row.id), row.is_active === false); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar o compromisso.'); }
  }

  async function removeEntry(row: DataRow) {
    const description = String(row.description ?? 'este modelo');
    if (!window.confirm(`Excluir definitivamente “${description}”? A operação não pode ser desfeita. Ocorrências com histórico impedem a exclusão.`)) return;
    try { await permanentlyDeleteScheduledEntry(String(row.id)); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível excluir o modelo.'); }
  }

  return <ModuleShell title="Planejamento" description="Acompanhe recebimentos e compromissos previstos sem registrá-los como movimentos efetivos."
    toolbar={<div className="flex items-center gap-3"><MonthNav label={month.label} onPrev={month.prev} onNext={month.next} /><button type="button" onClick={() => { setShowForm((open) => !open); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" />Novo compromisso recorrente</button></div>}>
    {error && <ErrorAlert message={error} />}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><MetricCard icon={ArrowDownToLine} label="Próximo recebimento previsto" value={incomeLabel} accent="emerald" /><MetricCard icon={CalendarClock} label="Próximo compromisso" value={upcomingCommitment ? `${formatDate(upcomingCommitment.date)} · ${formatCurrency(upcomingCommitment.amount)}` : '—'} accent="rose" /><MetricCard icon={ListChecks} label="Previstos no mês" value={String(predictedCount + installments.filter((row) => row.status !== 'paid' && row.status !== 'cancelled').length)} /><MetricCard icon={CircleCheck} label="Ocorrências vinculadas a lançamento" value={String(confirmedCount)} accent="emerald" /></div>

    <section className="rounded-xl border border-neutral-200 bg-white p-5"><div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-semibold text-neutral-900">Calendário de compromissos</h2><p className="mt-1 text-xs text-neutral-500">Ocorrências previstas e parcelas com vencimento em {month.label}.</p></div><CalendarClock className="h-5 w-5 text-emerald-600" /></div>
      {loading ? <div className="py-8"><Loader /></div> : predictedEvents.length === 0 ? <p className="mt-5 text-sm text-neutral-500">Nenhum compromisso previsto ou parcela de cartão para este mês.</p> : <div className="mt-4 divide-y divide-neutral-100">{predictedEvents.map((item, index) => <div key={`${item.origin}-${item.date}-${index}`} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="flex min-w-0 items-start gap-3"><div className={`mt-0.5 rounded-lg p-2 ${item.type === 'income' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>{item.origin === 'Planejamento' ? <CalendarClock className="h-4 w-4" /> : <CreditCard className="h-4 w-4" />}</div><div><p className="text-sm font-medium text-neutral-900">{item.title}</p><p className="text-xs text-neutral-500">{formatDate(item.date)} · {item.origin}</p></div></div><div className="text-right"><p className={`text-sm font-semibold ${item.type === 'income' ? 'text-emerald-700' : 'text-neutral-900'}`}>{item.type === 'income' ? '+' : '−'} {formatCurrency(item.amount)}</p><p className="text-xs text-neutral-500">{item.status}</p></div></div>)}</div>}
      <p className="mt-4 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-600">Confira as datas previstas e os lançamentos já registrados para organizar os próximos compromissos.</p>
    </section>

    <section className="grid gap-4 lg:grid-cols-2"><div className="rounded-xl border border-neutral-200 bg-white p-5"><h2 className="text-sm font-semibold text-neutral-900">Modelos recorrentes cadastrados</h2>{showForm && <ScheduledEntryForm key={editing?.id ? String(editing.id) : 'new'} initial={formInitial} categories={categories} accounts={accounts} onSave={submitEntry} onCancel={() => { setShowForm(false); setEditing(null); }} />}{loading ? <div className="py-6"><Loader /></div> : entries.length ? <div className="mt-3 divide-y divide-neutral-100">{entries.map((row) => <div key={String(row.id)} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${row.is_active === false ? 'opacity-50' : ''}`}><div><p className="text-sm font-medium text-neutral-900">{String(row.description ?? 'Compromisso')}</p><p className="text-xs text-neutral-500">{row.entry_type === 'income' ? 'Recebimento' : row.entry_type === 'contribution' ? 'Aporte' : 'Despesa'} Â· {row.recurrence_type === 'weekly' ? 'Semanal' : row.recurrence_type === 'yearly' ? 'Anual' : 'Mensal'}{row.day_of_month ? ` · dia ${String(row.day_of_month)}` : ''}{row.start_date ? ` · desde ${formatDate(String(row.start_date))}` : ''}</p></div><div className="flex items-center gap-3"><span className="text-sm font-semibold">{formatCurrency(Number(row.amount ?? 0))}</span><button title="Editar" onClick={() => { setEditing(row); setShowForm(true); }} className="rounded-md p-2 text-neutral-500 hover:bg-neutral-100"><Pencil className="h-4 w-4" /></button><button title={row.is_active === false ? 'Reativar' : 'Desativar'} onClick={() => void toggleEntry(row)} className="rounded-md p-2 text-neutral-500 hover:bg-neutral-100"><Archive className="h-4 w-4" /></button><button title="Excluir definitivamente" onClick={() => void removeEntry(row)} className="rounded-md p-2 text-neutral-500 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4" /></button></div></div>)}</div> : <p className="mt-3 text-sm text-neutral-500">Nenhum modelo recorrente cadastrado.</p>}</div>
      <div className="rounded-xl border border-neutral-200 bg-white p-5"><h2 className="text-sm font-semibold text-neutral-900">Previsão do orçamento</h2><p className="mt-1 text-xs text-neutral-500">Consulte o orçamento mensal e as parcelas do cartão ao lado dos compromissos previstos.</p><div className="mt-4 space-y-3">{budgetForecast.length ? budgetForecast.map((row, index) => <div key={String(row.monthly_budget_id ?? index)} className="flex justify-between gap-3 text-sm"><span className="text-neutral-600">Orçamento {String(row.status ?? 'mensal')}</span><span className="font-medium">{row.planned_amount !== undefined ? formatCurrency(Number(row.planned_amount)) : 'Disponível'}</span></div>) : <p className="text-sm text-neutral-500">Sem previsão de orçamento mensal registrada para este mês.</p>}{installmentForecast.map((row, index) => <div key={index} className="flex justify-between gap-3 text-sm"><span className="text-neutral-600">Parcelas previstas {String(row.reference_month ?? '')}</span><span className="font-medium">{row.installment_count !== undefined ? `${String(row.installment_count)} parcelas` : 'Disponível'}</span></div>)}</div><p className="mt-4 text-xs text-neutral-500">Compromissos previstos, lançamentos confirmados e parcelas são exibidos separadamente.</p></div></section>
  </ModuleShell>;
}
