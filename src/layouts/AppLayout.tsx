import { useEffect, useState, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { Sidebar } from '@/layouts/Sidebar';
import type { ModuleId } from '@/types';

interface AppLayoutProps {
  active: ModuleId;
  onNavigate: (id: ModuleId) => void;
  children: ReactNode;
}

export function AppLayout({ active, onNavigate, children }: AppLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    const closeOnDesktop = () => {
      if (window.matchMedia('(min-width: 1024px)').matches) setMobileMenuOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', closeOnDesktop);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', closeOnDesktop);
    };
  }, [mobileMenuOpen]);

  const handleNavigate = (id: ModuleId) => {
    setMobileMenuOpen(false);
    onNavigate(id);
  };

  return (
    <div className="min-h-screen bg-neutral-50 lg:flex">
      <Sidebar
        active={active}
        onNavigate={handleNavigate}
        mobileOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 w-full shrink-0 items-center justify-between border-b border-neutral-200 bg-white px-4 sm:px-6 lg:justify-end">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-2 text-neutral-600 hover:bg-neutral-100 lg:hidden"
            aria-label="Abrir menu"
            aria-controls="mobile-navigation"
            aria-expanded={mobileMenuOpen}
          >
            <Menu className="h-5 w-5" />
          </button>
          <img
            src="/composicao-logo.png"
            alt="Composição"
            className="h-8 w-32 object-cover object-center sm:h-9 sm:w-36"
          />
        </header>
        <main className="min-w-0 flex-1">
          <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
