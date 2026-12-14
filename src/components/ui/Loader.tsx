import { Loader2 } from 'lucide-react';

interface LoaderProps {
  label?: string;
}

export function Loader({ label }: LoaderProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12">
      <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
      {label ? <p className="text-sm text-neutral-500">{label}</p> : null}
    </div>
  );
}
