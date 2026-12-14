import { useState } from 'react';
import { DateInput } from '@/components/ui/DateInput';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { localDateInputValue } from '@/lib/format';
import type { Category, CreditCard, CreditCardPurchaseInput } from '@/types';

const inputClass = 'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';
const labelClass = 'mb-1.5 block text-sm font-medium text-neutral-700';

export function CardPurchaseForm({ cards, categories, initialCardId, onSubmit, onCancel }: {
  cards: CreditCard[];
  categories: Category[];
  initialCardId?: string;
  onSubmit: (input: CreditCardPurchaseInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [cardId, setCardId] = useState(() => (cards.find((card) => card.id === initialCardId && card.isActive) ?? cards.find((card) => card.isActive))?.id ?? '');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(localDateInputValue());
  const [categoryId, setCategoryId] = useState('');
  const [installmentsCount, setInstallmentsCount] = useState('1');
  const [notes, setNotes] = useState('');
  const [requestId] = useState(() => globalThis.crypto?.randomUUID?.() ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeCards = cards.filter((card) => card.isActive);
  const expenseCategories = categories.filter((category) => category.type === 'expense');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const parsedAmount = Number(amount.replace(',', '.'));
    const count = Number(installmentsCount);
    if (!activeCards.some((card) => card.id === cardId)) return setError('Selecione um cartão ativo.');
    if (!description.trim()) return setError('Informe a descrição da compra.');
    if (!Number.isFinite(parsedAmount) || Math.round(parsedAmount * 100) <= 0) return setError('Informe um valor maior que zero.');
    if (!purchaseDate) return setError('Informe a data da compra.');
    if (!expenseCategories.some((category) => category.id === categoryId)) return setError('Selecione uma categoria de despesa.');
    if (!Number.isInteger(count) || count < 1 || count > 120) return setError('Informe uma quantidade de parcelas entre 1 e 120.');
    if (!requestId) return setError('Este navegador não conseguiu gerar uma chave segura para a compra. Atualize o navegador e tente novamente.');
    setSaving(true);
    try {
      await onSubmit({ cardId, description: description.trim(), amount: Math.round(parsedAmount * 100) / 100, purchaseDate, categoryId, installmentsCount: count, notes: notes.trim() || null, requestId });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível registrar a compra.');
    } finally {
      setSaving(false);
    }
  };

  return <form onSubmit={(event) => void submit(event)} className="space-y-4">
    <div><label className={labelClass}>Cartão</label><select required value={cardId} onChange={(event) => setCardId(event.target.value)} className={inputClass}><option value="">Selecione um cartão ativo</option>{activeCards.map((card) => <option key={card.id} value={card.id}>{card.name} · •••• {card.lastFourDigits}</option>)}</select>{!activeCards.length ? <p className="mt-1 text-xs text-amber-700">Cadastre ou reative um cartão antes de comprar.</p> : null}</div>
    <div><label className={labelClass}>Descrição</label><input required maxLength={160} value={description} onChange={(event) => setDescription(event.target.value)} className={inputClass} placeholder="Ex.: Compra no mercado" /></div>
    <div className="grid gap-4 sm:grid-cols-2"><div><label className={labelClass}>Valor total (R$)</label><input required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className={inputClass} /></div><div><label className={labelClass}>Data da compra</label><DateInput required value={purchaseDate} onChange={setPurchaseDate} className={inputClass} /></div></div>
    <div className="grid gap-4 sm:grid-cols-2"><div><label className={labelClass}>Categoria</label><select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className={inputClass}><option value="">Selecione uma categoria</option>{expenseCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div><div><label className={labelClass}>Quantidade de parcelas (1 = à vista)</label><input required type="number" min="1" max="120" step="1" value={installmentsCount} onChange={(event) => setInstallmentsCount(event.target.value)} className={inputClass} /></div></div>
    <div><label className={labelClass}>Observações (opcional)</label><textarea rows={2} maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} className={inputClass} /></div>
    {error ? <ErrorAlert message={error} /> : null}
    <div className="flex justify-end gap-3"><button type="button" onClick={onCancel} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700">Cancelar</button><button type="submit" disabled={saving || !activeCards.length} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60">{saving ? 'Registrando...' : 'Registrar compra'}</button></div>
  </form>;
}
