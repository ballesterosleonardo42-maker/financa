import { useEffect, useState } from 'react';
import { Ban, CalendarClock, CreditCard, Pencil, Plus, ReceiptText, Trash2, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { MetricCard } from '@/components/ui/MetricCard';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loader } from '@/components/ui/Loader';
import { DateInput } from '@/components/ui/DateInput';
import { CardPurchaseForm } from '@/components/transactions/CardPurchaseForm';
import { formatCurrency, formatDate, localDateInputValue } from '@/lib/format';
import { cancelCreditCardPurchase, createCreditCard, createCreditCardPurchase, deactivateCreditCard, listCardInvoices, listCardPurchases, listCreditCards, listInvoicePayments, listInvoicePurchases, permanentlyDeleteCreditCardPurchase, reactivateCreditCard, registerCreditCardInvoicePayment, updateCreditCard } from '@/services/creditCardsService';
import { listCategories } from '@/services/categoriesService';
import { listAccounts } from '@/services/accountsService';
import type { CardPurchase, Category, CreditCard as CreditCardModel, CreditCardInput, CreditCardInvoice, CreditCardInvoicePayment, CreditCardInvoicePurchaseLine, CreditCardPurchaseInput, FinancialAccount } from '@/types';

const inputClass = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';
const labelClass = 'mb-1.5 block text-sm font-medium text-neutral-700';
type Tab = 'cards' | 'invoices' | 'purchases' | 'payments';

function invoiceStatusLabel(status: string): string {
  const labels: Record<string, string> = { open: 'Aberta', closed: 'Fechada', partially_paid: 'Parcialmente paga', paid: 'Paga', cancelled: 'Cancelada' };
  return labels[status.toLowerCase()] ?? 'Status indisponível';
}

function paymentStatusLabel(status: string): string {
  const labels: Record<string, string> = { pending: 'Pendente', completed: 'Concluído', paid: 'Pago', cancelled: 'Cancelado', failed: 'Falhou' };
  return labels[status.toLowerCase()] ?? 'Registrado';
}

function installmentStatusLabel(status: string): string {
  const labels: Record<string, string> = { pending: 'Pendente', paid: 'Paga', cancelled: 'Cancelada' };
  return labels[status.toLowerCase()] ?? 'Status indisponível';
}

function CardForm({ initial, onSubmit, onCancel }: { initial: CreditCardInput; onSubmit: (input: CreditCardInput) => Promise<void>; onCancel: () => void }) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(null);
    if (!form.name.trim() || !form.institution.trim()) return setError('Informe nome e instituicao financeira.');
    if (!/^\d{4}$/.test(form.lastFourDigits)) return setError('Informe somente os quatro ultimos digitos.');
    if (form.creditLimit !== null && (!Number.isFinite(form.creditLimit) || form.creditLimit < 0)) return setError('Informe um limite valido ou deixe-o nao definido.');
    if (![form.closingDay, form.dueDay].every((day) => Number.isInteger(day) && day >= 1 && day <= 31)) return setError('Fechamento e vencimento devem estar entre 1 e 31.');
    setSaving(true);
    try { await onSubmit(form); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Nao foi possivel salvar o cartao.'); }
    finally { setSaving(false); }
  };
  return <form onSubmit={(event) => void submit(event)} className="space-y-4"><div><label className={labelClass}>Nome de identificacao</label><input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} /></div><div><label className={labelClass}>Instituicao financeira</label><input required maxLength={100} value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} className={inputClass} /></div><div><label className={labelClass}>Ultimos quatro digitos</label><input required inputMode="numeric" autoComplete="off" maxLength={4} pattern="[0-9]{4}" value={form.lastFourDigits} onChange={(e) => setForm({ ...form, lastFourDigits: e.target.value.replace(/\D/g, '').slice(0, 4) })} className={inputClass} /></div><div><label className={labelClass}>Limite total (R$; vazio = nao definido)</label><input type="number" min="0" step="0.01" value={form.creditLimit ?? ''} onChange={(e) => setForm({ ...form, creditLimit: e.target.value === '' ? null : Number(e.target.value) })} className={inputClass} /></div><div className="grid grid-cols-2 gap-4"><div><label className={labelClass}>Dia de fechamento</label><input required type="number" min="1" max="31" value={form.closingDay} onChange={(e) => setForm({ ...form, closingDay: Number(e.target.value) })} className={inputClass} /></div><div><label className={labelClass}>Dia de vencimento</label><input required type="number" min="1" max="31" value={form.dueDay} onChange={(e) => setForm({ ...form, dueDay: Number(e.target.value) })} className={inputClass} /></div></div>{error ? <ErrorAlert message={error} /> : null}<div className="flex justify-end gap-3"><button type="button" onClick={onCancel} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700">Cancelar</button><button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{saving ? 'Salvando...' : 'Salvar cartao'}</button></div></form>;
}

function InvoicePaymentForm({ invoice, cardName, accounts, onCancel, onSubmit }: { invoice: CreditCardInvoice; cardName: string; accounts: FinancialAccount[]; onCancel: () => void; onSubmit: (input: { requestId: string; invoiceId: string; accountId: string; amount: number; paymentDate: string; notes: string | null }) => Promise<void> }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [accountId, setAccountId] = useState(accounts.find((account) => account.isActive)?.id ?? '');
  const [amount, setAmount] = useState(invoice.amountRemaining.toFixed(2));
  const [paymentDate, setPaymentDate] = useState(localDateInputValue());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(null); setSaving(true);
    try { await onSubmit({ requestId, invoiceId: invoice.id, accountId, amount: Number(amount.replace(',', '.')), paymentDate, notes: notes.trim() || null }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível registrar o pagamento.'); }
    finally { setSaving(false); }
  }
  return <form onSubmit={(event) => void submit(event)} className="space-y-4">
    <div className="rounded-lg bg-neutral-50 p-3 text-sm"><p><span className="text-neutral-500">Cartão:</span> {cardName}</p><p><span className="text-neutral-500">Fatura:</span> {referenceMonthLabel(invoice.referenceMonth)} · vence {formatDate(invoice.dueDate)}</p><p className="mt-1 font-medium">Saldo restante: {formatCurrency(invoice.amountRemaining)}</p></div>
    <label className="block"><span className={labelClass}>Conta financeira de origem</span><select required value={accountId} onChange={(event) => setAccountId(event.target.value)} className={inputClass}><option value="">Selecione uma conta</option>{accounts.filter((account) => account.isActive).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
    <div className="grid gap-4 sm:grid-cols-2"><label><span className={labelClass}>Valor do pagamento (R$)</span><input required type="number" min="0.01" max={invoice.amountRemaining} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className={inputClass} /></label><label><span className={labelClass}>Data do pagamento</span><DateInput required value={paymentDate} onChange={setPaymentDate} className={inputClass} /></label></div>
    <label className="block"><span className={labelClass}>Observações (opcional)</span><textarea maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} className={inputClass} rows={2} /></label>
    {error ? <ErrorAlert message={error} /> : null}
    <div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm">Cancelar</button><button type="submit" disabled={saving || !accountId || accounts.every((account) => !account.isActive)} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{saving ? 'Registrando...' : 'Confirmar pagamento'}</button></div>
  </form>;
}

function referenceMonthLabel(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date);
}

function InvoiceDetails({ invoice, cardName, onClose }: { invoice: CreditCardInvoice; cardName: string; onClose: () => void }) {
  const [purchases, setPurchases] = useState<CreditCardInvoicePurchaseLine[] | null>(null);
  const [payments, setPayments] = useState<CreditCardInvoicePayment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void Promise.all([listInvoicePurchases(invoice.id), listInvoicePayments(invoice.id)]).then(([invoicePurchases, invoicePayments]) => {
      if (active) { setPurchases(invoicePurchases); setPayments(invoicePayments); }
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Erro ao carregar detalhes da fatura.'); });
    return () => { active = false; };
  }, [invoice.id]);
  return <div className="fixed inset-0 z-40 flex items-center justify-center px-4">
    <button type="button" aria-label="Fechar detalhes" className="absolute inset-0 bg-neutral-900/30" onClick={onClose} />
    <section className="relative max-h-[90vh] w-full max-w-3xl space-y-5 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-xl">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-neutral-900">Fatura · {cardName}</h2><p className="text-sm capitalize text-neutral-500">{referenceMonthLabel(invoice.referenceMonth)} · vence {formatDate(invoice.dueDate)}</p></div><span className="rounded-full bg-neutral-100 px-3 py-1 text-xs text-neutral-600">{invoiceStatusLabel(invoice.status)}</span></div>
      {error ? <ErrorAlert message={error} /> : null}
      <div className="grid gap-3 sm:grid-cols-3"><MetricCard icon={ReceiptText} label="Valor da fatura" value={formatCurrency(invoice.totalAmount)} /><MetricCard icon={Wallet} label="Pago" value={formatCurrency(invoice.amountPaid)} accent="emerald" /><MetricCard icon={CalendarClock} label="Em aberto" value={formatCurrency(invoice.amountRemaining)} accent="rose" /></div>
      <div>
        <h3 className="mb-2 font-medium text-neutral-900">Compras desta fatura</h3>
        {purchases === null ? <Loader label="Carregando compras da fatura..." /> : purchases.length === 0 ? <p className="rounded-lg bg-neutral-50 p-4 text-sm text-neutral-500">Nenhuma compra vinculada às parcelas desta fatura.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-neutral-500"><th className="py-2 pr-3">Compra</th><th className="py-2 pr-3">Data da compra</th><th className="py-2 pr-3">Total da compra</th><th className="py-2 pr-3">Parcela(s)</th><th className="py-2 text-right">Valor ativo na fatura</th></tr></thead><tbody className="divide-y">{purchases.map((purchase) => {
          const cancelled = purchase.installments.length > 0 && purchase.installments.every((item) => item.status === 'cancelled');
          const billedAmount = purchase.installments.filter((item) => item.status !== 'cancelled').reduce((sum, item) => sum + item.amount, 0);
          return <tr key={purchase.purchaseId} className={cancelled ? 'text-neutral-400' : ''}><td className="py-2 pr-3">{purchase.description}{cancelled ? <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-xs">Cancelada</span> : null}</td><td className="py-2 pr-3">{formatDate(purchase.purchaseDate)}</td><td className={`py-2 pr-3 ${cancelled ? 'line-through' : ''}`}>{formatCurrency(purchase.totalAmount)}</td><td className="py-2 pr-3">{purchase.installments.map((item) => `${item.number}/${purchase.installmentsCount} (${installmentStatusLabel(item.status)})`).join(', ')}</td><td className={`py-2 text-right ${cancelled ? 'line-through' : ''}`}>{formatCurrency(billedAmount)}</td></tr>;
        })}</tbody></table></div>}
      </div>
      <div><h3 className="mb-2 font-medium text-neutral-900">Pagamentos registrados</h3>{payments === null ? <Loader label="Carregando pagamentos..." /> : payments.length === 0 ? <p className="rounded-lg bg-neutral-50 p-4 text-sm text-neutral-500">Nenhum pagamento registrado.</p> : <div className="space-y-2">{payments.map((payment) => <div key={payment.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-sm"><span>{formatDate(payment.paymentDate)} · {payment.accountName} · {paymentStatusLabel(payment.status)}</span><span className="font-medium">{formatCurrency(payment.amount)}</span></div>)}</div>}</div>
      <div className="flex justify-end"><button type="button" onClick={onClose} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700">Fechar</button></div>
    </section>
  </div>;
}

export function CartoesPage() {
  const [cards, setCards] = useState<CreditCardModel[] | null>(null);
  const [invoices, setInvoices] = useState<CreditCardInvoice[] | null>(null);
  const [purchases, setPurchases] = useState<CardPurchase[] | null>(null);
  const [payments, setPayments] = useState<CreditCardInvoicePayment[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('cards');
  const [showForm, setShowForm] = useState(false);
  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const [purchaseCardId, setPurchaseCardId] = useState<string | undefined>();
  const [editing, setEditing] = useState<CreditCardModel | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<CreditCardInvoice | null>(null);
  const [paymentInvoice, setPaymentInvoice] = useState<CreditCardInvoice | null>(null);
  const [cardFilter, setCardFilter] = useState('');
  const [busyPurchaseId, setBusyPurchaseId] = useState<string | null>(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [installmentsFilter, setInstallmentsFilter] = useState('');

  const load = async () => {
    setLoading(true); setLoadError(null);
    const results = await Promise.allSettled([listCreditCards(), listCardInvoices(), listCardPurchases(), listInvoicePayments(), listCategories(), listAccounts()]);
    const failures: string[] = [];
    if (results[0].status === 'fulfilled') setCards(results[0].value); else failures.push(results[0].reason instanceof Error ? results[0].reason.message : 'Cartoes indisponiveis.');
    if (results[1].status === 'fulfilled') setInvoices(results[1].value); else failures.push(results[1].reason instanceof Error ? results[1].reason.message : 'Faturas indisponiveis.');
    if (results[2].status === 'fulfilled') setPurchases(results[2].value); else failures.push(results[2].reason instanceof Error ? results[2].reason.message : 'Compras indisponiveis.');
    if (results[3].status === 'fulfilled') setPayments(results[3].value); else failures.push(results[3].reason instanceof Error ? results[3].reason.message : 'Pagamentos indisponiveis.');
    if (results[4].status === 'fulfilled') setCategories(results[4].value); else failures.push(results[4].reason instanceof Error ? results[4].reason.message : 'Categorias indisponiveis.');
    if (results[5].status === 'fulfilled') setAccounts(results[5].value); else failures.push(results[5].reason instanceof Error ? results[5].reason.message : 'Contas indisponiveis.');
    if (failures.length) setLoadError(failures.join(' '));
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const activeCards = (cards ?? []).filter((card) => card.isActive);
  const activeCardIds = new Set(activeCards.map((card) => card.id));
  const totalLimit = activeCards.some((card) => card.creditLimit === null) ? null : activeCards.reduce((sum, card) => sum + (card.creditLimit ?? 0), 0);
  const openInvoices = (invoices ?? []).filter((invoice) => activeCardIds.has(invoice.cardId) && !['paid', 'cancelled'].includes(invoice.status.toLowerCase()));
  const openAmountUnknown = openInvoices.some((invoice) => !Number.isFinite(invoice.totalAmount) || !Number.isFinite(invoice.amountPaid) || !Number.isFinite(invoice.amountRemaining));
  const unbilledCommitment = purchases?.filter((purchase) => purchase.status !== 'cancelled' && activeCardIds.has(purchase.cardId)).reduce((sum, purchase) => sum + purchase.installments.filter((item) => !item.invoiceId && item.status === 'pending').reduce((sub, item) => sub + item.amount, 0), 0) ?? null;
  const billedCommitment = openInvoices.reduce((sum, invoice) => sum + invoice.amountRemaining, 0);
  const committedLimit = purchases && invoices && !openAmountUnknown && unbilledCommitment !== null ? billedCommitment + unbilledCommitment : null;
  const availableLimit = totalLimit === null || committedLimit === null ? null : Math.max(0, totalLimit - committedLimit);
  const openTotal = openAmountUnknown ? null : openInvoices.reduce((sum, invoice) => sum + invoice.amountRemaining, 0);
  const nextInvoice = openInvoices.filter((invoice) => invoice.dueDate >= localDateInputValue()).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  const categoryOptions = [...new Set((purchases ?? []).map((purchase) => purchase.categoryName).filter((name): name is string => !!name))].sort();
  const purchaseRows = (purchases ?? []).filter((purchase) => (!cardFilter || purchase.cardId === cardFilter) && (!startDate || purchase.purchaseDate >= startDate) && (!endDate || purchase.purchaseDate <= endDate) && (!categoryFilter || purchase.categoryName === categoryFilter) && (!installmentsFilter || purchase.installmentsCount === Number(installmentsFilter)) && (!statusFilter || purchase.installments.some((item) => item.status === statusFilter)));
  const purchaseStatuses = [...new Set((purchases ?? []).flatMap((purchase) => purchase.installments.map((item) => item.status)).filter(Boolean))].sort();
  const installmentCounts = [...new Set((purchases ?? []).map((purchase) => purchase.installmentsCount))].sort((a, b) => a - b);
  const formInitial: CreditCardInput = editing ? { name: editing.name, institution: editing.institution, lastFourDigits: editing.lastFourDigits, creditLimit: editing.creditLimit, closingDay: editing.closingDay, dueDay: editing.dueDay } : { name: '', institution: '', lastFourDigits: '', creditLimit: 0, closingDay: 1, dueDay: 10 };

  const submitCard = async (input: CreditCardInput) => {
    setActionError(null); setSuccess(null);
    if (editing) await updateCreditCard(editing.id, input); else await createCreditCard(input);
    setShowForm(false); setEditing(null); setSuccess(editing ? 'Cartao atualizado.' : 'Cartao cadastrado.'); await load();
  };
  const deactivate = async (card: CreditCardModel) => {
    if (!window.confirm(`Desativar "${card.name}"? Faturas e historico serao preservados.`)) return;
    setActionError(null); setSuccess(null);
    try { await deactivateCreditCard(card.id); setSuccess('Cartao desativado; o historico foi preservado.'); await load(); }
    catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Nao foi possivel desativar o cartao.'); }
  };
  const reactivate = async (card: CreditCardModel) => {
    setActionError(null); setSuccess(null);
    try { await reactivateCreditCard(card.id); setSuccess('Cartao reativado.'); await load(); }
    catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Nao foi possivel reativar o cartao.'); }
  };
  const submitPurchase = async (input: CreditCardPurchaseInput) => {
    await createCreditCardPurchase(input);
    setShowPurchaseForm(false); setPurchaseCardId(undefined); setSuccess('Compra, parcelas e faturas confirmadas pelo Supabase.'); await load();
  };
  const cancelPurchase = async (purchase: CardPurchase) => {
    const activeInstallments = purchase.installments.filter((item) => item.status !== 'cancelled').length;
    const affectedInvoices = new Set(purchase.installments.map((item) => item.invoiceId).filter((id): id is string => !!id)).size;
    const impact = `Cancelar “${purchase.description}” de ${formatCurrency(purchase.totalAmount)}? ${activeInstallments} parcela(s) serão canceladas e ${affectedInvoices} fatura(s) terão seus totais recalculados. O limite será atualizado e a compra ficará no histórico como cancelada.`;
    const warning = ' Se houver parcela paga, fatura paga/parcialmente paga ou pagamento pendente/concluído em uma fatura afetada, o banco recusará a operação para preservar os saldos históricos.';
    if (!window.confirm(`${impact}${warning}`)) return;
    setBusyPurchaseId(purchase.id); setActionError(null); setSuccess(null);
    try {
      await cancelCreditCardPurchase(purchase.id);
      setSuccess('Compra cancelada; parcelas futuras removidas das faturas e histórico preservado.');
      await load();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Não foi possível cancelar a compra.');
    } finally {
      setBusyPurchaseId(null);
    }
  };
  const removePurchase = async (purchase: CardPurchase) => {
    const warning = `Excluir definitivamente “${purchase.description}” de ${formatCurrency(purchase.totalAmount)} e todas as parcelas? Essa ação apaga o histórico da compra e não pode ser desfeita. As faturas permanecem e terão seus valores recalculados; o banco recusará a operação se houver parcelas pagas ou pagamentos pendentes/concluídos nas faturas afetadas.`;
    if (!window.confirm(warning)) return;
    setBusyPurchaseId(purchase.id); setActionError(null); setSuccess(null);
    try {
      await permanentlyDeleteCreditCardPurchase(purchase.id);
      setSuccess('Compra e parcelas excluídas; faturas e limite foram recalculados.');
      await load();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Não foi possível excluir a compra.');
    } finally {
      setBusyPurchaseId(null);
    }
  };
  const submitPayment = async (input: { requestId: string; invoiceId: string; accountId: string; amount: number; paymentDate: string; notes: string | null }) => {
    await registerCreditCardInvoicePayment(input);
    setPaymentInvoice(null);
    setSuccess('Pagamento registrado. O saldo da conta e a fatura foram atualizados.');
    await load();
  };

  return <div className="space-y-6"><PageHeader title="Cartoes" description="Gerencie cartoes, faturas, compras e parcelas." action={<div className="flex gap-2"><button type="button" onClick={() => { setEditing(null); setShowForm(true); }} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" />Novo cartao</button><button type="button" onClick={() => { setPurchaseCardId(undefined); setShowPurchaseForm(true); }} className="inline-flex items-center gap-2 rounded-lg border border-violet-300 px-3 py-2 text-sm font-medium text-violet-700 hover:bg-violet-50"><Plus className="h-4 w-4" />Compra</button></div>} />
    {success ? <p role="status" className="text-sm text-emerald-700">{success}</p> : null}{actionError ? <ErrorAlert message={actionError} /> : null}{loadError ? <ErrorAlert message={loadError} /> : null}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><MetricCard icon={CreditCard} label="Limite total" value={totalLimit === null ? 'Não definido' : formatCurrency(totalLimit)} /><MetricCard icon={Wallet} label="Comprometido" value={committedLimit === null ? '—' : formatCurrency(committedLimit)} /><MetricCard icon={CreditCard} label="Limite disponível estimado" value={availableLimit === null ? '—' : formatCurrency(availableLimit)} accent="emerald" /><MetricCard icon={ReceiptText} label="Faturas em aberto" value={openTotal === null ? '—' : formatCurrency(openTotal)} accent="rose" /></div>
    <div className="flex flex-wrap gap-1 rounded-lg border border-neutral-200 bg-white p-1">{([{ id: 'cards', label: 'Cartoes' }, { id: 'invoices', label: 'Faturas' }, { id: 'purchases', label: 'Compras e parcelas' }, { id: 'payments', label: 'Pagamentos' }] as const).map((item) => <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === item.id ? 'bg-emerald-50 text-emerald-700' : 'text-neutral-500 hover:text-neutral-700'}`}>{item.label}</button>)}</div>
    {nextInvoice ? <p className="text-sm text-neutral-500">Proximo vencimento: <strong className="font-medium text-neutral-800">{formatDate(nextInvoice.dueDate)}</strong></p> : null}
    {loading ? <Loader label="Carregando cartoes e faturas..." /> : null}
    {tab === 'cards' && cards ? cards.length === 0 ? <EmptyState icon={CreditCard} title="Nenhum cartao cadastrado" description="Cadastre um cartao usando apenas os quatro ultimos digitos." /> : <div className="grid gap-4 md:grid-cols-2">{cards.map((card) => <article key={card.id} className={`rounded-xl border border-neutral-200 bg-white p-5 ${!card.isActive ? 'opacity-70' : ''}`}><div className="flex items-start gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-lg bg-violet-50 text-violet-700"><CreditCard className="h-5 w-5" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-neutral-900">{card.name}</h2><span className={`rounded-full px-2 py-0.5 text-xs ${card.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-500'}`}>{card.isActive ? 'Ativo' : 'Inativo'}</span></div><p className="mt-0.5 text-sm text-neutral-500">{card.institution} · •••• {card.lastFourDigits}</p></div><button type="button" title="Editar cartao" onClick={() => { setEditing(card); setShowForm(true); }} className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-emerald-700"><Pencil className="h-4 w-4" /></button></div><div className="mt-5 flex justify-between gap-3"><div><p className="text-xs text-neutral-500">Limite total</p><p className="font-semibold">{card.creditLimit === null ? 'Não definido' : formatCurrency(card.creditLimit)}</p></div><div className="text-right text-xs text-neutral-500"><p>Fecha dia {card.closingDay}</p><p>Vence dia {card.dueDay}</p></div></div>{card.isActive ? <div className="mt-4 flex items-center gap-4"><button type="button" onClick={() => { setPurchaseCardId(card.id); setShowPurchaseForm(true); }} className="text-sm font-medium text-violet-700 hover:text-violet-800">Compra</button><button type="button" onClick={() => void deactivate(card)} className="text-sm font-medium text-neutral-500 hover:text-red-600">Desativar cartao</button></div> : <button type="button" onClick={() => void reactivate(card)} className="mt-4 text-sm font-medium text-emerald-700 hover:text-emerald-800">Reativar cartao</button>}</article>)}</div> : null}
    {tab === 'invoices' && invoices ? invoices.length === 0 ? <EmptyState icon={ReceiptText} title="Nenhuma fatura disponível" description="As faturas serão listadas quando houver registros no banco." /> : <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b bg-neutral-50 text-xs text-neutral-500"><tr>{['Cartão','Referência','Fechamento','Vencimento','Total','Pago','Status',''].map((item) => <th key={item} className="px-4 py-3 font-medium">{item}</th>)}</tr></thead><tbody className="divide-y">{invoices.map((invoice) => { const card = cards?.find((item) => item.id === invoice.cardId); return <tr key={invoice.id}><td className="px-4 py-3">{card?.name ?? 'Cartão indisponível'}</td><td className="px-4 py-3 capitalize">{referenceMonthLabel(invoice.referenceMonth)}</td><td className="px-4 py-3">{formatDate(invoice.closingDate)}</td><td className="px-4 py-3">{formatDate(invoice.dueDate)}</td><td className="px-4 py-3 font-medium">{invoice.totalAmount > 0 ? formatCurrency(invoice.totalAmount) : '—'}</td><td className="px-4 py-3">{formatCurrency(invoice.amountPaid)}</td><td className="px-4 py-3">{invoiceStatusLabel(invoice.status)}</td><td className="px-4 py-3 text-right"><div className="flex justify-end gap-2"><button type="button" onClick={() => setSelectedInvoice(invoice)} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50">Detalhes</button>{invoice.amountRemaining > 0 && !["paid", "cancelled"].includes(invoice.status.toLowerCase()) ? <button type="button" onClick={() => setPaymentInvoice(invoice)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700">Registrar pagamento</button> : null}</div></td></tr>; })}</tbody></table></div> : null}
    {tab === 'purchases' ? <div className="space-y-4">
      <div className="flex justify-end"><button type="button" onClick={() => { setPurchaseCardId(cardFilter || undefined); setShowPurchaseForm(true); }} className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700"><Plus className="h-4 w-4" />Compra</button></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div><label className={labelClass}>Cartão</label><select value={cardFilter} onChange={(e) => setCardFilter(e.target.value)} className={inputClass}><option value="">Todos</option>{cards?.map((card) => <option key={card.id} value={card.id}>{card.name}</option>)}</select></div>
        <div><label className={labelClass}>De</label><DateInput value={startDate} onChange={setStartDate} className={inputClass} /></div>
        <div><label className={labelClass}>Até</label><DateInput value={endDate} onChange={setEndDate} className={inputClass} /></div>
        <div><label className={labelClass}>Categoria</label><select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className={inputClass}><option value="">Todas</option>{categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}</select></div>
        <div><label className={labelClass}>Status da parcela</label><select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputClass}><option value="">Todos</option>{purchaseStatuses.map((status) => <option key={status} value={status}>{installmentStatusLabel(status)}</option>)}</select></div>
        <div><label className={labelClass}>Parcelas</label><select value={installmentsFilter} onChange={(e) => setInstallmentsFilter(e.target.value)} className={inputClass}><option value="">Todas</option>{installmentCounts.map((count) => <option key={count} value={count}>{count}x</option>)}</select></div>
      </div>
      {!purchases?.length ? <EmptyState icon={ReceiptText} title="Nenhuma compra registrada" description="O histórico de compras aparecerá aqui." /> : purchaseRows.map((purchase) => {
        const card = cards?.find((item) => item.id === purchase.cardId);
        const cancelled = purchase.status === 'cancelled';
        const remaining = purchase.installments.filter((item) => item.status !== 'paid' && item.status !== 'cancelled').reduce((sum, item) => sum + item.amount, 0);
        return <div key={purchase.id} className="space-y-2">
          <details className={`rounded-xl border border-neutral-200 bg-white p-4 ${cancelled ? 'opacity-70' : ''}`}>
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
            <span><strong className={`font-medium text-neutral-900 ${cancelled ? 'line-through' : ''}`}>{purchase.description}</strong>{cancelled ? <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">Cancelada</span> : null}<span className="ml-2 text-sm text-neutral-500">{card?.name ?? 'Cartão'} · {formatDate(purchase.purchaseDate)} · {purchase.installmentsCount}x</span></span>
            <span className={`font-semibold ${cancelled ? 'line-through text-neutral-500' : ''}`}>{formatCurrency(purchase.totalAmount)}</span>
          </summary>
          <div className="mt-4 space-y-3 border-t pt-3">
            {purchase.categoryName ? <p className="text-sm text-neutral-500">Categoria: {purchase.categoryName}</p> : <p className="text-sm text-neutral-400">Categoria não disponível no vínculo de compra.</p>}
            {purchase.notes ? <p className="text-sm text-neutral-500">{purchase.notes}</p> : null}
            <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b text-xs text-neutral-500"><th className="py-2 pr-3">Parcela</th><th className="py-2 pr-3">Vencimento</th><th className="py-2 pr-3">Fatura</th><th className="py-2 pr-3">Status</th><th className="py-2 text-right">Valor</th></tr></thead><tbody className="divide-y">{purchase.installments.map((installment) => <tr key={installment.id} className={installment.status === 'cancelled' ? 'text-neutral-400' : ''}><td className="py-2 pr-3">{installment.number}/{purchase.installmentsCount}</td><td className="py-2 pr-3">{formatDate(installment.dueDate)}</td><td className="py-2 pr-3">{installment.invoiceId ? invoices?.find((invoice) => invoice.id === installment.invoiceId)?.referenceMonth ?? 'Fatura vinculada' : '—'}</td><td className="py-2 pr-3">{installmentStatusLabel(installment.status)}</td><td className={`py-2 text-right ${installment.status === 'cancelled' ? 'line-through' : ''}`}>{formatCurrency(installment.amount)}</td></tr>)}</tbody></table></div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-neutral-500">Saldo parcelado restante: {formatCurrency(remaining)}</p>
              {purchase.transactionId ? <div className="flex justify-end gap-2">{!cancelled ? <button type="button" title="Cancelar compra" aria-label={`Cancelar compra ${purchase.description}`} disabled={busyPurchaseId === purchase.id} onClick={() => void cancelPurchase(purchase)} className="inline-flex items-center gap-2 rounded-lg border border-rose-200 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Ban className="h-4 w-4" />{busyPurchaseId === purchase.id ? 'Processando...' : 'Cancelar compra'}</button> : null}<button type="button" title="Excluir compra definitivamente" aria-label={`Excluir compra ${purchase.description}`} disabled={busyPurchaseId === purchase.id} onClick={() => void removePurchase(purchase)} className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"><Trash2 className="h-4 w-4" />{busyPurchaseId === purchase.id ? 'Processando...' : 'Excluir definitivamente'}</button></div> : null}
              {purchase.transactionId ? <button type="button" title="Excluir compra definitivamente" aria-label={`Excluir compra ${purchase.description}`} disabled={busyPurchaseId === purchase.id} onClick={() => void removePurchase(purchase)} className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"><Trash2 className="h-4 w-4" />Excluir definitivamente</button> : null}
            </div>
          </div>
          </details>
          {purchase.transactionId ? <div className="flex flex-wrap justify-end gap-2">{!cancelled ? <button type="button" title="Cancelar compra" aria-label={`Cancelar compra ${purchase.description}`} disabled={busyPurchaseId === purchase.id} onClick={() => void cancelPurchase(purchase)} className="inline-flex items-center gap-2 rounded-lg border border-rose-200 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Ban className="h-4 w-4" />{busyPurchaseId === purchase.id ? 'Processando...' : 'Cancelar compra'}</button> : null}<button type="button" title="Excluir compra definitivamente" aria-label={`Excluir compra ${purchase.description}`} disabled={busyPurchaseId === purchase.id} onClick={() => void removePurchase(purchase)} className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"><Trash2 className="h-4 w-4" />{busyPurchaseId === purchase.id ? 'Processando...' : 'Excluir definitivamente'}</button></div> : null}
        </div>;
      })}
    </div> : null}
    {tab === 'payments' && payments ? payments.length === 0 ? <EmptyState icon={Wallet} title="Nenhum pagamento registrado" description="Pagamentos de faturas serão exibidos aqui quando houver registros." /> : <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white"><table className="w-full text-left text-sm"><thead className="border-b bg-neutral-50 text-xs text-neutral-500"><tr>{['Cartão','Data','Fatura','Conta debitada','Status','Valor','Observações'].map((item) => <th key={item} className="px-4 py-3 font-medium">{item}</th>)}</tr></thead><tbody className="divide-y">{payments.map((payment) => <tr key={payment.id}><td className="px-4 py-3">{cards?.find((card) => card.id === invoices?.find((invoice) => invoice.id === payment.invoiceId)?.cardId)?.name ?? 'Cartão'}</td><td className="px-4 py-3">{formatDate(payment.paymentDate)}</td><td className="px-4 py-3">{invoices?.find((invoice) => invoice.id === payment.invoiceId)?.referenceMonth ?? 'Fatura'}</td><td className="px-4 py-3">{payment.accountName}</td><td className="px-4 py-3">{paymentStatusLabel(payment.status)}</td><td className="px-4 py-3 font-medium">{formatCurrency(payment.amount)}</td><td className="px-4 py-3">{payment.notes ?? '—'}</td></tr>)}</tbody></table></div> : null}
    {showForm ? <div className="fixed inset-0 z-40 flex items-center justify-center px-4"><button type="button" aria-label="Fechar formulário" className="absolute inset-0 bg-neutral-900/30" onClick={() => { setShowForm(false); setEditing(null); }} /><div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-xl"><h2 className="mb-5 text-lg font-semibold">{editing ? 'Editar cartão' : 'Novo cartão'}</h2><CardForm key={editing?.id ?? 'new'} initial={formInitial} onSubmit={submitCard} onCancel={() => { setShowForm(false); setEditing(null); }} /></div></div> : null}
    {showPurchaseForm ? <div className="fixed inset-0 z-40 flex items-center justify-center px-4"><button type="button" aria-label="Fechar formulário de compra" className="absolute inset-0 bg-neutral-900/30" onClick={() => { setShowPurchaseForm(false); setPurchaseCardId(undefined); }} /><section className="relative max-h-[90vh] w-full max-w-xl space-y-5 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-xl"><h2 className="text-lg font-semibold text-neutral-900">Nova compra no cartão</h2><CardPurchaseForm cards={cards ?? []} categories={categories} initialCardId={purchaseCardId} onSubmit={submitPurchase} onCancel={() => { setShowPurchaseForm(false); setPurchaseCardId(undefined); }} /></section></div> : null}
    {paymentInvoice ? <div className="fixed inset-0 z-40 flex items-center justify-center px-4"><button type="button" aria-label="Fechar pagamento" className="absolute inset-0 bg-neutral-900/30" onClick={() => setPaymentInvoice(null)} /><section className="relative max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-xl"><h2 className="text-lg font-semibold text-neutral-900">Registrar pagamento da fatura</h2><InvoicePaymentForm key={paymentInvoice.id} invoice={paymentInvoice} cardName={cards?.find((card) => card.id === paymentInvoice.cardId)?.name ?? 'Cartão'} accounts={accounts} onSubmit={submitPayment} onCancel={() => setPaymentInvoice(null)} /></section></div> : null}
    {selectedInvoice ? <InvoiceDetails invoice={selectedInvoice} cardName={cards?.find((card) => card.id === selectedInvoice.cardId)?.name ?? 'Cartão'} onClose={() => setSelectedInvoice(null)} /> : null}
  </div>;
}
