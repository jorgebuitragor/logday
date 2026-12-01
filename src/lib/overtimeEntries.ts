// Lectura del archivo de un mes y cruces de horario entre horas extra. Lo
// comparten el store, el editor y la extensión MCP.
import type { OvertimeEntry } from '../types/overtime';

/** Entradas de un archivo de mes (JSON en el frontmatter). Falla si hay
 *  contenido y no se entiende: tratarlo como un mes vacío haría que la
 *  siguiente escritura borrara lo que había. */
export function parseOvertimeMonth(raw: string): OvertimeEntry[] {
  if (!raw.trim()) return [];
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) throw new Error('Overtime file without frontmatter');
  const parsed = JSON.parse(match[1]) as { entries?: unknown };
  if (parsed.entries === undefined) return [];
  if (!Array.isArray(parsed.entries)) throw new Error('Overtime file without a list of entries');
  return parsed.entries as OvertimeEntry[];
}

/** Inicio y fin en minutos absolutos; si el fin no es posterior, cruza la
 *  medianoche (como en `calcOvertimeBreakdown`). */
export function overtimeRange(date: string, start: string, end: string): [number, number] {
  const [y, m, d] = date.split('-').map(Number);
  const day = Date.UTC(y, m - 1, d) / 60_000;
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const from = day + minutes(start);
  const to = day + minutes(end);
  return [from, to <= from ? to + 24 * 60 : to];
}

/** `YYYY-MM` de los días vecinos: un registro de la víspera puede cruzar
 *  hasta este día, y este puede cruzar al siguiente. */
export function overtimeMonthsAround(date: string): string[] {
  const [y, m, d] = date.split('-').map(Number);
  const months = [-1, 0, 1].map((offset) => new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 7));
  return [...new Set(months)];
}

/** Las entradas que se cruzan con ese horario. Tocarse en un extremo no es
 *  cruzarse. */
export function findOverlaps(
  entries: readonly OvertimeEntry[],
  date: string,
  start: string,
  end: string,
  excludeId?: string,
): OvertimeEntry[] {
  const [from, to] = overtimeRange(date, start, end);
  return entries.filter((e) => {
    if (excludeId && e.id === excludeId) return false;
    const [a, b] = overtimeRange(e.fecha, e.horaInicio, e.horaFinal);
    return from < b && a < to;
  });
}
