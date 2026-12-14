import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarClock, CircleDollarSign, Coins, LayoutList, PiggyBank, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { Loader } from '@/components/ui/Loader';
import { listAccounts } from '@/services/accountsService';
import { listPiggyBanks } from '@/services/goalsService';
import { fetchMonthlyTransactionTotals, type MonthlyTransactionTotals } from '@/services/transactionsService';
import { listCardInstallments, listScheduledOccurrences, listMonthBudget, type DataRow } from '@/services/budgetPlanningService';
import type { FinancialAccount, PiggyBank as PiggyBankModel } from '@/types';
import { formatCurrency, formatDate, localDateInputValue } from '@/lib/format';

function MetricCard({ icon: Icon, label, value, accent = 'neutral' }: { icon: LucideIcon; label: string; value: string; accent?: 'emerald' | 'rose' | 'neutral' }) {
  const accents = { emerald: 'bg-emerald-50 text-emerald-600', rose: 'bg-rose-50 text-rose-600', neutral: 'bg-neutral-100 text-neutral-500' };
  return <div className="rounded-xl border border-neutral-200 bg-white p-5"><div className="flex items-center gap-3"><div className={`flex h-9 w-9 items-center justify-center rounded-lg ${accents[accent]}`}><Icon className="h-[18px] w-[18px]" /></div><p className="text-sm text-neutral-500">{label}</p></div><p className="mt-3 text-2xl font-semibold tracking-tight text-neutral-900">{value}</p></div>;
}

function isoDate(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
function itemStatus(row: DataRow) { return row.transaction_id ? 'Confirmado' : 'Previsto'; }

export function DashboardPage() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<FinancialAccount[] | null>(null);
  const [piggyBanks, setPiggyBanks] = useState<PiggyBankModel[] | null>(null);
  const [monthlyTotals, setMonthlyTotals] = useState<MonthlyTransactionTotals | null>(null);
  const [cardInstallments, setCardInstallments] = useState<DataRow[] | null>(null);
  const [upcomingInstallments, setUpcomingInstallments] = useState<DataRow[] | null>(null);
  const [upcomingOccurrences, setUpcomingOccurrences] = useState<DataRow[] | null>(null);
  const [monthBudget, setMonthBudget] = useState<{ items: DataRow[]; budgets: DataRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const today = localDateInputValue();
    const date = new Date(`${today}T12:00:00`);
    const future = new Date(date); future.setDate(future.getDate() + 30);
    const horizonEnd = isoDate(future);
    const month = today.slice(0, 7);
    const [year, monthNumber] = month.split('-').map(Number);
    const monthStart = `${month}-01`;
    const monthEnd = isoDate(new Date(year, monthNumber, 0));
    void Promise.allSettled([
      listAccounts(), listPiggyBanks(), fetchMonthlyTransactionTotals(monthStart, monthEnd),
      listCardInstallments(monthStart, monthEnd), listCardInstallments(today, horizonEnd),
      listScheduledOccurrences(today, horizonEnd), listMonthBudget(monthStart),
    ]).then((results) => {
      if (!active) return;
      const failures: string[] = [];
      const read = <T,>(index: number, label: string, setter: (value: T) => void) => {
        const result = results[index];
        if (result.status === 'fulfilled') setter(result.value as T);
        else failures.push(`${label}: ${result.reason instanceof Error ? result.reason.message : 'não foi possível carregar.'}`);
      };
      read<FinancialAccount[]>(0, 'Contas', setAccounts);
      read<PiggyBankModel[]>(1, 'Caixinhas', setPiggyBanks);
      read<MonthlyTransactionTotals>(2, 'Movimentações realizadas', setMonthlyTotals);
      read<DataRow[]>(3, 'Parcelas do mês', setCardInstallments);
      read<DataRow[]>(4, 'Próximas parcelas', setUpcomingInstallments);
      read<DataRow[]>(5, 'Compromissos futuros', setUpcomingOccurrences);
      read<{ items: DataRow[]; budgets: DataRow[] }>(6, 'Orçamento mensal', (budget) => setMonthBudget({ items: budget.items, budgets: budget.budgets }));
      setError(failures.length ? failures.join(' ') : null);
    });
    return () => { active = false; };
  }, []);

  const firstName = user?.name.split(' ')[0] ?? 'usuário';
  const loading = !accounts && !error;
  const activeAccounts = (accounts ?? []).filter((account) => account.isActive);
  const activePiggyBanks = (piggyBanks ?? []).filter((goal) => goal.status === 'active');
  const availableAccounts = activeAccounts.filter((account) => account.accountType !== 'savings');
  const availableBalance = availableAccounts.some((account) => account.currentBalance === null) ? null : availableAccounts.reduce((sum, account) => sum + (account.currentBalance ?? 0), 0);
  const reserved = activePiggyBanks.some((goal) => goal.currentBalance === null) ? null : activePiggyBanks.reduce((sum, goal) => sum + (goal.currentBalance ?? 0), 0);
  const cardInstallmentTotal = cardInstallments === null ? null : cardInstallments.filter((row) => row.status !== 'cancelled').reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
  const sortedOccurrences = [...(upcomingOccurrences ?? [])].sort((a, b) => String(a.scheduled_date).localeCompare(String(b.scheduled_date)));
  const nextReceipt = sortedOccurrences.find((row) => row.entry_type === 'income' && !row.transaction_id);
  const upcoming = [
    ...(upcomingOccurrences ?? []).filter((row) => row.entry_type !== 'income').map((row) => ({ id: `occ-${String(row.id)}`, description: String(row.description ?? 'Compromisso previsto'), date: String(row.scheduled_date), amount: Number(row.amount ?? 0), state: itemStatus(row) })),
    ...(upcomingInstallments ?? []).filter((row) => row.status !== 'cancelled').map((row) => {
      const purchase = Array.isArray(row.purchase) ? row.purchase[0] : row.purchase;
      return { id: `inst-${String(row.id)}`, description: String(purchase?.description ?? 'Parcela do cartão'), date: String(row.due_date), amount: Number(row.amount ?? 0), state: row.status === 'paid' ? 'Pago' : 'Previsto' };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  const hasMonthlyBudget = Boolean(monthBudget?.budgets.length);
  const budgetLoaded = monthBudget !== null;
  const plannedTotal = (monthBudget?.items ?? []).filter((row) => row.decision_status !== 'skipped').reduce((sum, row) => sum + Number(row.planned_amount ?? row.reference_amount ?? 0), 0);
  const plannedExpenses = (monthBudget?.items ?? []).filter((row) => row.allocation_type === 'expense' && row.decision_status !== 'skipped').reduce((sum, row) => sum + Number(row.planned_amount ?? row.reference_amount ?? 0), 0);
  const freeAmount = hasMonthlyBudget && monthlyTotals ? monthlyTotals.income - plannedTotal : null;

  return <div className="space-y-6"><header><h1 className="text-2xl font-semibold tracking-tight text-neutral-900">Olá, {firstName}</h1><p className="mt-1 text-sm text-neutral-500">Aqui está um resumo da sua situação financeira.</p></header>
    {error ? <ErrorAlert message={error} /> : null}{loading ? <Loader label="Carregando resumo financeiro..." /> : null}
    {!loading && accounts ? <section><h2 className="mb-3 text-sm font-medium text-neutral-500">Visão geral</h2>{accounts.length === 0 ? <EmptyState icon={Wallet} title="Nenhuma conta cadastrada" description="Cadastre contas para visualizar os primeiros indicadores financeiros." /> : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><MetricCard icon={Wallet} label="Saldo disponível" value={availableBalance === null ? '—' : formatCurrency(availableBalance)} /><MetricCard icon={PiggyBank} label="Total reservado" value={reserved === null ? '—' : formatCurrency(reserved)} /><MetricCard icon={ArrowUp} label="Receitas realizadas no mês" value={monthlyTotals ? formatCurrency(monthlyTotals.income) : '—'} accent="emerald" /><MetricCard icon={ArrowDown} label="Despesas realizadas no mês" value={monthlyTotals ? formatCurrency(monthlyTotals.expense) : '—'} accent="rose" /><MetricCard icon={CalendarClock} label="Parcelas de cartão no mês" value={cardInstallmentTotal === null ? '—' : formatCurrency(cardInstallmentTotal)} /><MetricCard icon={Coins} label="Contas ativas" value={String(activeAccounts.length)} /><MetricCard icon={CalendarClock} label="Caixinhas ativas" value={String(activePiggyBanks.length)} accent="emerald" /></div>}</section> : null}
    {!loading ? <section><h2 className="mb-3 text-sm font-medium text-neutral-500">Planejado e realizado no mês</h2><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><MetricCard icon={LayoutList} label="Total planejado" value={!budgetLoaded ? 'Indisponível' : hasMonthlyBudget ? formatCurrency(plannedTotal) : 'Sem orçamento mensal'} /><MetricCard icon={LayoutList} label="Despesas planejadas" value={!budgetLoaded ? 'Indisponível' : hasMonthlyBudget ? formatCurrency(plannedExpenses) : 'Sem orçamento mensal'} /><MetricCard icon={ArrowDown} label="Despesas realizadas" value={monthlyTotals ? formatCurrency(monthlyTotals.expense) : '—'} accent="rose" /><MetricCard icon={CircleDollarSign} label="Diferença frente ao planejado" value={hasMonthlyBudget && monthlyTotals ? formatCurrency(plannedExpenses - monthlyTotals.expense) : '—'} accent="emerald" /></div><p className="mt-2 text-xs text-neutral-500">Receitas e despesas realizadas vêm dos lançamentos concluídos, sem depender do orçamento. Compras no cartão e pagamentos de fatura não são somados novamente; parcelas do mês aparecem separadamente.</p></section> : null}
    <section><h2 className="mb-3 text-sm font-medium text-neutral-500">Próximos eventos</h2><div className="grid gap-4 sm:grid-cols-2"><div className="rounded-xl border border-neutral-200 bg-white p-5"><div className="flex items-center gap-3"><div className="rounded-lg bg-emerald-50 p-2 text-emerald-600"><ArrowUp className="h-5 w-5" /></div><p className="text-sm text-neutral-500">Próximo recebimento previsto</p></div>{nextReceipt ? <><p className="mt-3 truncate font-medium text-neutral-900">{String(nextReceipt.description ?? 'Recebimento previsto')}</p><p className="mt-1 text-sm text-neutral-500">{formatDate(String(nextReceipt.scheduled_date))}</p><p className="mt-2 text-xl font-semibold text-emerald-700">{formatCurrency(Number(nextReceipt.amount ?? 0))}</p></> : <p className="mt-3 text-sm text-neutral-400">Nenhum recebimento futuro cadastrado.</p>}</div><div className="rounded-xl border border-neutral-200 bg-white p-5"><div className="flex items-center gap-3"><div className="rounded-lg bg-neutral-100 p-2 text-neutral-600"><Coins className="h-5 w-5" /></div><p className="text-sm text-neutral-500">Dinheiro livre projetado</p></div><p className="mt-3 text-2xl font-semibold text-neutral-900">{!budgetLoaded ? 'Indisponível' : freeAmount === null ? 'Sem orçamento mensal' : formatCurrency(freeAmount)}</p><p className="mt-2 text-xs text-neutral-500">{hasMonthlyBudget ? 'Receitas realizadas menos o total planejado do mês.' : budgetLoaded ? 'Sem orçamento mensal, o valor projetado não é calculado.' : 'Não foi possível carregar o orçamento mensal.'}</p></div></div></section>
    <section className="grid gap-4 lg:grid-cols-2"><div className="rounded-xl border border-neutral-200 bg-white p-5"><h2 className="text-sm font-medium text-neutral-900">Compromissos futuros</h2><p className="mt-1 text-xs text-neutral-500">Lançamentos previstos e parcelas com vencimento nos próximos 30 dias.</p><div className="mt-4">{upcoming === null ? <Loader label="Carregando compromissos..." /> : upcoming.length === 0 ? <EmptyState icon={CalendarClock} title="Nenhum compromisso registrado" description="Novos compromissos aparecerão após serem cadastrados no Planejamento." /> : <ul className="divide-y divide-neutral-100">{upcoming.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span className="min-w-0"><span className="block truncate font-medium text-neutral-900">{item.description}</span><span className="text-xs text-neutral-500">{formatDate(item.date)} · {item.state}</span></span><span className="shrink-0 font-medium">{formatCurrency(item.amount)}</span></li>)}</ul>}</div></div><div className="rounded-xl border border-neutral-200 bg-white p-5"><h2 className="text-sm font-medium text-neutral-900">Progresso das metas</h2><p className="mt-1 text-xs text-neutral-500">Acompanhe os objetivos usando saldos reais das caixinhas.</p><div className="mt-4">{activePiggyBanks.length === 0 ? <EmptyState icon={PiggyBank} title="Nenhuma meta ativa" description="As metas vinculadas às caixinhas serão acompanhadas aqui." /> : <ul className="space-y-3">{activePiggyBanks.slice(0, 4).map((goal) => <li key={goal.goalId} className="text-sm"><div className="flex items-center justify-between gap-3"><span className="truncate text-neutral-700">{goal.name}</span><span className="shrink-0 font-medium text-neutral-900">{goal.currentBalance === null ? '—' : formatCurrency(goal.currentBalance)} / {formatCurrency(goal.targetAmount)}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${goal.targetAmount > 0 && goal.currentBalance !== null ? Math.min(100, Math.max(0, goal.currentBalance / goal.targetAmount * 100)) : 0}%` }} /></div></li>)}</ul>}</div></div></section></div>;
}
