export type ModuleId =
  | 'painel'
  | 'orcamento'
  | 'lancamentos'
  | 'contas'
  | 'caixinhas'
  | 'cartoes'
  | 'metas'
  | 'planejamento'
  | 'fechamento'
  | 'categorias'
  | 'configuracoes';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
}

export type AuthMode = 'login' | 'signup' | 'reset';

export type CategoryType = 'income' | 'expense';

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
}

export interface CategoryInput {
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
}

export interface AccountInfo {
  name: string | null;
  email: string;
  createdAt: string | null;
}

export interface AppSettingsValues {
  currency: string;
  language: string;
  timezone: string;
  salaryDay: number | null;
}
export type FinancialAccountType = 'bank' | 'cash' | 'savings' | 'investment' | 'other';
export type InternalTransactionType = 'contribution' | 'transfer';

export interface FinancialAccount {
  id: string;
  userId: string;
  name: string;
  institution: string | null;
  accountType: FinancialAccountType;
  initialBalance: number;
  currentBalance: number | null;
  isActive: boolean;
}

export interface FinancialAccountInput {
  name: string;
  institution: string | null;
  accountType: FinancialAccountType;
  initialBalance: number;
}

export interface PiggyBank {
  goalId: string;
  accountId: string;
  name: string;
  description: string | null;
  targetAmount: number;
  targetDate: string | null;
  color: string;
  status: 'active' | 'completed' | 'paused' | 'cancelled';
  currentBalance: number | null;
  progressEntries: number | null;
}

export interface PiggyBankInput {
  name: string;
  description: string | null;
  targetAmount: number;
  targetDate: string | null;
  color: string;
}

export interface FinancialTransaction {
  id: string;
  transactionType: string;
  sourceAccountId: string | null;
  destinationAccountId: string | null;
  categoryId: string | null;
  amount: number;
  transactionDate: string;
  description: string;
  notes: string | null;
  invoiceId: string | null;
  status: string;
  paymentCardName?: string | null;
  isCardPurchase?: boolean;
}
export interface CreditCard {
  id: string;
  userId: string;
  name: string;
  institution: string;
  lastFourDigits: string;
  creditLimit: number | null;
  closingDay: number;
  dueDay: number;
  isActive: boolean;
}

export interface CreditCardInput {
  name: string;
  institution: string;
  lastFourDigits: string;
  creditLimit: number | null;
  closingDay: number;
  dueDay: number;
}

export interface CreditCardInstallment {
  id: string;
  purchaseId: string;
  invoiceId: string | null;
  number: number;
  amount: number;
  dueDate: string;
  status: string;
}

export interface CardPurchase {
  id: string;
  cardId: string;
  transactionId: string | null;
  status: string;
  description: string;
  purchaseDate: string;
  totalAmount: number;
  installmentsCount: number;
  notes: string | null;
  categoryId: string | null;
  categoryName: string | null;
  transactionInvoiceId: string | null;
  installments: CreditCardInstallment[];
}

export interface CreditCardPurchaseInput {
  cardId: string;
  description: string;
  amount: number;
  purchaseDate: string;
  categoryId: string;
  installmentsCount: number;
  notes: string | null;
  requestId: string;
}

export interface CreditCardPurchaseReceipt {
  purchaseId: string;
  transactionId: string;
  installmentIds: string[];
  invoiceIds: string[];
}

export interface CreditCardInvoice {
  id: string;
  cardId: string;
  referenceMonth: string;
  closingDate: string;
  dueDate: string;
  status: string;
  totalAmount: number;
  amountPaid: number;
  amountRemaining: number;
  installmentCount: number;
}

export interface CreditCardInvoicePayment {
  id: string;
  invoiceId: string;
  accountId: string;
  accountName: string;
  paymentDate: string;
  amount: number;
  status: string;
  notes: string | null;
}

export interface CreditCardInvoicePurchaseLine {
  purchaseId: string;
  description: string;
  purchaseDate: string;
  totalAmount: number;
  installmentsCount: number;
  installments: { id: string; number: number; amount: number; status: string }[];
}
