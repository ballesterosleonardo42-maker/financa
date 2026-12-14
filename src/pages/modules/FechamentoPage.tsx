import { ClipboardCheck } from 'lucide-react';
import { ModuleShell } from '@/components/ModuleShell';
import { MonthNav } from '@/components/ui/MonthNav';
import { EmptyState } from '@/components/ui/EmptyState';
import { MetricCard } from '@/components/ui/MetricCard';
import { useMonth } from '@/hooks/useMonth';
import { ArrowDown, ArrowUp } from 'lucide-react';

export function FechamentoPage() {
  const month = useMonth();

  return (
    <ModuleShell
      title="Fechamento"
      description="Resumo mensal e comparação entre planejado e realizado."
      toolbar={<MonthNav label={month.label} onPrev={month.prev} onNext={month.next} />}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard icon={ArrowUp} label="Recebido no mês" value="—" accent="emerald" />
        <MetricCard icon={ArrowDown} label="Pago no mês" value="—" accent="rose" />
        <MetricCard icon={ClipboardCheck} label="Resultado do mês" value="—" />
      </div>

      <section className="rounded-xl border border-neutral-200 bg-white p-5">
        <h2 className="text-sm font-medium text-neutral-900">Planejado x Realizado</h2>
        <p className="mt-1 text-xs text-neutral-500">
          Comparação por categoria aparece aqui quando houver orçamento definido.
        </p>
        <div className="mt-4">
          <EmptyState
            icon={ClipboardCheck}
            title="Nada para fechar ainda"
            description="O resumo do mês será montado quando lançamentos e orçamentos existirem."
          />
        </div>
      </section>
    </ModuleShell>
  );
}
