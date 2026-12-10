import type { RowDataPacket } from 'mysql2';
import { pool } from '../../config/database.js';
import type { EmpresaPermitida } from '../escopoEmpresas.js';
import { montarFiltroComEscopo } from '../faturamentoFiltros.js';
import { fimDoMes, inicioDoMes, partes } from './datas.js';
import {
  chaveCusto,
  consolidarMensal,
  type ContagemMes,
  type HistoricoCusto,
  type LinhaMensal,
  type ResultadoMensal,
} from './mcMensalCalculos.js';
import type { FiltroMcVendas } from './mcVendas.js';

/**
 * MC Mensal: vendas e margem de contribuição mês a mês, da empresa e por
 * marca. Ver Specs/spec_modulo_dash.md, seção 4.
 *
 * Mesmas fontes e mesma fórmula da MC Vendas (seção 2). O que muda é o
 * custo: cada mês é valorizado pelo fechamento vigente no fim **dele**, não
 * no fim do período consultado. Na MC Vendas, consultar janeiro a novembro
 * valoriza janeiro com o custo de outubro (seção 2.2); numa série de 12
 * meses isso deformaria o histórico.
 *
 * Por isso a consulta não reaproveita o JOIN de custo da MC Vendas: o banco
 * soma as vendas por mês × produto e o custo é casado em memória
 * (`mcMensalCalculos.ts`). São três consultas leves no lugar de doze
 * pesadas.
 */

export type FiltroMcMensal = Pick<FiltroMcVendas, 'empresas' | 'marcas' | 'canais'> & {
  /** Quantos meses, contando o corrente. */
  meses: number;
};

export const PERIODOS_MESES = [3, 6, 12] as const;

export interface RespostaMcMensal extends ResultadoMensal {
  hoje: string;
  /** Dia do mês usado na comparação "até o mesmo dia". */
  diaCorte: number;
  de: string;
  ate: string;
}

export async function buscarMcMensal(
  filtros: FiltroMcMensal,
  escopo: EmpresaPermitida[],
  hoje: string,
): Promise<RespostaMcMensal> {
  const de = inicioDoMes(hoje, -(filtros.meses - 1));
  const ate = hoje;
  const diaCorte = partes(hoje).dia;

  const meses: string[] = [];
  for (let i = filtros.meses - 1; i >= 0; i--) meses.push(inicioDoMes(hoje, -i).slice(0, 7));

  const { where, params } = montarFiltroComEscopo(
    {
      empresas: filtros.empresas,
      marcas: filtros.marcas,
      canais: filtros.canais,
      dataInicio: de,
      dataFim: ate,
      tipoOperacao: 'S',
    },
    escopo,
  );

  const [linhas] = await pool.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(f.dt_movto, '%Y-%m') AS mes, f.grupo_empresa, f.cd_produto, f.marca,
            DAY(f.dt_movto) <= ? AS ate_o_dia,
            COUNT(*) AS itens,
            SUM(f.qtde) AS qtde,
            SUM(f.vt_merc) AS vendas,
            SUM(f.vt_icms) AS icms,
            SUM(f.vt_pis + f.vt_cofins) AS pis_cofins,
            SUM(f.vt_icms_difal + f.vt_fecp) AS difal,
            SUM(f.vt_tx_fatur) AS tarifa,
            SUM(f.vt_add_frete) AS frete
       FROM etl_fatcom f
      WHERE ${where}
      GROUP BY mes, f.grupo_empresa, f.cd_produto, f.marca, ate_o_dia`,
    [diaCorte, ...params],
  );

  // Média por período, como na MC Vendas: o produto aparece uma vez por
  // empresa do grupo e por conta de fulfillment no fechamento do mês.
  const [custos] = await pool.query<RowDataPacket[]>(
    `SELECT grupo_empresa, codigo_auxiliar, DATE_FORMAT(periodo, '%Y-%m-%d') AS periodo, AVG(vu_custo) AS vu_custo
       FROM estoque_custo_fechamento
      WHERE vu_custo > 0 AND codigo_auxiliar IS NOT NULL AND periodo <= ?
      GROUP BY grupo_empresa, codigo_auxiliar, periodo
      ORDER BY periodo`,
    [fimDoMes(hoje)],
  );

  const [contagens] = await pool.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(f.dt_movto, '%Y-%m') AS mes,
            COUNT(DISTINCT CONCAT_WS('|', f.origem_dados, f.cd_filial, f.nf, f.serie)) AS notas,
            COUNT(DISTINCT f.cd_produto) AS skus
       FROM etl_fatcom f
      WHERE ${where}
      GROUP BY mes`,
    params,
  );

  const historicos = new Map<string, HistoricoCusto>();
  for (const c of custos) {
    const chave = chaveCusto(String(c.grupo_empresa), String(c.codigo_auxiliar));
    let lista = historicos.get(chave);
    if (!lista) {
      lista = [];
      historicos.set(chave, lista);
    }
    lista.push({ periodo: String(c.periodo), vuCusto: Number(c.vu_custo) });
  }

  const mapaContagens = new Map<string, ContagemMes>(
    contagens.map((c) => [String(c.mes), { notas: Number(c.notas), skus: Number(c.skus) }]),
  );

  const linhasMensais: LinhaMensal[] = linhas.map((l) => ({
    mes: String(l.mes),
    grupoEmpresa: String(l.grupo_empresa),
    cdProduto: String(l.cd_produto),
    marca: String(l.marca ?? ''),
    ateODia: Number(l.ate_o_dia) === 1,
    itens: Number(l.itens),
    qtde: Number(l.qtde),
    vendas: Number(l.vendas),
    icms: Number(l.icms),
    pisCofins: Number(l.pis_cofins),
    difal: Number(l.difal),
    tarifa: Number(l.tarifa),
    frete: Number(l.frete),
  }));

  return {
    ...consolidarMensal(linhasMensais, historicos, mapaContagens, meses, hoje.slice(0, 7)),
    hoje,
    diaCorte,
    de,
    ate,
  };
}
