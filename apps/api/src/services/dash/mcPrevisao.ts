import type { RowDataPacket } from 'mysql2';
import { pool } from '../../config/database.js';
import type { EmpresaPermitida } from '../escopoEmpresas.js';
import { diaDoMes, diasNoMes, fimDoMes, inicioDoMes, partes, vespera } from './datas.js';
import { SOMAS_SQL, montarAgregado, montarConsulta, type AgregadoMc, type FiltroMcVendas } from './mcVendas.js';
import { percentualSobre, preverMes } from './mcVendasCalculos.js';

/**
 * Previsão de vendas e MC do mês, para o painel da MC Vendas.
 * Ver Specs/spec_modulo_dash.md, seção 2.7.
 *
 * Trazida do JNAKAO27: previsto = realizado + média diária dos dias
 * fechados × dias que faltam. A diferença é a base: lá, o pedido do Mercado
 * Livre no instante da venda; aqui, a NF que já passou pelo ETL. A venda de
 * hoje entra conforme é faturada.
 *
 * Cada período usa o custo do fechamento vigente no seu próprio fim (regra
 * da seção 2.2), então o mês anterior é comparado com o custo dele.
 */

/** A previsão olha o mês inteiro: período e faixa da tabela não se aplicam. */
export type FiltroPrevisao = Omit<FiltroMcVendas, 'dataInicio' | 'dataFim' | 'faixa'>;

export interface AgregadoPeriodo extends AgregadoMc {
  de: string;
  ate: string;
  notas: number;
  /** Produtos diferentes vendidos. */
  skus: number;
}

async function agregar(filtros: FiltroPrevisao, escopo: EmpresaPermitida[], de: string, ate: string): Promise<AgregadoPeriodo> {
  const { from, where, params } = montarConsulta({ ...filtros, dataInicio: de, dataFim: ate }, escopo, false);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SOMAS_SQL},
            COUNT(DISTINCT CONCAT_WS('|', f.origem_dados, f.cd_filial, f.nf, f.serie)) AS notas,
            COUNT(DISTINCT f.cd_produto) AS skus
       FROM ${from} WHERE ${where}`,
    params,
  );
  const l = rows[0] ?? ({} as RowDataPacket);
  return { ...montarAgregado(l), de, ate, notas: Number(l.notas ?? 0), skus: Number(l.skus ?? 0) };
}

export interface PrevisaoMes {
  /** `YYYY-MM` do mês previsto. */
  mes: string;
  emAndamento: boolean;
  diaReferencia: number;
  diasNoMes: number;
  diasFechados: number;
  diasRestantes: number;
  /** Média diária de vendas dos dias fechados. `null` no dia 1 ou em mês encerrado. */
  mediaDiaria: number | null;
  vendasPrevistas: number | null;
  /** MC prevista, só sobre as vendas com custo (seção 2.4). */
  mcPrevista: number | null;
  percMcPrevista: number | null;
  /** Realizado do mês até o dia de referência. */
  atual: AgregadoPeriodo;
  /** Mês anterior inteiro. */
  anterior: AgregadoPeriodo;
  /** Mês anterior do dia 1 até o mesmo dia do mês ("mesmo período"). */
  anteriorAteODia: AgregadoPeriodo;
}

/**
 * @param referencia data cujo mês se quer prever (o fim do período filtrado na tela)
 * @param hoje hoje no calendário de Brasília
 */
export async function buscarPrevisao(
  filtros: FiltroPrevisao,
  escopo: EmpresaPermitida[],
  referencia: string,
  hoje: string,
): Promise<PrevisaoMes> {
  const inicio = inicioDoMes(referencia);
  const { ano, mes } = partes(referencia);
  const totalDias = diasNoMes(ano, mes);
  const emAndamento = inicio === inicioDoMes(hoje);
  const diaReferencia = emAndamento ? partes(hoje).dia : totalDias;
  const fimRealizado = emAndamento ? hoje : fimDoMes(referencia);

  const inicioAnterior = inicioDoMes(referencia, -1);

  // Em sequência, não em paralelo: o banco tem 1 vCPU e cada consulta
  // materializa o custo vigente do fechamento inteiro.
  const atual = await agregar(filtros, escopo, inicio, fimRealizado);
  const fechados = emAndamento && diaReferencia > 1 ? await agregar(filtros, escopo, inicio, vespera(hoje)) : null;
  const anterior = await agregar(filtros, escopo, inicioAnterior, fimDoMes(referencia, -1));
  const anteriorAteODia = await agregar(filtros, escopo, inicioAnterior, diaDoMes(inicioAnterior, diaReferencia));

  const base = { diasNoMes: totalDias, diaReferencia, emAndamento };
  const vendas = preverMes({ ...base, realizado: atual.vendas, realizadoDiasFechados: fechados?.vendas ?? 0 });
  const vendasComCusto = preverMes({
    ...base,
    realizado: atual.comCusto.vendas,
    realizadoDiasFechados: fechados?.comCusto.vendas ?? 0,
  });
  // MC dos dias fechados desconhecida (nenhuma venda com custo) vale zero na
  // média: o realizado com custo continua sendo o que se sabe.
  const mc =
    atual.mc === null
      ? null
      : preverMes({ ...base, realizado: atual.mc, realizadoDiasFechados: fechados?.mc ?? 0 }).previsto;

  return {
    mes: inicio.slice(0, 7),
    emAndamento,
    diaReferencia,
    diasNoMes: totalDias,
    diasFechados: vendas.diasFechados,
    diasRestantes: vendas.diasRestantes,
    mediaDiaria: vendas.mediaDiaria,
    vendasPrevistas: vendas.previsto,
    mcPrevista: mc,
    percMcPrevista: vendasComCusto.previsto === null ? null : percentualSobre(mc, vendasComCusto.previsto),
    atual,
    anterior,
    anteriorAteODia,
  };
}
