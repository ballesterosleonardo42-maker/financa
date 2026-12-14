import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Loader } from '@/components/ui/Loader';
import { CATEGORY_COLORS, CATEGORY_ICONS, getCategoryIcon } from '@/lib/categoryIcons';
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '@/services/categoriesService';
import type { Category, CategoryInput, CategoryType } from '@/types';

interface FormState {
  id: string | null;
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
}

const emptyForm: FormState = {
  id: null,
  name: '',
  type: 'expense',
  color: CATEGORY_COLORS[0],
  icon: 'shopping-cart',
};

function CategoryForm({
  initial,
  onSubmit,
  onCancel,
}: {
  initial: FormState;
  onSubmit: (input: CategoryInput, id: string | null) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!form.name.trim()) {
      setError('Informe o nome da categoria.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit(
        { name: form.name.trim(), type: form.type, color: form.color, icon: form.icon },
        form.id
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar a categoria.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition';

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="cat-name" className="mb-1.5 block text-sm font-medium text-neutral-700">
          Nome
        </label>
        <input
          id="cat-name"
          type="text"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Ex.: Mercado"
          className={inputClass}
        />
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-medium text-neutral-700">Tipo</span>
        <div className="grid grid-cols-2 gap-2">
          {(['expense', 'income'] as CategoryType[]).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setForm({ ...form, type })}
              className={`rounded-lg border px-3 py-2 text-sm font-medium capitalize transition ${
                form.type === type
                  ? type === 'income'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                    : 'border-rose-400 bg-rose-50 text-rose-700'
                  : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'
              }`}
            >
              {type === 'income' ? 'Receita' : 'Despesa'}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-medium text-neutral-700">Cor</span>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => setForm({ ...form, color })}
              aria-label={`Cor ${color}`}
              className={`h-8 w-8 rounded-full transition ${
                form.color === color ? 'ring-2 ring-neutral-900 ring-offset-2' : ''
              }`}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-medium text-neutral-700">Ícone</span>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_ICONS.map(({ name, icon: Icon }) => (
            <button
              key={name}
              type="button"
              onClick={() => setForm({ ...form, icon: name })}
              aria-label={`Ícone ${name}`}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                form.icon === name
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                  : 'border-neutral-200 text-neutral-500 hover:bg-neutral-50'
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>
      </div>

      {error ? <ErrorAlert message={error} /> : null}

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? 'Salvando...' : form.id ? 'Salvar alterações' : 'Criar categoria'}
        </button>
      </div>
    </form>
  );
}

export function CategoriesPage() {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FormState | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CategoryType | 'todas'>('todas');

  const load = async () => {
    try {
      const data = await listCategories();
      setCategories(data);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Erro ao carregar categorias.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (input: CategoryInput, id: string | null) => {
    if (id) {
      await updateCategory(id, input);
    } else {
      await createCategory(input);
    }
    setModalOpen(false);
    setEditing(null);
    await load();
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setActionError(null);
    try {
      await deleteCategory(deleting.id);
      setDeleting(null);
      await load();
    } catch (error) {
      setDeleting(null);
      setActionError(error instanceof Error ? error.message : 'Erro ao excluir a categoria.');
    }
  };

  const filtered = (categories ?? []).filter((c) => filter === 'todas' || c.type === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categorias"
        description="Organize seus lançamentos por tipo de gasto ou receita."
        action={
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Nova categoria
          </button>
        }
      />

      {actionError ? <ErrorAlert message={actionError} /> : null}

      <div className="inline-flex rounded-lg border border-neutral-200 bg-white p-1">
        {(['todas', 'expense', 'income'] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setFilter(option)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium capitalize transition ${
              filter === option
                ? 'bg-emerald-50 text-emerald-700'
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            {option === 'todas' ? 'Todas' : option === 'income' ? 'Receitas' : 'Despesas'}
          </button>
        ))}
      </div>

      {loadError ? <ErrorAlert message={loadError} /> : null}

      {!categories && !loadError ? (
        <Loader label="Carregando categorias..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="Nenhuma categoria ainda"
          description="Crie categorias para classificar suas receitas e despesas."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((category) => {
            const Icon = getCategoryIcon(category.icon);
            return (
              <div
                key={category.id}
                className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white p-4"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-lg"
                    style={{ backgroundColor: `${category.color}1a`, color: category.color }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-neutral-900">{category.name}</p>
                    <p
                      className={`text-xs capitalize ${
                        category.type === 'income' ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {category.type === 'income' ? 'Receita' : 'Despesa'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing({
                        id: category.id,
                        name: category.name,
                        type: category.type,
                        color: category.color,
                        icon: category.icon,
                      });
                      setModalOpen(true);
                    }}
                    className="rounded-lg p-2 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
                    aria-label={`Editar ${category.name}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(category)}
                    className="rounded-lg p-2 text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-600"
                    aria-label={`Excluir ${category.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center px-4">
          <div
            className="absolute inset-0 bg-neutral-900/30"
            onClick={() => {
              setModalOpen(false);
              setEditing(null);
            }}
          />
          <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-neutral-200 bg-white p-6 shadow-xl">
            <h2 className="mb-5 text-lg font-semibold text-neutral-900">
              {editing ? 'Editar categoria' : 'Nova categoria'}
            </h2>
            <CategoryForm
              initial={editing ?? emptyForm}
              onSubmit={handleSubmit}
              onCancel={() => {
                setModalOpen(false);
                setEditing(null);
              }}
            />
          </div>
        </div>
      ) : null}

      {deleting ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center px-4">
          <div
            className="absolute inset-0 bg-neutral-900/30"
            onClick={() => setDeleting(null)}
          />
          <div className="relative w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-neutral-900">Excluir categoria</h2>
            <p className="mt-2 text-sm text-neutral-500">
              Tem certeza que deseja excluir{' '}
              <span className="font-medium text-neutral-900">{deleting.name}</span>? Categorias com
              lançamentos vinculados não podem ser excluídas.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
