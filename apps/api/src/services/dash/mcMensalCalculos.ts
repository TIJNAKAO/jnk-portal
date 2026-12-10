import { fimDoMes } from './datas.js';
import { montarAgregado, type AgregadoMc } from './mcVendas.js';

/**
 * Consolidação da MC Mensal em memória. Ver Specs/spec_modulo_dash.md, seção 4.
 *
 * O banco devolve as vendas já somadas por mês × produto; aqui cada grupo
 * recebe o custo do fechamento vigente **no fim do seu mês** (regra da
 * seção 2.2 aplicada mês a mês) e vira os totais por mês e por marca.
 * Separado da consulta para ser testável sem banco.
 */

/** Uma linha da consulta agregada: um produto num mês, separado entre até o dia de corte e depois. */
export interface LinhaMensal {
  /** `YYYY-MM`. */
  mes: string;
  grupoEmpresa: string;
  cdProduto: string;
  marca: string;
  /** Vendas do dia 1 até o dia de corte do mês (comparação "até o mesmo dia"). */
  ateODia: boolean;
  itens: number;
  qtde: number;
  vendas: number;
  icms: number;
  pisCofins: number;
  difal: number;
  tarifa: number;
  frete: number;
}

/** Fechamentos de um produto, em ordem crescente de período (`YYYY-MM-DD`). */
export type HistoricoCusto = { periodo: string; vuCusto: number }[];

export function chaveCusto(grupoEmpresa: string, cdProduto: string): string {
  return `${grupoEmpresa}|${cdProduto}`;
}

/** Custo do fechamento mais recente até `limite`, inclusive. `null` sem fechamento até lá. */
export function custoVigente(historico: HistoricoCusto | undefined, limite: string): number | null {
  if (!historico) return null;
  let custo: number | null = null;
  for (const h of historico) {
    if (h.periodo > limite) break;
    custo = h.vuCusto;
  }
  return custo;
}

/** Acumulador com as mesmas chaves de `SOMAS_SQL`, para reaproveitar `montarAgregado`. */
type Somas = Record<
  | 'itens'
  | 'itens_cc'
  | 'qtde'
  | 'vendas'
  | 'icms'
  | 'pis_cofins'
  | 'difal'
  | 'tarifa'
  | 'frete'
  | 'vendas_cc'
  | 'custo_cc'
  | 'icms_cc'
  | 'pis_cofins_cc'
  | 'difal_cc'
  | 'tarifa_cc'
  | 'frete_cc',
  number
>;

function somasVazias(): Somas {
  return {
    itens: 0,
    itens_cc: 0,
    qtde: 0,
    vendas: 0,
    icms: 0,
    pis_cofins: 0,
    difal: 0,
    tarifa: 0,
    frete: 0,
    vendas_cc: 0,
    custo_cc: 0,
    icms_cc: 0,
    pis_cofins_cc: 0,
    difal_cc: 0,
    tarifa_cc: 0,
    frete_cc: 0,
  };
}

function somar(s: Somas, l: LinhaMensal, custoUnitario: number | null) {
  s.itens += l.itens;
  s.qtde += l.qtde;
  s.vendas += l.vendas;
  s.icms += l.icms;
  s.pis_cofins += l.pisCofins;
  s.difal += l.difal;
  s.tarifa += l.tarifa;
  s.frete += l.frete;
  // Custo é do produto no mês: ou o grupo inteiro tem, ou nenhuma linha tem.
  if (custoUnitario === null) return;
  s.itens_cc += l.itens;
  s.vendas_cc += l.vendas;
  s.custo_cc += l.qtde * custoUnitario;
  s.icms_cc += l.icms;
  s.pis_cofins_cc += l.pisCofins;
  s.difal_cc += l.difal;
  s.tarifa_cc += l.tarifa;
  s.frete_cc += l.frete;
}

export interface ContagemMes {
  notas: number;
  skus: number;
}

export interface MesMc extends AgregadoMc {
  mes: string;
  emAndamento: boolean;
  notas: number;
  skus: number;
  /** Vendas por nota. `null` sem nota. */
  ticket: number | null;
  /** Do dia 1 até o dia de corte: base da comparação do mês em andamento com o anterior. */
  ateODia: AgregadoMc;
}

export interface MarcaMc {
  marca: string;
  total: AgregadoMc;
  porMes: Record<string, AgregadoMc>;
}

export interface ResultadoMensal {
  meses: MesMc[];
  marcas: MarcaMc[];
}

/** Marcas listadas na tabela por marca. As demais somam no mês a mês, só não ganham linha própria. */
export const LIMITE_MARCAS = 100;

/**
 * @param meses todos os `YYYY-MM` do período, em ordem; mês sem venda sai zerado
 * @param mesEmAndamento `YYYY-MM` do mês corrente, se estiver no período
 */
export function consolidarMensal(
  linhas: LinhaMensal[],
  custos: Map<string, HistoricoCusto>,
  contagens: Map<string, ContagemMes>,
  meses: string[],
  mesEmAndamento: string | null,
): ResultadoMensal {
  const porMes = new Map(meses.map((m) => [m, { total: somasVazias(), ateODia: somasVazias() }]));
  const porMarca = new Map<string, { total: Somas; porMes: Map<string, Somas> }>();
  const fimDe = new Map(meses.map((m) => [m, fimDoMes(`${m}-01`)]));

  for (const l of linhas) {
    const mes = porMes.get(l.mes);
    if (!mes) continue;
    const custo = custoVigente(custos.get(chaveCusto(l.grupoEmpresa, l.cdProduto)), fimDe.get(l.mes) ?? '');

    somar(mes.total, l, custo);
    if (l.ateODia) somar(mes.ateODia, l, custo);

    const rotulo = l.marca || '(sem marca)';
    let marca = porMarca.get(rotulo);
    if (!marca) {
      marca = { total: somasVazias(), porMes: new Map() };
      porMarca.set(rotulo, marca);
    }
    somar(marca.total, l, custo);
    let doMes = marca.porMes.get(l.mes);
    if (!doMes) {
      doMes = somasVazias();
      marca.porMes.set(l.mes, doMes);
    }
    somar(doMes, l, custo);
  }

  const resultadoMeses: MesMc[] = meses.map((m) => {
    const s = porMes.get(m)!;
    const contagem = contagens.get(m) ?? { notas: 0, skus: 0 };
    const total = montarAgregado(s.total);
    return {
      ...total,
      mes: m,
      emAndamento: m === mesEmAndamento,
      notas: contagem.notas,
      skus: contagem.skus,
      ticket: contagem.notas > 0 ? total.vendas / contagem.notas : null,
      ateODia: montarAgregado(s.ateODia),
    };
  });

  const resultadoMarcas: MarcaMc[] = [...porMarca.entries()]
    .map(([marca, s]) => ({
      marca,
      total: montarAgregado(s.total),
      porMes: Object.fromEntries([...s.porMes.entries()].map(([m, somas]) => [m, montarAgregado(somas)])),
    }))
    .sort((a, b) => b.total.vendas - a.total.vendas)
    .slice(0, LIMITE_MARCAS);

  return { meses: resultadoMeses, marcas: resultadoMarcas };
}
