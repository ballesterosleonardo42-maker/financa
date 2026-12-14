import { supabase } from '@/lib/supabase';
import { friendlyDbError } from '@/lib/dbErrors';
import { listCategories } from '@/services/categoriesService';
import { listAccounts } from '@/services/accountsService';
import { isValidISODate } from '@/lib/format';
import type { CardPurchase, CreditCard, CreditCardInput, CreditCardInstallment, CreditCardInvoice, CreditCardInvoicePayment, CreditCardInvoicePurchaseLine, CreditCardPurchaseInput, CreditCardPurchaseReceipt, FinancialTransaction } from '@/types';

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Sessão expirada. Entre novamente na sua conta.');
  return data.user.id;
}

function validateCard(input: CreditCardInput): void {
  if (!input.name.trim()) throw new Error('Informe o nome do cartão.');
  if (!input.institution.trim()) throw new Error('Informe a instituição financeira.');
  if (!/^\d{4}$/.test(input.lastFourDigits)) throw new Error('Informe somente os quatro últimos dígitos.');
  if (input.creditLimit !== null && (!Number.isFinite(input.creditLimit) || input.creditLimit < 0)) throw new Error('Informe um limite válido ou deixe o limite não definido.');
  if (!Number.isInteger(input.closingDay) || input.closingDay < 1 || input.closingDay > 31) throw new Error('O fechamento deve ser entre 1 e 31.');
  if (!Number.isInteger(input.dueDay) || input.dueDay < 1 || input.dueDay > 31) throw new Error('O vencimento deve ser entre 1 e 31.');
}

export async function listCreditCards(): Promise<CreditCard[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('credit_cards')
    .select('id,user_id,name,institution,last_four_digits,credit_limit,closing_day,due_day,is_active')
    .eq('user_id', userId)
    .order('name');
  if (error) throw new Error(friendlyDbError(error));
  return (data ?? []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    name: row.name,
    institution: row.institution,
    lastFourDigits: String(row.last_four_digits),
    creditLimit: row.credit_limit === null ? null : Number(row.credit_limit),
    closingDay: Number(row.closing_day),
    dueDay: Number(row.due_day),
    isActive: row.is_active,
  }));
}

export async function createCreditCard(input: CreditCardInput): Promise<void> {
  validateCard(input);
  const userId = await currentUserId();
  const { data, error } = await supabase.from('credit_cards').insert({
    user_id: userId,
    name: input.name.trim(),
    institution: input.institution.trim(),
    last_four_digits: input.lastFourDigits,
    credit_limit: input.creditLimit === null ? null : Number(input.creditLimit.toFixed(2)),
    closing_day: input.closingDay,
    due_day: input.dueDay,
    is_active: true,
  }).select('id').maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('O cartão não foi cadastrado. Verifique suas permissões.');
}

export async function updateCreditCard(id: string, input: CreditCardInput): Promise<void> {
  validateCard(input);
  const userId = await currentUserId();
  const { data, error } = await supabase.from('credit_cards').update({
    name: input.name.trim(),
    institution: input.institution.trim(),
    last_four_digits: input.lastFourDigits,
    credit_limit: input.creditLimit === null ? null : Number(input.creditLimit.toFixed(2)),
    closing_day: input.closingDay,
    due_day: input.dueDay,
  }).eq('id', id).eq('user_id', userId).select('id').maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Cartão não encontrado ou sem permissão para editá-lo.');
}

export async function deactivateCreditCard(id: string): Promise<void> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('credit_cards').update({ is_active: false })
    .eq('id', id).eq('user_id', userId).eq('is_active', true).select('id').maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Cartão não encontrado, já inativo ou sem permissão.');
}

export async function reactivateCreditCard(id: string): Promise<void> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('credit_cards').update({ is_active: true })
    .eq('id', id).eq('user_id', userId).eq('is_active', false).select('id').maybeSingle();
  if (error) throw new Error(friendlyDbError(error));
  if (!data) throw new Error('Cartão não encontrado, já ativo ou sem permissão.');
}

/**
 * Card purchase creation is intentionally a single RPC call. The database function must
 * validate ownership and insert the transaction, purchase, installments and invoices in
 * one PostgreSQL transaction. Never replace this with multiple client-side inserts.
 */
export async function createCreditCardPurchase(input: CreditCardPurchaseInput): Promise<CreditCardPurchaseReceipt> {
  const userId = await currentUserId();
  const amountInCents = Math.round(input.amount * 100);
  if (!input.description.trim()) throw new Error('Informe a descrição da compra.');
  if (!Number.isSafeInteger(amountInCents) || amountInCents <= 0) throw new Error('Informe um valor maior que zero.');
  if (!isValidISODate(input.purchaseDate)) throw new Error('Informe uma data válida para a compra.');
  if (!Number.isInteger(input.installmentsCount) || input.installmentsCount < 1 || input.installmentsCount > 120) throw new Error('A quantidade de parcelas deve ficar entre 1 e 120.');
  if (!input.requestId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId)) {
    throw new Error('Não foi possível validar a chave idempotente da compra. Atualize o formulário e tente novamente.');
  }

  const [cardResult, categoryResult] = await Promise.all([
    supabase.from('credit_cards').select('id,is_active').eq('id', input.cardId).eq('user_id', userId).maybeSingle(),
    supabase.from('categories').select('id,category_type').eq('id', input.categoryId).eq('user_id', userId).maybeSingle(),
  ]);
  if (cardResult.error) throw new Error(friendlyDbError(cardResult.error));
  if (categoryResult.error) throw new Error(friendlyDbError(categoryResult.error));
  if (!cardResult.data || cardResult.data.is_active !== true) throw new Error('Selecione um cartão ativo pertencente à sua conta.');
  if (!categoryResult.data || categoryResult.data.category_type !== 'expense') throw new Error('Selecione uma categoria de despesa da sua conta.');

  const { data, error } = await supabase.rpc('create_credit_card_purchase', {
    p_request_id: input.requestId,
    p_credit_card_id: input.cardId,
    p_description: input.description.trim(),
    p_total_amount: Number((amountInCents / 100).toFixed(2)),
    p_purchase_date: input.purchaseDate,
    p_category_id: input.categoryId,
    p_installments_count: input.installmentsCount,
    p_notes: input.notes?.trim() || null,
  });
  if (error) {
    if (error.code === 'PGRST202' || error.message.toLowerCase().includes('could not find the function')) {
      throw new Error('A gravação atômica de compras ainda não está instalada no Supabase. Nenhum registro foi gravado; aplique a SQL revisada pelo responsável do banco e tente novamente.');
    }
    throw new Error(friendlyDbError(error));
  }
  if (!data || typeof data !== 'object') {
    throw new Error('O Supabase não retornou a confirmação e os identificadores da compra. Consulte o histórico antes de tentar novamente.');
  }
  const receipt = data as Record<string, unknown>;
  const installmentIds = receipt.installment_ids;
  const invoiceIds = receipt.invoice_ids;
  if (typeof receipt.purchase_id !== 'string' || typeof receipt.transaction_id !== 'string' || !Array.isArray(installmentIds) || !Array.isArray(invoiceIds)
    || !installmentIds.every((id) => typeof id === 'string') || !invoiceIds.every((id) => typeof id === 'string')) {
    throw new Error('A compra pode ter sido processada, mas a resposta do Supabase veio incompleta. Atualize o histórico antes de repetir a operação.');
  }
  return { purchaseId: receipt.purchase_id, transactionId: receipt.transaction_id, installmentIds, invoiceIds };
}

export async function listCardInvoices(cardId?: string): Promise<CreditCardInvoice[]> {
  const userId = await currentUserId();
  let query = supabase.from('invoice_summaries')
    .select('invoice_id,user_id,credit_card_id,reference_month,closing_date,due_date,status,invoice_amount,amount_paid,amount_remaining')
    .eq('user_id', userId).order('due_date', { ascending: true });
  if (cardId) query = query.eq('credit_card_id', cardId);
  const { data, error } = await query;
  if (error) throw new Error(friendlyDbError(error));
  const ids = (data ?? []).map((invoice) => invoice.invoice_id as string);
  if (!ids.length) return [];
  const { data: installments, error: installmentsError } = await supabase.from('credit_card_installments')
    .select('invoice_id,amount,status').eq('user_id', userId).in('invoice_id', ids);
  if (installmentsError) throw new Error(friendlyDbError(installmentsError));
  const totals = new Map<string, number>();
  for (const installment of installments ?? []) {
    if (installment.status === 'cancelled') continue;
    const invoiceId = installment.invoice_id as string;
    totals.set(invoiceId, (totals.get(invoiceId) ?? 0) + 1);
  }
  return (data ?? []).map((invoice) => {
    const count = totals.get(invoice.invoice_id) ?? 0;
    return {
      id: invoice.invoice_id,
      cardId: invoice.credit_card_id,
      referenceMonth: invoice.reference_month,
      closingDate: invoice.closing_date,
      dueDate: invoice.due_date,
      status: invoice.status,
      totalAmount: Number(invoice.invoice_amount ?? 0),
      amountPaid: Number(invoice.amount_paid ?? 0),
      amountRemaining: Number(invoice.amount_remaining ?? 0),
      installmentCount: count,
    };
  });
}

export async function registerCreditCardInvoicePayment(input: {
  requestId: string;
  invoiceId: string;
  accountId: string;
  amount: number;
  paymentDate: string;
  notes: string | null;
}): Promise<void> {
  const userId = await currentUserId();
  const cents = Math.round(input.amount * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error('Informe um valor de pagamento maior que zero.');
  if (!isValidISODate(input.paymentDate)) throw new Error('Informe uma data de pagamento válida.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId)) throw new Error('Não foi possível validar a solicitação de pagamento.');
  const [invoiceResult, accountResult] = await Promise.all([
    supabase.from('invoice_summaries').select('invoice_id,status,amount_remaining').eq('invoice_id', input.invoiceId).eq('user_id', userId).maybeSingle(),
    supabase.from('financial_accounts').select('id,is_active').eq('id', input.accountId).eq('user_id', userId).maybeSingle(),
  ]);
  if (invoiceResult.error) throw new Error(friendlyDbError(invoiceResult.error));
  if (accountResult.error) throw new Error(friendlyDbError(accountResult.error));
  if (!invoiceResult.data || ['paid', 'cancelled'].includes(String(invoiceResult.data.status).toLowerCase())) throw new Error('A fatura não aceita pagamentos ou não pertence a esta conta.');
  if (!accountResult.data || accountResult.data.is_active !== true) throw new Error('Selecione uma conta ativa pertencente a você.');
  if (cents > Math.round(Number(invoiceResult.data.amount_remaining) * 100)) throw new Error('O valor excede o saldo restante da fatura.');

  const { error } = await supabase.rpc('register_credit_card_invoice_payment_v1', {
    p_request_id: input.requestId,
    p_invoice_id: input.invoiceId,
    p_account_id: input.accountId,
    p_amount: Number((cents / 100).toFixed(2)),
    p_payment_date: input.paymentDate,
    p_notes: input.notes?.trim() || null,
  });
  if (error) {
    if (error.code === 'PGRST202' || error.message.toLowerCase().includes('could not find the function')) {
      throw new Error('A operação atômica de pagamento ainda não foi instalada no Supabase. Nenhum pagamento foi registrado.');
    }
    throw new Error(friendlyDbError(error));
  }
}

export async function listInvoicePurchases(invoiceId: string): Promise<CreditCardInvoicePurchaseLine[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('credit_card_installments')
    .select('id,purchase_id,invoice_id,installment_number,amount,status,purchase:installment_purchases!inner(id,user_id,description,purchase_date,total_amount,installments_count)')
    .eq('user_id', userId).eq('invoice_id', invoiceId).eq('purchase.user_id', userId)
    .order('installment_number', { ascending: true });
  if (error) throw new Error(friendlyDbError(error));

  const byPurchase = new Map<string, CreditCardInvoicePurchaseLine>();
  for (const row of data ?? []) {
    const joined = Array.isArray(row.purchase) ? row.purchase[0] : row.purchase;
    if (!joined) continue;
    const purchaseId = String(row.purchase_id);
    const item = byPurchase.get(purchaseId) ?? {
      purchaseId,
      description: String(joined.description ?? ''),
      purchaseDate: String(joined.purchase_date),
      totalAmount: Number(joined.total_amount ?? 0),
      installmentsCount: Number(joined.installments_count ?? 0),
      installments: [],
    };
    if (!item.installments.some((installment) => installment.id === String(row.id))) {
      item.installments.push({ id: String(row.id), number: Number(row.installment_number), amount: Number(row.amount ?? 0), status: String(row.status ?? '') });
    }
    byPurchase.set(purchaseId, item);
  }
  return [...byPurchase.values()];
}

export async function getInvoiceTransactions(invoiceId: string): Promise<FinancialTransaction[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from('transactions')
    .select('id,user_id,transaction_type,amount,transaction_date,description,notes,category_id,source_account_id,destination_account_id,status,invoice_id')
    .eq('user_id', userId).eq('invoice_id', invoiceId)
    .order('transaction_date', { ascending: false });
  if (error) throw new Error(friendlyDbError(error));
  return (data ?? []).map((row) => ({
    id: row.id,
    transactionType: row.transaction_type,
    sourceAccountId: row.source_account_id,
    destinationAccountId: row.destination_account_id,
    categoryId: row.category_id,
    amount: Number(row.amount),
    transactionDate: row.transaction_date,
    description: row.description ?? '',
    notes: row.notes,
    invoiceId: row.invoice_id,
    status: row.status ?? '',
  }));
}

export async function listCardPurchases(cardId?: string): Promise<CardPurchase[]> {
  const userId = await currentUserId();
  const [purchaseResult, categories] = await Promise.all([
    (cardId
      ? supabase.from('installment_purchases').select('id,user_id,credit_card_id,transaction_id,description,purchase_date,total_amount,installments_count,notes,transaction:transactions(id,category_id,invoice_id,status)').eq('user_id', userId).eq('credit_card_id', cardId)
      : supabase.from('installment_purchases').select('id,user_id,credit_card_id,transaction_id,description,purchase_date,total_amount,installments_count,notes,transaction:transactions(id,category_id,invoice_id,status)').eq('user_id', userId)
    ).order('purchase_date', { ascending: false }),
    listCategories(),
  ]);
  if (purchaseResult.error) throw new Error(friendlyDbError(purchaseResult.error));
  const purchases = purchaseResult.data ?? [];
  const purchaseIds = purchases.map((purchase) => purchase.id);
  const { data: installments, error: installmentError } = purchaseIds.length
    ? await supabase.from('credit_card_installments').select('id,user_id,purchase_id,invoice_id,installment_number,amount,due_date,status').eq('user_id', userId).in('purchase_id', purchaseIds).order('installment_number')
    : { data: [], error: null };
  if (installmentError) throw new Error(friendlyDbError(installmentError));
  const categoryById = new Map(categories.map((category) => [category.id, category.name]));
  const installmentsByPurchase = new Map<string, CreditCardInstallment[]>();
  for (const row of installments ?? []) {
    const purchaseId = row.purchase_id as string;
    const values = installmentsByPurchase.get(purchaseId) ?? [];
    values.push({ id: row.id, purchaseId, invoiceId: row.invoice_id, number: Number(row.installment_number), amount: Number(row.amount), dueDate: row.due_date, status: row.status });
    installmentsByPurchase.set(purchaseId, values);
  }
  return purchases.map((purchase) => {
    const transaction = Array.isArray(purchase.transaction) ? purchase.transaction[0] : purchase.transaction;
    const categoryId = transaction?.category_id ? String(transaction.category_id) : null;
    return {
      id: purchase.id,
      cardId: purchase.credit_card_id,
      transactionId: purchase.transaction_id,
      status: String(transaction?.status ?? ''),
      description: purchase.description,
      purchaseDate: purchase.purchase_date,
      totalAmount: Number(purchase.total_amount),
      installmentsCount: Number(purchase.installments_count),
      notes: purchase.notes,
      categoryId,
      categoryName: categoryId ? categoryById.get(categoryId) ?? null : null,
      transactionInvoiceId: transaction?.invoice_id ? String(transaction.invoice_id) : null,
      installments: installmentsByPurchase.get(purchase.id) ?? [],
    };
  });
}

async function mutateCreditCardPurchase(purchaseId: string, permanentlyDelete: boolean): Promise<void> {
  const { data, error } = await supabase.rpc('cancel_or_delete_credit_card_purchase_v1', {
    p_purchase_id: purchaseId,
    p_permanently_delete: permanentlyDelete,
  });
  if (error) {
    if (error.code === 'PGRST202' || error.message.toLowerCase().includes('could not find the function')) {
      throw new Error('A operação atômica de compras ainda não foi instalada no Supabase. Nenhuma alteração foi feita; aplique a migration SQL revisada e tente novamente.');
    }
    throw new Error(friendlyDbError(error));
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('O Supabase não confirmou a operação. Atualize o histórico antes de tentar novamente.');
  }
  const receipt = data as Record<string, unknown>;
  const confirmed = receipt.purchase_id === purchaseId && (permanentlyDelete
    ? receipt.deleted === true
    : typeof receipt.cancelled_installments === 'number' || receipt.replayed === true);
  if (!confirmed) {
    throw new Error('A resposta do Supabase veio incompleta. Atualize o histórico antes de repetir a operação.');
  }
}

export async function cancelCreditCardPurchase(purchaseId: string): Promise<void> {
  await mutateCreditCardPurchase(purchaseId, false);
}

export async function permanentlyDeleteCreditCardPurchase(purchaseId: string): Promise<void> {
  await mutateCreditCardPurchase(purchaseId, true);
}

export async function listInvoicePayments(invoiceId?: string): Promise<CreditCardInvoicePayment[]> {
  const userId = await currentUserId();
  let query = supabase.from('credit_card_invoice_payments')
    .select('id,user_id,invoice_id,account_id,payment_date,amount,status,notes')
    .eq('user_id', userId).order('payment_date', { ascending: false });
  if (invoiceId) query = query.eq('invoice_id', invoiceId);
  const { data, error } = await query;
  if (error) throw new Error(friendlyDbError(error));
  const accounts = await listAccounts();
  const nameById = new Map(accounts.map((account) => [account.id, account.name]));
  return (data ?? []).map((row) => ({
    id: row.id,
    invoiceId: row.invoice_id,
    accountId: row.account_id,
    accountName: nameById.get(row.account_id) ?? 'Conta indisponível',
    paymentDate: row.payment_date,
    amount: Number(row.amount),
    status: row.status ?? '',
    notes: row.notes,
  }));
}
