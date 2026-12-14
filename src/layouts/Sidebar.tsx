import {
  ArrowDownToLine,
  ArrowLeftRight,
  CreditCard,
  Grid2X2,
  LayoutList,
  LogOut,
  PiggyBank,
  Receipt,
  Settings,
  Shapes,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { signOut } from '@/services/authService';
import type { ModuleId } from '@/types';

export interface NavItem {
  id: ModuleId;
  label: string;
  icon: typeof Wallet;
}

const MAIN_ITEMS: NavItem[] = [
  { id: 'painel', label: 'Painel', icon: Grid2X2 },
  { id: 'orcamento', label: 'Orçamento', icon: LayoutList },
  { id: 'lancamentos', label: 'Lançamentos', icon: ArrowLeftRight },
  { id: 'contas', label: 'Contas', icon: Wallet },
  { id: 'caixinhas', label: 'Caixinhas', icon: PiggyBank },
  { id: 'cartoes', label: 'Cartões', icon: CreditCard },
  { id: 'metas', label: 'Metas', icon: Target },
  { id: 'planejamento', label: 'Planejamento', icon: ArrowDownToLine },
  { id: 'fechamento', label: 'Fechamento', icon: Receipt },
  { id: 'categorias', label: 'Categorias', icon: Shapes },
];

const BOTTOM_ITEMS: NavItem[] = [{ id: 'configuracoes', label: 'Configurações', icon: Settings }];

interface SidebarProps {
  active: ModuleId;
  onNavigate: (id: ModuleId) => void;
  mobileOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ active, onNavigate, mobileOpen, onClose }: SidebarProps) {
  const { user } = useAuth();

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error('Erro ao sair da conta:', error);
    }
  };

  const renderItems = (items: NavItem[]) =>
    items.map((item) => {
      const Icon = item.icon;
      const isActive = item.id === active;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onNavigate(item.id)}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
            isActive
              ? 'bg-emerald-50 font-medium text-emerald-700'
              : 'text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'
          }`}
        >
          <Icon
            className={`h-[18px] w-[18px] ${isActive ? 'text-emerald-600' : 'text-neutral-400'}`}
          />
          {item.label}
        </button>
      );
    });

  const content = (
    <div className="flex h-full flex-col bg-white border-r border-neutral-200">
      <div className="flex items-center gap-2.5 px-5 pt-6 pb-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600">
          <Wallet className="h-5 w-5 text-white" />
        </div>
        <div>
          <p className="text-base font-semibold text-neutral-900 leading-tight">Finance App</p>
          <p className="text-xs text-neutral-500">Gestão pessoal</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">{renderItems(MAIN_ITEMS)}</nav>

      <div className="border-t border-neutral-200 px-3 py-3 space-y-0.5">
        {renderItems(BOTTOM_ITEMS)}
      </div>

      <div className="border-t border-neutral-200 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-sm font-medium text-neutral-600">
            {(user?.name ?? 'U').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-neutral-900">{user?.name}</p>
            <p className="truncate text-xs text-neutral-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            title="Sair da conta"
            className="rounded-lg p-2 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-red-600"
          >
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
        <p className="mt-2 pl-12 text-[10px] leading-4 text-neutral-400">
          Desenvolvido por © Composição 2026
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{content}</aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 h-full w-full cursor-default bg-neutral-900/30"
            onClick={onClose}
            aria-label="Fechar menu"
          />
          <div
            id="mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Navegação principal"
            className="absolute left-0 top-0 h-full w-72 max-w-[calc(100vw-2rem)] shadow-xl"
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100"
              aria-label="Fechar menu"
            >
              <X className="h-5 w-5" />
            </button>
            {content}
          </div>
        </div>
      ) : null}
    </>
  );
}
