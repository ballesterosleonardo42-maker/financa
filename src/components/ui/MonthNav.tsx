import { ChevronLeft, ChevronRight } from 'lucide-react';

interface MonthNavProps {
  label: string;
  onPrev: () => void;
  onNext: () => void;
}

export function MonthNav({ label, onPrev, onNext }: MonthNavProps) {
  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white p-1">
      <button
        type="button"
        onClick={onPrev}
        className="rounded-md p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
        aria-label="Mês anterior"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="min-w-36 text-center text-sm font-medium capitalize text-neutral-900">
        {label}
      </span>
      <button
        type="button"
        onClick={onNext}
        className="rounded-md p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
        aria-label="Próximo mês"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
