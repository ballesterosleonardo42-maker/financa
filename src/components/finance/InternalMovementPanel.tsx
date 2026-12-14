import { useEffect, useState } from 'react';
import { Plus, Repeat2 } from 'lucide-react';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Loader } from '@/components/ui/Loader';
import { DateInput } from '@/components/ui/DateInput';
import { createInternalMovement, listTransactions } from '@/services/transactionsService';
import type { FinancialAccount, FinancialTransaction, InternalTransactionType } from '@/types';
import { formatCurrency, formatDate, localDateInputValue } from '@/lib/format';

const inputClass = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:bg-neutral-50';
const labelClass = 'mb-1.5 block text-sm font-medium text-neutral-700';

export function InternalMovementPanel({ accounts, onSaved }: { accounts: FinancialAccount[]; onSaved: () => Promise<void> }) {
  const [rows, setRows] = useState<FinancialTransaction[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [type, setType] = useState<InternalTransactionType>('transfer');
  const [sourceId, setSourceId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(localDateInputValue());
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const active = accounts.filter((account) => account.isActive);
  const source = active.find((account) => account.id === sourceId);
  const destination = active.find((account) => account.id === destinationId);
  const numericAmount = Number(amount.replace(',', '.'));

  const load = async () => {
    setLoadError(null);
    try {
      setRows(await listTransactions({ startDate, endDate, accountId: accountFilter, type: typeFilter }));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Erro ao carregar o histórico.');
    }
  };
  useEffect(() => { void load(); }, [startDate, endDate, accountFilter, typeFilter]);

  const openForm = () => {
    setActionError(null); setSuccess(null); setSourceId(''); setDestinationId('');
    setAmount(''); setDescription(''); setDate(localDateInputValue()); setType('transfer'); setShowForm(true);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setActionError(null); setSuccess(null);
    if (!source || !destination) return setActionError('Selecione as contas de origem e destino.');
    if (source.id === destination.id) return setActionError('Origem e destino precisam ser diferentes.');
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return setActionError('Informe um valor maior que zero.');
    if (type === 'contribution' && destination.accountType !== 'savings') return setActionError('O destino do aporte precisa ser uma caixinha.');
    if (!description.trim() || !date) return setActionError('Informe a data e a descrição.');
    if (source.currentBalance === null) return setActionError('O saldo atual da origem não está disponível.');
    if (numericAmount > source.currentBalance) return setActionError('O valor excede o saldo disponível na origem.');
    const label = type === 'contribution' ? 'aporte' : 'transferência';
    if (!window.confirm(`Confirmar ${label} de ${formatCurrency(numericAmount)} de “${source.name}” para “${destination.name}”?`)) return;
    setSaving(true);
    try {
      await createInternalMovement({ type, sourceAccountId: source.id, destinationAccountId: destination.id, amount: numericAmount, transactionDate: date, description });
      setShowForm(false); setSuccess(`${type === 'contribution' ? 'Aporte' : 'Transferência'} registrada.`);
      await onSaved(); await load();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Não foi possível registrar a movimentação.');
    } finally { setSaving(false); }
  };

  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  return <section className="space-y-4 rounded-xl border border-neutral-200 bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold text-neutral-900">Movimentações</h2><p className="text-sm text-neutral-500">Aportes e transferências entre suas contas.</p></div><button type="button" onClick={openForm} disabled={active.length < 2} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"><Plus className="h-4 w-4" /> Nova movimentação</button></div>
    {success ? <p role="status" className="text-sm text-emerald-700">{success}</p> : null}
    {actionError && !showForm ? <ErrorAlert message={actionError} /> : null}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div><label className={labelClass}>De</label><DateInput value={startDate} onChange={setStartDate} className={inputClass} /></div>
      <div><label className={labelClass}>Até</label><DateInput value={endDate} onChange={setEndDate} className={inputClass} /></div>
      <div><label className={labelClass}>Conta</label><select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className={inputClass}><option value="">Todas</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
      <div><label className={labelClass}>Tipo</label><select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={inputClass}><option value="">Todos</option><option value="contribution">Aportes</option><option value="transfer">Transferências</option><option value="income">Receitas</option><option value="expense">Despesas</option></select></div>
    </div>
    {loadError ? <ErrorAlert message={loadError} /> : null}
    {!rows && !loadError ? <Loader label="Carregando movimentações..." /> : rows?.length === 0 ? <p className="rounded-lg bg-neutral-50 p-5 text-center text-sm text-neutral-500">Nenhuma movimentação encontrada.</p> : rows ? <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="border-b border-neutral-200 text-xs text-neutral-500"><tr>{['Data','Descrição','Tipo','Origem','Destino','Valor'].map((h) => <th key={h} className="py-3 pr-3 font-medium">{h}</th>)}</tr></thead><tbody className="divide-y divide-neutral-100">{rows.map((row) => <tr key={row.id} className={row.status === 'cancelled' ? 'text-neutral-400' : 'text-neutral-700'}><td className="py-3 pr-3">{formatDate(row.transactionDate)}</td><td className="py-3 pr-3">{row.description || '—'}{row.status === 'cancelled' ? <span className="ml-2 text-xs">Cancelada</span> : null}</td><td className="py-3 pr-3">{row.transactionType === 'contribution' ? 'Aporte' : row.transactionType === 'transfer' ? 'Transferência' : row.transactionType === 'income' ? 'Receita' : row.transactionType === 'expense' ? 'Despesa' : row.transactionType}</td><td className="py-3 pr-3">{row.sourceAccountId ? accountNames.get(row.sourceAccountId) ?? 'Conta indisponível' : '—'}</td><td className="py-3 pr-3">{row.destinationAccountId ? accountNames.get(row.destinationAccountId) ?? 'Conta indisponível' : '—'}</td><td className="py-3 text-right font-medium">{formatCurrency(row.amount)}</td></tr>)}</tbody></table></div> : null}
    {showForm ? <div className="fixed inset-0 z-40 flex items-center justify-center px-4"><button type="button" aria-label="Fechar formulário" className="absolute inset-0 bg-neutral-900/30" onClick={() => setShowForm(false)} /><form onSubmit={submit} className="relative max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-xl">
      <div className="flex items-center gap-2"><Repeat2 className="h-5 w-5 text-emerald-600" /><h2 className="text-lg font-semibold text-neutral-900">Nova movimentação</h2></div>
      <div><label className={labelClass}>Tipo</label><select value={type} onChange={(e) => setType(e.target.value as InternalTransactionType)} className={inputClass}><option value="transfer">Transferência</option><option value="contribution">Aporte para caixinha</option></select><p className="mt-1 text-xs text-neutral-500">Retiradas de caixinhas são registradas como transferência.</p></div>
      <div className="grid gap-4 sm:grid-cols-2"><div><label className={labelClass}>Origem</label><select required value={sourceId} onChange={(e) => setSourceId(e.target.value)} className={inputClass}><option value="">Selecione</option>{active.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currentBalance === null ? 'saldo indisponível' : formatCurrency(a.currentBalance)}</option>)}</select></div><div><label className={labelClass}>Destino</label><select required value={destinationId} onChange={(e) => setDestinationId(e.target.value)} className={inputClass}><option value="">Selecione</option>{active.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div></div>
      <div className="grid gap-4 sm:grid-cols-2"><div><label className={labelClass}>Valor (R$)</label><input required type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} /></div><div><label className={labelClass}>Data</label><DateInput required value={date} onChange={setDate} className={inputClass} /></div></div>
      <div><label className={labelClass}>Descrição</label><input required maxLength={160} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} placeholder="Ex.: Reserva mensal" /></div>
      {actionError ? <ErrorAlert message={actionError} /> : null}<div className="flex justify-end gap-3"><button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:bg-neutral-50">Cancelar</button><button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60">{saving ? 'Registrando...' : 'Revisar e confirmar'}</button></div>
    </form></div> : null}
  </section>;
}

