import { useMemo, useState } from 'react';

export function useMonth() {
  const [offset, setOffset] = useState(0);

  const date = useMemo(() => {
    const now = new Date();
    now.setDate(1);
    now.setMonth(now.getMonth() + offset);
    return now;
  }, [offset]);

  const label = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date),
    [date]
  );

  return {
    date,
    label,
    prev: () => setOffset((value) => value - 1),
    next: () => setOffset((value) => value + 1),
  };
}
