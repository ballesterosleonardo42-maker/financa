const SALARY_DAY_KEY = 'financas:user-preferences:v1';

function readPreferences(userId: string): Record<string, unknown> {
  const raw = window.localStorage.getItem(`${SALARY_DAY_KEY}:${userId}`);
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === 'object' ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

export function getLocalSalaryDay(userId: string): number | null {
  try {
    const value = readPreferences(userId).salaryDay;
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 31 ? value : null;
  } catch {
    return null;
  }
}

export function setLocalSalaryDay(userId: string, day: number | null): void {
  if (day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) throw new Error('O dia de recebimento precisa estar entre 1 e 31.');
  const preferences = readPreferences(userId);
  if (day === null) delete preferences.salaryDay;
  else preferences.salaryDay = day;
  window.localStorage.setItem(`${SALARY_DAY_KEY}:${userId}`, JSON.stringify(preferences));
}
