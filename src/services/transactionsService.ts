import { supabase } from '@/lib/supabase';
import { friendlyDbError } from '@/lib/dbErrors';
import { isValidISODate } from '@/lib/format';
import { listAccounts } from '@/services/accountsService';
import { listCategories } from '@/services/categoriesService';
import type { CategoryType, FinancialTransaction, InternalTransactionType } from '@/types';

export interface InternalMovementInput {
  type: InternalTransactionType;
  sourceAccountId: string;
  destinationAccountId: string;
  amount: number;
  transactionDate: string;
  description: string;
}

export interface FinancialTransactionInput {
  type: CategoryType;
  description: string;
  amount: number;
  transactionDate: string;
  categoryId: string;
  accountId: string;
  notes: string | null;
}

export interface TransactionFilters {
  startDate?: string;
  endDate?: string;
  accountId?: string;
  type?: string;
  categoryId?: string;
  status?: 'active' | 'cancelled';
}

export interface MonthlyTransactionTotals {
  income: number;
  expense: number;
}

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sessão expirada. Entre novamente na sua conta.');
  return data.user.id;
}

function mapTransaction(row: Record<string, unknown>): FinancialTransaction {
  return {
    id: String(row.id),
    transactionType: String(row.transaction_type),
    sourceAccountId: row.source_account_id ? String(row.source_account_id) : null,
    destinationAccountId: row.destination_account_id ? String(row.destination_account_id) : null,
    categoryId: row.category_id ? String(row.category_id) : null,
    amount: Number(row.amount),
    transactionDate: String(row.transaction_date),
    description: String(row.description ?? ''),
    notes: row.notes ? String(row.notes) : null,
    invoiceId: row.invoice_id ? String(row.invoice_id) : null,
    status: row.status ? String(row.status) : '',
    paymentCardName: null,
    isCardPurchase: false,
  };
}

export async function listTransactions(filters: TransactionFilters = {}): Promise<FinancialTransaction[]> {
  const userId = await currentUserId();
  const pageSize = 500;
  const transactions: FinancialTransaction[] = [];
  let offset = 0;
  while (true) {
    let query = supabase
      .from('transactions')
      .select('id,user_id,transaction_type,amount,transaction_date,description,notes,category_id,source_account_id,destination_account_id,status,invoice_id')
      .eq('user_id', userId)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (filters.startDate) query = query.gte('transaction_date', filters.startDate);
    if (filters.endDate) query = query.lte('transaction_date', filters.endDate);
    if (filters.type) query = query.eq('transaction_type', filters.type);
    if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
    if (filters.status === 'cancelled') query = query.eq('status', 'cancelled');
    if (filters.status === 'active') query = query.or('status.is.null,status.neq.cancelled');
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) throw new Error(friendlyDbError(error));
    const page = data ?? [];
    transactions.push(...page.map((row) => mapTransaction(row)));
    if (page.length < pageSize) break;
    offset += pageSize;
  }
  if (transactions.length) {
    const purchaseByTransaction = new Map<string, string>();
    const transactionIds = transactions.map((transaction) => transaction.id);
    for (let index = 0; index < transactionIds.length; index += 500) {
      const { data, error } = await supabase.from('installment_purchases')
        .select('transaction_id,credit_card_id').eq('user_id', userId).in('transaction_id', transactionIds.slice(index, index + 500));
      if (error) throw new Error(friendlyDbError(error));
      for (const row of data ?? []) if (row.transaction_id && row.credit_card_id) purchaseByTransaction.set(String(row.transaction_id), String(row.credit_card_id));
    }
    const cardIds = [...new Set(purchaseByTransaction.values())];
    if (cardIds.length) {
      const { data, error } = await supabase.from('credit_cards').select('id,name').eq('user_id', userId).in('id', cardIds);
      if (error) throw new Error(friendlyDbError(error));
      const cardNames = new Map((data ?? []).map((card) => [String(card.id), String(card.name)]));
      for (const transaction of transactions) {
        const cardId = purchaseByTransaction.get(transaction.id);
        if (cardId) { transaction.isCardPurchase = true; transaction.paymentCardName = cardNames.get(cardId) ?? 'Cartão indisponível'; }
      }
    }
  }
  return filters.accountId
    ? transactions.filter((transaction) => transaction.sourceAccountId === filters.accountId || transaction.destinationAccountId === filters.accountId)
    : transactions;
}

async function rejectCardPurchaseMutation(userId: string, transactionId: string): Promise<void> {
  const { data, error } = await supabase.from('installment_purchases').select('id')
    .eq('user_id', userId).eq('transaction_id', transactionId).limit(1);
  if (error) throw new Error(friendlyDbError(error));
  if (data?.length) throw new Error('Esta compra pertence ao fluxo do cartão. Edite ou cancele a compra pelo módulo Cartões para preservar suas parcelas e faturas.');
}

async function validateFinancialTransaction(input: FinancialTransactionInput, userId: string) {
  const amountInCents = Math.round(input.amount * 100);
  if (!Number.isFinite(input.amount) || amountInCents <= 0) {
    throw new Error('O valor precisa ser maior que zero.');
  }
  if (!input.description.trim()) throw new Error('Informe a descrição do lançamento.');
  if (!isValidISODate(input.transactionDate)) {
    throw new Error('Informe uma data válida.');
  }
  const [accounts, categories] = await Promise.all([listAccounts(), listCategories()]);
  const account = accounts.find((item) => item.id === input.accountId && item.userId === userId);
  if (!account) throw new Error('Selecione uma conta sua.');
  if (!account.isActive) throw new Error('Não é possível lançar valores em uma conta inativa.');
  const category = categories.find((item) => item.id === input.categoryId);
  if (!category) throw new Error('Selecione uma categoria sua.');
  if (category.type !== input.type) throw new Error('A categoria não corresponde ao tipo do lançamento.');
  return { account, amount: Number((amountInCents / 100).toFixed(2)) };
}

function transactionPayload(input: FinancialTransactionInput, accountId: string, amount: number) {
  return {
    transaction_type: input.type,
    description: input.description.trim(),
    amount,
    transaction_date: input.transactionDate,
    category_id: input.categoryId,
    source_account_id: input.type === 'expense' ? accountId : null,
    destination_account_id: input.type === 'income' ? accountId : null,
    notes: input.notes?.trim() || null,
  };
}

export async function createFinancialTransaction(input: FinancialTransactionInput): Promise<void> {
  const userId = await currentUserId();
  const { account, amount } = await validateFinancialTransaction(input, userId);
  const { error } = await supabase.from('transactions').insert({
    user_id: userId,
    ...transactionPayload(input, account.id, amount),
  });
  if (error) throw new Error(friendlyDbError(error));
}

export async function updateFinancialTransaction(id: string, input: FinancialTransactionInput): Promise<void> {
  const userId = await currentUserId();
  const { data: existing, error: readError } = await supabase
    .from('transactions')
    .select('transaction_type,status')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw new Error(friendlyDbError(readError));
  if (!existing) throw new Error('Lançamento não encontrado ou sem permissão para editá-lo.');
  if (existing.status === 'cancelled') throw new Error('Lançamentos cancelados não podem ser editados.');
  if (existing.transaction_type !== 'income' && existing.transaction_type !== 'expense') {
    throw new Error('Movimentações internas não podem ser editadas neste módulo.');
  }
  await rejectCardPurchaseMutation(userId, id);
  const { account, amount } = await validateFinancialTransaction(input, userId);
  const { data, error } = await supabase
    .from('transactions')
    .update(transactionPayload(input, account.id, amount))
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Lançamento não encontrado ou sem permissão para editá-lo.');
}

export async function cancelFinancialTransaction(id: string): Promise<void> {
  const userId = await currentUserId();
  const { data: existing, error: readError } = await supabase
    .from('transactions')
    .select('transaction_type,status,invoice_id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (readError) throw new Error(friendlyDbError(readError));
  if (!existing) throw new Error('Lançamento não encontrado ou sem permissão para cancelá-lo.');
  if (existing.status === 'cancelled') throw new Error('Este lançamento já está cancelado.');
  if (!['income', 'expense', 'contribution', 'transfer'].includes(existing.transaction_type)) {
    throw new Error('Este tipo de lançamento não pode ser cancelado por este fluxo.');
  }
  if (existing.invoice_id) throw new Error('Este lançamento está vinculado a uma fatura. Use o fluxo de pagamentos do cartão para preservar o histórico.');
  await rejectCardPurchaseMutation(userId, id);
  const { data, error } = await supabase
    .from('transactions')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('O lançamento não foi cancelado. Ele pode já ter sido alterado.');
}

export async function permanentlyDeleteFinancialTransaction(id: string): Promise<void> {
  const userId = await currentUserId();
  const { data: transaction, error: readError } = await supabase.from('transactions')
    .select('id,transaction_type,invoice_id').eq('id', id).eq('user_id', userId).maybeSingle();
  if (readError) throw new Error(friendlyDbError(readError));
  if (!transaction) throw new Error('Lançamento não encontrado ou sem permissão para excluí-lo.');
  if (!['income', 'expense', 'contribution', 'transfer'].includes(transaction.transaction_type)) {
    throw new Error('Este tipo de lançamento não pode ser excluído por este fluxo.');
  }
  if (transaction.invoice_id) throw new Error('Este lançamento está vinculado a uma fatura. Ele foi preservado para proteger o histórico do cartão.');
  const [purchaseResult, occurrenceResult] = await Promise.all([
    supabase.from('installment_purchases').select('id').eq('user_id', userId).eq('transaction_id', id).limit(1),
    supabase.from('scheduled_occurrences').select('id').eq('user_id', userId).eq('transaction_id', id).limit(1),
  ]);
  if (purchaseResult.error) throw new Error(friendlyDbError(purchaseResult.error));
  if (occurrenceResult.error) throw new Error(friendlyDbError(occurrenceResult.error));
  if (purchaseResult.data?.length) throw new Error('Este lançamento está vinculado a uma compra parcelada. Ele foi preservado para proteger as parcelas.');
  if (occurrenceResult.data?.length) throw new Error('Este lançamento confirma uma ocorrência de planejamento. O lançamento e o histórico foram preservados.');
  const { data, error } = await supabase.from('transactions').delete().eq('id', id).eq('user_id', userId).select('id').maybeSingle();
  if (error) {
    if (error.code === '23503') throw new Error('Há registros financeiros vinculados a este lançamento. Ele foi preservado.');
    throw new Error(friendlyDbError(error));
  }
  if (!data) throw new Error('O lançamento não foi excluído. Atualize a lista e tente novamente.');
}

export async function fetchMonthlyTransactionTotals(startDate: string, endDate: string): Promise<MonthlyTransactionTotals> {
  const userId = await currentUserId();
  const [transactions, purchases] = await Promise.all([
    supabase.from('transactions').select('id,transaction_type,amount,status,invoice_id').eq('user_id', userId)
      .gte('transaction_date', startDate).lte('transaction_date', endDate).or('status.is.null,status.eq.completed'),
    supabase.from('installment_purchases').select('transaction_id').eq('user_id', userId).not('transaction_id', 'is', null),
  ]);
  if (transactions.error) throw new Error(friendlyDbError(transactions.error));
  if (purchases.error) throw new Error(friendlyDbError(purchases.error));
  const purchaseTransactionIds = new Set((purchases.data ?? []).map((row) => String(row.transaction_id)));
  return (transactions.data ?? []).reduce((totals, row) => {
    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || row.status === 'cancelled') return totals;
    // Card purchases are represented by their monthly installments, and invoice-linked rows
    // may represent invoice payments. Exclude both from transaction totals to prevent duplicates.
    if (row.invoice_id || purchaseTransactionIds.has(String(row.id))) return totals;
    if (row.transaction_type === 'income') totals.income += amount;
    if (row.transaction_type === 'expense') totals.expense += amount;
    return totals;
  }, { income: 0, expense: 0 });
}

export async function createInternalMovement(input: InternalMovementInput): Promise<void> {
  const userId = await currentUserId();
  if (!Number.isFinite(input.amount) || Math.round(input.amount * 100) <= 0) {
    throw new Error('O valor precisa ser maior que zero.');
  }
  if (input.sourceAccountId === input.destinationAccountId) {
    throw new Error('A conta de origem e a conta de destino precisam ser diferentes.');
  }

  const accounts = await listAccounts();
  const source = accounts.find((account) => account.id === input.sourceAccountId);
  const destination = accounts.find((account) => account.id === input.destinationAccountId);
  if (!source || !destination || source.userId !== userId || destination.userId !== userId) {
    throw new Error('Selecione duas contas suas.');
  }
  if (!source.isActive || !destination.isActive) {
    throw new Error('Não é possível movimentar dinheiro de ou para uma conta inativa.');
  }
  if (input.type === 'contribution' && (destination.accountType !== 'savings' || source.accountType === 'savings')) {
    throw new Error('O aporte precisa sair de uma conta comum e chegar a uma caixinha ativa.');
  }
  if (source.currentBalance === null) throw new Error('O saldo atual da conta de origem não está disponível.');
  const amountInCents = Math.round(input.amount * 100);
  const balanceInCents = Math.round(source.currentBalance * 100);
  if (amountInCents > balanceInCents) {
    throw new Error('O valor excede o saldo disponível na conta de origem.');
  }

  const { error } = await supabase.from('transactions').insert({
    user_id: userId,
    transaction_type: input.type,
    source_account_id: source.id,
    destination_account_id: destination.id,
    amount: Number((amountInCents / 100).toFixed(2)),
    transaction_date: input.transactionDate,
    description: input.description.trim(),
  });
  if (error) throw new Error(friendlyDbError(error));
}

export async function updateInternalMovement(id: string, input: InternalMovementInput): Promise<void> {
  const userId = await currentUserId();
  if (!Number.isFinite(input.amount) || Math.round(input.amount * 100) <= 0) {
    throw new Error('O valor precisa ser maior que zero.');
  }
  if (!isValidISODate(input.transactionDate)) throw new Error('Informe uma data válida.');
  if (!input.description.trim()) throw new Error('Informe a descrição da movimentação.');
  if (input.sourceAccountId === input.destinationAccountId) {
    throw new Error('A conta de origem e a conta de destino precisam ser diferentes.');
  }

  const { data: existing, error: readError } = await supabase.from('transactions')
    .select('transaction_type,status,source_account_id,destination_account_id,amount,invoice_id')
    .eq('id', id).eq('user_id', userId).maybeSingle();
  if (readError) throw new Error(friendlyDbError(readError));
  if (!existing) throw new Error('Movimentação não encontrada ou sem permissão para editá-la.');
  if (existing.status === 'cancelled') throw new Error('Movimentações canceladas não podem ser editadas.');
  if (existing.transaction_type !== 'transfer' && existing.transaction_type !== 'contribution') {
    throw new Error('Este lançamento não é uma movimentação interna.');
  }
  if (existing.invoice_id) throw new Error('Esta movimentação está vinculada a uma fatura e não pode ser editada por este fluxo.');
  await rejectCardPurchaseMutation(userId, id);

  const [accounts, occurrences] = await Promise.all([
    listAccounts(),
    supabase.from('scheduled_occurrences').select('id').eq('user_id', userId).eq('transaction_id', id).limit(1),
  ]);
  if (occurrences.error) throw new Error(friendlyDbError(occurrences.error));
  if (occurrences.data?.length) throw new Error('Esta movimentação confirma uma ocorrência de planejamento e foi preservada.');
  const source = accounts.find((account) => account.id === input.sourceAccountId && account.userId === userId);
  const destination = accounts.find((account) => account.id === input.destinationAccountId && account.userId === userId);
  if (!source || !destination) throw new Error('Selecione duas contas suas.');
  if (!source.isActive || !destination.isActive) throw new Error('Não é possível editar movimentações para contas inativas.');
  if (input.type === 'contribution' && (destination.accountType !== 'savings' || source.accountType === 'savings')) {
    throw new Error('O aporte precisa sair de uma conta comum e chegar a uma caixinha.');
  }
  if (source.currentBalance === null) throw new Error('O saldo atual da conta de origem não está disponível.');
  const amountInCents = Math.round(input.amount * 100);
  const currentBalanceInCents = Math.round(source.currentBalance * 100);
  const previousAmountInCents = existing.source_account_id === source.id
    ? Math.round(Number(existing.amount) * 100)
    : 0;
  if (amountInCents > currentBalanceInCents + previousAmountInCents) {
    throw new Error('O valor excede o saldo disponível na conta de origem após a edição.');
  }

  const { data, error } = await supabase.from('transactions').update({
    transaction_type: input.type,
    source_account_id: source.id,
    destination_account_id: destination.id,
    amount: Number((amountInCents / 100).toFixed(2)),
    transaction_date: input.transactionDate,
    description: input.description.trim(),
  }).eq('id', id).eq('user_id', userId).eq('status', existing.status).select('id').maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('A movimentação foi alterada por outra operação. Atualize a lista e tente novamente.');
}
