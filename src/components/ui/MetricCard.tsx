import type { LucideIcon } from 'lucide-react';

interface MetricCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  accent?: 'emerald' | 'rose' | 'neutral';
}

const ACCENTS = {
  emerald: 'bg-emerald-50 text-emerald-600',
  rose: 'bg-rose-50 text-rose-600',
  neutral: 'bg-neutral-100 text-neutral-500',
};

export function MetricCard({ icon: Icon, label, value, accent = 'neutral' }: MetricCardProps) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5">
      <div className="flex items-center gap-3">
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${ACCENTS[accent]}`}>
          <Icon className="h-[18px] w-[18px]" />
        </div>
        <p className="text-sm text-neutral-500">{label}</p>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight text-neutral-900">{value}</p>
    </div>
  );
}
