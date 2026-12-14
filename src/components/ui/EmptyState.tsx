import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
}

export function EmptyState({ icon: Icon, title, description }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-200 bg-neutral-50/60 px-6 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white border border-neutral-200">
        <Icon className="h-5 w-5 text-neutral-400" />
      </div>
      <p className="text-sm font-medium text-neutral-700">{title}</p>
      {description ? (
        <p className="max-w-xs text-sm text-neutral-500">{description}</p>
      ) : null}
    </div>
  );
}
