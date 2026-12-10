import { describe, expect, test } from 'vitest';
import { chaveCusto, consolidarMensal, custoVigente, type HistoricoCusto, type LinhaMensal } from './mcMensalCalculos.js';

/** MC Mensal (Specs/spec_modulo_dash.md, seção 4). */

function linha(s: Partial<LinhaMensal> = {}): LinhaMensal {
  return {
    mes: '2026-11',
    grupoEmpresa: 'JNK',
    cdProduto: 'P1',
    marca: 'MAKITA',
    ateODia: true,
    itens: 1,
    qtde: 1,
    vendas: 100,
    icms: 0,
    pisCofins: 0,
    difal: 0,
    tarifa: 0,
    frete: 0,
    ...s,
  };
}

const HISTORICO: HistoricoCusto = [
  { periodo: '2026-09-30', vuCusto: 40 },
  { periodo: '2026-10-31', vuCusto: 50 },
  { periodo: '2026-11-30', vuCusto: 60 },
];

describe('custoVigente', () => {
  test('pega o fechamento mais recente até o limite', () => {
    expect(custoVigente(HISTORICO, '2026-10-31')).toBe(50);
    expect(custoVigente(HISTORICO, '2026-12-31')).toBe(60);
  });

  test('antes do primeiro fechamento, ou sem histórico, não há custo', () => {
    expect(custoVigente(HISTORICO, '2026-08-31')).toBeNull();
    expect(custoVigente(undefined, '2026-12-31')).toBeNull();
  });
});

describe('consolidarMensal', () => {
  const custos = new Map([[chaveCusto('JNK', 'P1'), HISTORICO]]);

  test('cada mês usa o custo do próprio fechamento, não o mais recente', () => {
    const r = consolidarMensal(
      [linha({ mes: '2026-10' }), linha({ mes: '2026-11' })],
      custos,
      new Map(),
      ['2026-10', '2026-11'],
      null,
    );
    expect(r.meses[0]!.mc).toBe(50); // 100 − 50 (custo de outubro)
    expect(r.meses[1]!.mc).toBe(40); // 100 − 60 (custo de novembro)
  });

  test('venda sem custo fica fora da MC e baixa a cobertura', () => {
    const r = consolidarMensal(
      [linha({ mes: '2026-11' }), linha({ mes: '2026-11', cdProduto: 'SEM', vendas: 300 })],
      custos,
      new Map(),
      ['2026-11'],
      null,
    );
    const nov = r.meses[0]!;
    expect(nov.vendas).toBe(400);
    expect(nov.mc).toBe(40);
    expect(nov.percMc).toBe(40); // sobre os 100 com custo, não sobre os 400
    expect(nov.cobertura).toBe(25);
  });

  test('mês sem venda sai zerado, com MC desconhecida', () => {
    const r = consolidarMensal([], custos, new Map(), ['2026-11'], '2026-11');
    expect(r.meses[0]!.vendas).toBe(0);
    expect(r.meses[0]!.mc).toBeNull();
    expect(r.meses[0]!.emAndamento).toBe(true);
  });

  test('"até o dia" soma só as linhas marcadas; ticket = vendas ÷ notas', () => {
    const r = consolidarMensal(
      [linha({ ateODia: true, vendas: 100 }), linha({ ateODia: false, vendas: 200 })],
      custos,
      new Map([['2026-11', { notas: 3, skus: 1 }]]),
      ['2026-11'],
      null,
    );
    expect(r.meses[0]!.ateODia.vendas).toBe(100);
    expect(r.meses[0]!.vendas).toBe(300);
    expect(r.meses[0]!.ticket).toBe(100);
  });

  test('marcas ordenadas por vendas, com o mês a mês de cada uma', () => {
    const r = consolidarMensal(
      [
        linha({ marca: 'BOSCH', vendas: 50 }),
        linha({ marca: 'MAKITA', vendas: 500 }),
        linha({ marca: '', vendas: 10 }),
      ],
      custos,
      new Map(),
      ['2026-11'],
      null,
    );
    expect(r.marcas.map((m) => m.marca)).toEqual(['MAKITA', 'BOSCH', '(sem marca)']);
    expect(r.marcas[0]!.porMes['2026-11']!.vendas).toBe(500);
  });
});
