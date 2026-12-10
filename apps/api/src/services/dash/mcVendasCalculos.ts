/**
 * Fórmulas da MC Vendas (margem de contribuição venda a venda).
 * Ver Specs/spec_modulo_dash.md, seção 2.
 *
 * Empresa de **lucro real**: a conta compara a receita, já sem os tributos
 * destacados na NF de saída, com o **custo líquido** — o custo de entrada sem
 * os créditos de ICMS, PIS e COFINS. É a resposta à pendência 6 do spec de Faturamento (seção 9),
 * que media a margem contra custo bruto.
 *
 * Vivem aqui, e só aqui, pelo mesmo motivo de `faturamentoCalculos.ts`: são
 * lineares nos insumos, então a mesma função serve para uma linha e para um
 * total vindo de `SUM()`.
 */

/** Os sete números que formam a MC. Servem tanto a uma linha quanto a um total. */
export interface ComponentesMc {
  /** Valor da mercadoria vendida. */
  vendas: number;
  /** Custo líquido de créditos (unitário × quantidade). `null` = custo desconhecido, nunca zero. */
  custoLiquido: number | null;
  icms: number;
  /** PIS + COFINS de saída. */
  pisCofins: number;
  /** DIFAL + FECP: os dois são devidos ao estado de destino na mesma operação. */
  difal: number;
  /** Comissão e taxas do marketplace. */
  tarifa: number;
  /** Frete pago pelo vendedor. */
  frete: number;
}

/** Colunas de `etl_fatcom` que a MC lê, mais o custo líquido vindo do Fechamento. */
export interface InsumosLinhaMc {
  qtde: number;
  vt_merc: number;
  vt_icms: number;
  vt_pis: number;
  vt_cofins: number;
  vt_icms_difal: number;
  vt_fecp: number;
  vt_tx_fatur: number;
  vt_add_frete: number;
  /** Custo líquido unitário. `null` quando o produto não tem Fechamento de Custo. */
  vu_custo_liquido: number | null;
}

export function componentesDaLinha(l: InsumosLinhaMc): ComponentesMc {
  return {
    vendas: l.vt_merc,
    custoLiquido: l.vu_custo_liquido === null ? null : l.qtde * l.vu_custo_liquido,
    icms: l.vt_icms,
    pisCofins: l.vt_pis + l.vt_cofins,
    difal: l.vt_icms_difal + l.vt_fecp,
    tarifa: l.vt_tx_fatur,
    frete: l.vt_add_frete,
  };
}

/**
 * MC = vendas − custo líquido − ICMS − PIS/COFINS − DIFAL − tarifa − frete.
 *
 * IPI e ICMS-ST ficam de fora de propósito: são cobrados por fora do valor
 * da mercadoria, então não saem da receita que `vendas` representa.
 *
 * `null` sem custo: margem sobre custo desconhecido não é zero, é "não sei".
 */
export function calcularMc(c: ComponentesMc): number | null {
  if (c.custoLiquido === null) return null;
  return c.vendas - c.custoLiquido - c.icms - c.pisCofins - c.difal - c.tarifa - c.frete;
}

/** `valor` em pontos percentuais de `base`. `null` quando não há base ou valor. */
export function percentualSobre(valor: number | null, base: number): number | null {
  if (valor === null || base === 0) return null;
  return (valor / base) * 100;
}

/**
 * Alíquota de um imposto como está na nota. Usa a alíquota informada no
 * item; quando ela não vem (zero) mas há valor e base, recupera por
 * valor ÷ base. `null` quando não há imposto ou não há base.
 *
 * Não confundir com `percentualSobre(valor, vendas)`, que é o peso do
 * imposto sobre o preço de venda. Os dois diferem sempre que a base não é o
 * valor da mercadoria: ICMS de 7% sobre mercadoria + frete pesa mais de 7%
 * da mercadoria; PIS/COFINS de 9,25% sobre a base sem ICMS pesa menos.
 */
export function aliquotaDaNota(aliquotaInformada: number, valor: number, base: number): number | null {
  if (valor === 0) return null;
  if (aliquotaInformada > 0) return aliquotaInformada;
  if (base > 0) return (valor / base) * 100;
  return null;
}

export const FAIXAS_MC = ['lt10', 'f1015', 'f1520', 'f2025', 'ge25', 'semcusto'] as const;
export type FaixaMc = (typeof FAIXAS_MC)[number];

/**
 * Faixa de MC % de uma linha. `null` quando há custo mas não há base para o
 * percentual (venda de valor zero) — a linha não pertence a faixa nenhuma.
 */
export function classificarFaixa(percMc: number | null, temCusto: boolean): FaixaMc | null {
  if (!temCusto) return 'semcusto';
  if (percMc === null) return null;
  if (percMc < 10) return 'lt10';
  if (percMc < 15) return 'f1015';
  if (percMc < 20) return 'f1520';
  if (percMc < 25) return 'f2025';
  return 'ge25';
}

export type ClasseAbc = 'A' | 'B' | 'C';

/**
 * Curva ABC sobre a MC: A até 80% da MC positiva acumulada, B até 95%, C o
 * restante. Devolve a classe na mesma ordem da entrada.
 *
 * Produto com MC negativa ou zero é C: não contribui, então não pode ocupar
 * lugar na curva. Produto sem custo fica `null` — não dá para classificar o
 * que não se mede.
 */
export function classificarAbc(mcs: (number | null)[]): (ClasseAbc | null)[] {
  const totalPositivo = mcs.reduce<number>((soma, mc) => soma + (mc !== null && mc > 0 ? mc : 0), 0);
  const classes: (ClasseAbc | null)[] = mcs.map(() => null);

  const ordem = mcs
    .map((mc, indice) => ({ mc, indice }))
    .filter((item): item is { mc: number; indice: number } => item.mc !== null)
    .sort((a, b) => b.mc - a.mc);

  let acumulado = 0;
  for (const { mc, indice } of ordem) {
    if (mc <= 0 || totalPositivo === 0) {
      classes[indice] = 'C';
      continue;
    }
    // A classe é decidida pelo acumulado ANTES do item: o produto que cruza
    // os 80% ainda é A, senão um campeão sozinho acima de 80% cairia em B.
    const antes = acumulado / totalPositivo;
    classes[indice] = antes < 0.8 ? 'A' : antes < 0.95 ? 'B' : 'C';
    acumulado += mc;
  }

  return classes;
}

// ---- Preço para uma meta de margem ----

/** Metas de MC % para as quais a tela mostra o preço. A primeira é a da coluna "Preço p/ 5%". */
export const METAS_PRECO = [5, 8, 10, 15, 20] as const;

/**
 * Premissas por unidade tiradas de uma venda já feita: o que muda com o
 * preço (tarifa e imposto, em % da venda) e o que não muda (custo e frete,
 * em R$). Mesma conta do `preco.js` do JNAKAO27.
 */
export interface PremissasPreco {
  precoUnitario: number;
  custoUnitario: number;
  freteUnitario: number;
  /** Tarifa do canal em % do valor da venda. */
  tarifaPerc: number;
  /** ICMS + PIS/COFINS + DIFAL em % do valor da venda. */
  impostoPerc: number;
}

/** `null` sem custo, sem venda ou sem quantidade: não há de onde tirar a premissa. */
export function premissasPreco(c: ComponentesMc, qtde: number): PremissasPreco | null {
  if (c.custoLiquido === null || !(c.vendas > 0) || !(qtde > 0)) return null;
  return {
    precoUnitario: c.vendas / qtde,
    custoUnitario: c.custoLiquido / qtde,
    freteUnitario: c.frete / qtde,
    tarifaPerc: (c.tarifa / c.vendas) * 100,
    impostoPerc: ((c.icms + c.pisCofins + c.difal) / c.vendas) * 100,
  };
}

/**
 * Preço unitário que deixa a MC % pedida, mantidas as premissas:
 * preço = (custo + frete) ÷ (1 − tarifa% − imposto% − meta%).
 *
 * Arredonda para cima no centavo, para nunca ficar abaixo da meta. `null`
 * quando tarifa + imposto + meta não cabem no preço (sobra de 1% ou menos):
 * nenhum preço chega lá.
 */
export function precoParaMeta(p: PremissasPreco, meta: number): number | null {
  const sobra = 1 - (p.tarifaPerc + p.impostoPerc + meta) / 100;
  if (!(sobra > 0.01)) return null;
  return Math.ceil(((p.custoUnitario + p.freteUnitario) / sobra) * 100 - 1e-6) / 100;
}

// ---- Previsão do mês ----

export interface EntradaPrevisao {
  diasNoMes: number;
  /** Dia do mês até onde há realizado (hoje, no mês em andamento). */
  diaReferencia: number;
  emAndamento: boolean;
  /** Realizado do dia 1 até o dia de referência, inclusive o dia em andamento. */
  realizado: number;
  /** Realizado só dos dias fechados (dia 1 até a véspera do dia de referência). */
  realizadoDiasFechados: number;
}

export interface ResultadoPrevisao {
  /** `null` quando ainda não há dia fechado para tirar a média (dia 1 do mês). */
  previsto: number | null;
  mediaDiaria: number | null;
  diasFechados: number;
  diasRestantes: number;
}

/**
 * previsto = realizado + média diária dos dias fechados × dias que faltam.
 *
 * O dia em andamento entra no realizado mas não na média: metade de um dia
 * puxaria a média para baixo. É a conta do JNAKAO27 (10/12: realizado +
 * média dos 9 dias fechados × 21 dias).
 */
export function preverMes(e: EntradaPrevisao): ResultadoPrevisao {
  if (!e.emAndamento) {
    return { previsto: e.realizado, mediaDiaria: null, diasFechados: e.diaReferencia, diasRestantes: 0 };
  }
  const diasFechados = Math.max(0, e.diaReferencia - 1);
  const diasRestantes = Math.max(0, e.diasNoMes - e.diaReferencia);
  if (diasFechados === 0) return { previsto: null, mediaDiaria: null, diasFechados, diasRestantes };
  const mediaDiaria = e.realizadoDiasFechados / diasFechados;
  return { previsto: e.realizado + mediaDiaria * diasRestantes, mediaDiaria, diasFechados, diasRestantes };
}
