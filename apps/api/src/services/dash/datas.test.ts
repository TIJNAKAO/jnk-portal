import { describe, expect, test } from 'vitest';
import { diaDoMes, diasNoMes, fimDoMes, hojeBrasilia, inicioDoMes, vespera } from './datas.js';

describe('datas do DASH', () => {
  test('hoje em Brasília: 01h UTC ainda é o dia anterior', () => {
    expect(hojeBrasilia(new Date('2026-12-11T01:00:00Z'))).toBe('2026-12-10');
    expect(hojeBrasilia(new Date('2026-12-10T15:00:00Z'))).toBe('2026-12-10');
  });

  test('dias no mês, inclusive fevereiro bissexto', () => {
    expect(diasNoMes(2026, 12)).toBe(31);
    expect(diasNoMes(2026, 2)).toBe(28);
    expect(diasNoMes(2028, 2)).toBe(29);
  });

  test('início e fim de mês com deslocamento atravessando o ano', () => {
    expect(inicioDoMes('2026-01-15', -1)).toBe('2025-12-01');
    expect(fimDoMes('2026-01-15', -1)).toBe('2025-12-31');
    expect(inicioDoMes('2026-12-10', -11)).toBe('2026-01-01');
    expect(fimDoMes('2026-03-10')).toBe('2026-03-31');
  });

  test('dia do mês limitado ao fim do mês, e véspera', () => {
    expect(diaDoMes('2026-02-01', 31)).toBe('2026-02-28');
    expect(diaDoMes('2026-11-01', 10)).toBe('2026-11-10');
    expect(vespera('2026-12-01')).toBe('2026-11-30');
  });
});
