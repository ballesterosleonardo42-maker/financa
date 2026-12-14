import { Wallet } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';

interface ModuleShellProps {
  title: string;
  description: string;
  toolbar?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  children?: React.ReactNode;
}

export function ModuleShell({
  title,
  description,
  toolbar,
  emptyTitle,
  emptyDescription,
  children,
}: ModuleShellProps) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description} action={toolbar} />
      {children ?? (emptyTitle ? (
        <EmptyState icon={Wallet} title={emptyTitle} description={emptyDescription} />
      ) : null)}
    </div>
  );
}
