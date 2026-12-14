import { useState } from 'react';
import { AppLayout } from '@/layouts/AppLayout';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { CategoriesPage } from '@/pages/CategoriesPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { OrcamentoPage } from '@/pages/modules/OrcamentoPage';
import { LancamentosPage } from '@/pages/modules/LancamentosPage';
import { ContasPage } from '@/pages/modules/ContasPage';
import { CaixinhasPage } from '@/pages/modules/CaixinhasPage';
import { CartoesPage } from '@/pages/modules/CartoesPage';
import { MetasPage } from '@/pages/modules/MetasPage';
import { PlanejamentoPage } from '@/pages/modules/PlanejamentoPage';
import { FechamentoPage } from '@/pages/modules/FechamentoPage';
import { Loader } from '@/components/ui/Loader';
import { useAuth } from '@/hooks/useAuth';
import type { ModuleId } from '@/types';

function ModulePage({ id, onNavigate }: { id: ModuleId; onNavigate: (id: ModuleId) => void }) {
  switch (id) {
    case 'painel':
      return <DashboardPage />;
    case 'orcamento':
      return <OrcamentoPage />;
    case 'lancamentos':
      return <LancamentosPage onManageCategories={() => onNavigate('categorias')} />;
    case 'contas':
      return <ContasPage />;
    case 'caixinhas':
      return <CaixinhasPage />;
    case 'cartoes':
      return <CartoesPage />;
    case 'metas':
      return <MetasPage />;
    case 'planejamento':
      return <PlanejamentoPage />;
    case 'fechamento':
      return <FechamentoPage />;
    case 'categorias':
      return <CategoriesPage />;
    case 'configuracoes':
      return <SettingsPage />;
    default:
      return null;
  }
}

export default function App() {
  const { session, loading } = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleId>('painel');

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50">
        <Loader label="Carregando sua conta..." />
      </div>
    );
  }

  if (!session) {
    return <AuthPage />;
  }

  return (
    <AppLayout active={activeModule} onNavigate={setActiveModule}>
      <ModulePage id={activeModule} onNavigate={setActiveModule} />
    </AppLayout>
  );
}
