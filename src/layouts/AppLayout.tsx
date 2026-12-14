import type { ReactNode } from 'react';
import { Sidebar } from '@/layouts/Sidebar';
import type { ModuleId } from '@/types';

interface AppLayoutProps {
  active: ModuleId;
  onNavigate: (id: ModuleId) => void;
  children: ReactNode;
}

export function AppLayout({ active, onNavigate, children }: AppLayoutProps) {
  return (
    <div className="flex min-h-screen bg-neutral-50">
      <Sidebar active={active} onNavigate={onNavigate} />
      <main className="flex-1 min-w-0">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>
    </div>
  );
}
