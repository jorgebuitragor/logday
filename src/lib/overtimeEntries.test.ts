import { describe, expect, it } from 'vitest';
import type { OvertimeEntry } from '../types/overtime';
import { findOverlaps, overtimeMonthsAround, parseOvertimeMonth } from './overtimeEntries';

const entry = (id: string, fecha: string, horaInicio: string, horaFinal: string): OvertimeEntry => ({
  id, fecha, horaInicio, horaFinal, solicitadaPor: 'DSI', actividad: 'Soporte', observaciones: 'pay',
  totalHoras: 0, extrasDiurnas: 0, extrasNocturnas: 0, extrasDiurnasFestivas: 0, extrasNocturnasFestivas: 0,
});

describe('parseOvertimeMonth', () => {
  it('lee las entradas y trata un archivo vacío como un mes sin entradas', () => {
    const e = entry('a', '2026-10-01', '18:00', '20:00');
    expect(parseOvertimeMonth(`---\n${JSON.stringify({ entries: [e] })}\n---\n`)).toEqual([e]);
    expect(parseOvertimeMonth(`---\r\n{"entries":[]}\r\n---\r\n`)).toEqual([]);
    expect(parseOvertimeMonth('  \n')).toEqual([]);
  });

  it.each([
    ['sin frontmatter', 'hola'],
    ['JSON cortado', '---\n{"entries": [\n---\n'],
    ['sin lista', '---\n{"entries": 3}\n---\n'],
  ])('falla %s, para no escribir encima', (_name, raw) => {
    expect(() => parseOvertimeMonth(raw)).toThrow();
  });
});

describe('findOverlaps', () => {
  const night = entry('n', '2026-09-30', '22:00', '02:00');

  it('ve un cruce con la víspera que pasa la medianoche, y al revés', () => {
    expect(findOverlaps([night], '2026-10-01', '01:00', '03:00')).toEqual([night]);
    const morning = entry('m', '2026-10-01', '01:00', '03:00');
    expect(findOverlaps([morning], '2026-09-30', '22:00', '02:00')).toEqual([morning]);
  });

  it('tocarse en un extremo no es cruzarse, y se puede excluir la propia', () => {
    expect(findOverlaps([night], '2026-10-01', '02:00', '03:00')).toEqual([]);
    expect(findOverlaps([night], '2026-09-30', '22:00', '23:00', 'n')).toEqual([]);
  });

  it('los meses vecinos', () => {
    expect(overtimeMonthsAround('2026-10-01')).toEqual(['2026-09', '2026-10']);
    expect(overtimeMonthsAround('2026-12-31')).toEqual(['2026-12', '2027-01']);
    expect(overtimeMonthsAround('2026-10-15')).toEqual(['2026-10']);
  });
});
