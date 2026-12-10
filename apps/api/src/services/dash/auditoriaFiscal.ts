import type { RowDataPacket } from 'mysql2';
import { pool } from '../../config/database.js';
import type { EmpresaPermitida } from '../escopoEmpresas.js';
import { montarFiltroComEscopo, type FiltroFaturamento } from '../faturamentoFiltros.js';

/**
 * Auditoria fiscal das NFs de saída: confere a aritmética e a coerência dos
 * impostos destacados em cada item. Ver Specs/spec_modulo_dash.md, seção 3.
 *
 * As regras só usam o que está na própria nota (`etl_fatcom`): base,
 * alíquota e valor. Elas apontam o item cuja conta não fecha ou cuja
 * alíquota foge do regime; **não dizem qual é o imposto certo** — isso
 * depende de NCM, benefício fiscal e destinatário, e é decisão da
 * contabilidade. Cada alerta é um item para olhar, não um erro provado.
 */

/** Diferença em reais abaixo da qual é arredondamento, não divergência. */
const TOLERANCIA = 0.05;

/** Lucro real, regime não cumulativo. */
const ALIQ_PIS = 1.65;
const ALIQ_COFINS = 7.6;

/** Base esperada de PIS/COFINS: mercadoria + frete − desconto, sem o ICMS (exclusão do ICMS da base). */
const BASE_SEM_ICMS = '(f.vt_merc + f.vt_frete - f.vt_desconto - f.vt_icms)';

/**
 * Dados que o fato não carrega, juntados para as regras interestaduais
 * (seção 3.2): UF do emitente, origem da mercadoria (0 a 8) e a alíquota
 * interna da UF de destino.
 *
 * Cada JOIN é uma tabela derivada que só expõe colunas `fis_*`: os filtros
 * de `montarFiltroComEscopo` citam as colunas de `etl_fatcom` sem alias
 * (`uf`, `cd_filial`…), e uma `uf` vinda de `sysemp_empresa` os tornaria
 * ambíguos. Emitente e origem só existem na SysEmp; nota do KPL fica sem
 * eles e as regras interestaduais não a acusam.
 *
 * `MAX(origem)` porque um código auxiliar pode, por erro de cadastro, estar
 * em mais de um produto: sem agrupar, o JOIN duplicaria o item.
 */
export const JOIN_FISCAL = `
    LEFT JOIN (SELECT id_empresa AS fis_empresa, uf AS fis_uf_emit FROM sysemp_empresa) emit
      ON emit.fis_empresa = f.cd_filial AND f.origem_dados = 'SYSEMP'
    LEFT JOIN (
      SELECT p.codigo_auxiliar AS fis_codigo, o.id_empresa AS fis_empresa_origem, MAX(o.origem_mercadoria) AS fis_origem
        FROM sysemp_produto p
        JOIN sysemp_produto_origem o ON o.id_produto = p.id_produto
       WHERE p.codigo_auxiliar IS NOT NULL AND p.codigo_auxiliar <> '' AND o.origem_mercadoria IS NOT NULL
       GROUP BY p.codigo_auxiliar, o.id_empresa
    ) org ON org.fis_codigo = f.cd_produto AND org.fis_empresa_origem = f.cd_filial AND f.origem_dados = 'SYSEMP'
    LEFT JOIN (SELECT uf AS fis_uf_dest, aliquota_interna AS fis_interna FROM dash_fiscal_aliquota_uf) dest
      ON dest.fis_uf_dest = f.uf`;

/** Venda para outra UF, com a UF do emitente conhecida. Exterior (EX) não é interestadual. */
const INTERESTADUAL = `emit.fis_uf_emit IS NOT NULL AND f.uf <> '' AND f.uf <> 'EX' AND f.uf <> emit.fis_uf_emit`;

/** Sul e Sudeste, exceto Espírito Santo: saindo daqui para N/NE/CO/ES a alíquota é 7%. */
const UFS_SUL_SUDESTE = `'SP', 'RJ', 'MG', 'PR', 'SC', 'RS'`;
const UFS_7_POR_CENTO = `'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'PA', 'PB', 'PE', 'PI', 'RN', 'RO', 'RR', 'SE', 'TO'`;

/**
 * Alíquota interestadual esperada (Resolução do Senado 22/1989 e 13/2012):
 * 4% para importado ou com conteúdo de importação acima de 40% (origem 1, 2,
 * 3 e 8); fora isso, 7% do Sul/Sudeste para N/NE/CO e ES, 12% nos demais
 * casos. Origens 6 e 7 (importado sem similar, lista da CAMEX) não vão a 4%.
 */
const ALIQ_INTERESTADUAL_ESPERADA = `(CASE
      WHEN org.fis_origem IN (1, 2, 3, 8) THEN 4
      WHEN emit.fis_uf_emit IN (${UFS_SUL_SUDESTE}) AND f.uf IN (${UFS_7_POR_CENTO}) THEN 7
      ELSE 12 END)`;

/** CFOP de venda a não contribuinte em outra UF: é onde a EC 87/2015 manda destacar DIFAL. */
const CFOP_NAO_CONTRIBUINTE = `REPLACE(f.cfop, '.', '') IN ('6107', '6108')`;

/** DIFAL por base simples: base do ICMS × (interna − interestadual). */
const DIFAL_BASE_SIMPLES = `(f.vb_icms * (dest.fis_interna - f.aliq_icms) / 100)`;

/**
 * DIFAL por base dupla (por dentro), adotada por vários estados: tira o ICMS
 * de origem, embute a alíquota interna e desconta o ICMS de origem.
 */
const DIFAL_BASE_DUPLA = `(((f.vb_icms - f.vt_icms) / (1 - dest.fis_interna / 100)) * dest.fis_interna / 100 - f.vt_icms)`;

export interface RegraAuditoria {
  id: string;
  titulo: string;
  /** O que a regra confere e por que importa, em uma frase para a tela. */
  explicacao: string;
  /** Condição SQL sobre `etl_fatcom f`. Verdadeira = item em alerta. */
  condicao: string;
  /**
   * Imposto possivelmente pago a mais (positivo) por item, em SQL, quando a
   * regra permite estimar. Ausente quando não há como pôr número.
   */
  estimativa?: string;
  /** Valor que a regra esperava ver na nota, em SQL, para comparar com o destacado. */
  esperado?: string;
  /** Cabeçalho da coluna do esperado na tela (ex.: "ALÍQ. ESPERADA"). */
  rotuloEsperado?: string;
}

export const REGRAS: RegraAuditoria[] = [
  {
    id: 'pis_cofins_base_com_icms',
    titulo: 'PIS/COFINS calculado com o ICMS na base',
    explicacao:
      'A base de PIS/COFINS do item é maior que mercadoria + frete − desconto − ICMS. O ICMS destacado não deveria compor essa base; a diferença é imposto possivelmente pago a mais.',
    condicao: `f.vt_pis + f.vt_cofins > 0 AND f.vt_icms > 0 AND f.vb_pis > ${BASE_SEM_ICMS} + ${TOLERANCIA}`,
    estimativa: `(f.vb_pis - ${BASE_SEM_ICMS}) * (f.aliq_pis + f.aliq_cofins) / 100`,
  },
  {
    id: 'pis_cofins_aliquota',
    titulo: 'Alíquota de PIS ou COFINS fora do lucro real',
    explicacao: `Item com PIS diferente de ${String(ALIQ_PIS).replace('.', ',')}% ou COFINS diferente de ${String(ALIQ_COFINS).replace('.', ',')}%, que são as alíquotas do regime não cumulativo.`,
    condicao: `(f.vt_pis > 0 AND ABS(f.aliq_pis - ${ALIQ_PIS}) > 0.001) OR (f.vt_cofins > 0 AND ABS(f.aliq_cofins - ${ALIQ_COFINS}) > 0.001)`,
  },
  {
    id: 'pis_cofins_conta',
    titulo: 'PIS ou COFINS não bate com base × alíquota',
    explicacao: 'O valor destacado difere da base multiplicada pela alíquota informada no próprio item.',
    condicao: `ABS(f.vt_pis - f.vb_pis * f.aliq_pis / 100) > ${TOLERANCIA} OR ABS(f.vt_cofins - f.vb_cofins * f.aliq_cofins / 100) > ${TOLERANCIA}`,
  },
  {
    id: 'icms_conta',
    titulo: 'ICMS não bate com base × alíquota',
    explicacao: 'O ICMS destacado difere da base de cálculo multiplicada pela alíquota informada no próprio item.',
    condicao: `f.aliq_icms > 0 AND ABS(f.vt_icms - f.vb_icms * f.aliq_icms / 100) > ${TOLERANCIA}`,
  },
  {
    id: 'icms_aliquota_incomum',
    titulo: 'Alíquota de ICMS fora das usuais',
    explicacao:
      'Alíquota diferente de 4%, 7%, 12% (interestaduais) e das internas mais comuns (17% a 23%). Pode ser benefício ou redução legítima; vale conferir.',
    condicao: `f.vt_icms > 0 AND f.aliq_icms NOT IN (4, 7, 12, 17, 17.5, 18, 19, 19.5, 20, 20.5, 21, 22, 22.5, 23)`,
  },
  {
    id: 'sem_pis_cofins',
    titulo: 'Venda sem PIS/COFINS',
    explicacao:
      'Item vendido sem nenhum PIS/COFINS destacado. É o esperado em produto monofásico ou alíquota zero; fora disso, é imposto não recolhido.',
    condicao: `f.vt_merc > 0 AND f.vt_pis + f.vt_cofins = 0`,
  },
  {
    id: 'sem_icms',
    titulo: 'Venda sem ICMS e sem ICMS-ST',
    explicacao:
      'Item vendido sem ICMS próprio e sem substituição tributária destacados. É o esperado quando o ICMS foi retido antes (ST) ou há isenção; fora disso, é imposto não destacado.',
    condicao: `f.vt_merc > 0 AND f.vt_icms = 0 AND f.vt_icms_st = 0`,
  },
  {
    id: 'icms_interestadual',
    titulo: 'Alíquota interestadual de ICMS fora da regra',
    explicacao:
      'Venda para outra UF com alíquota diferente da esperada: 4% para importado (origem 1, 2, 3 ou 8 no cadastro do produto), 7% do Sul/Sudeste para N/NE/CO e ES, 12% nos demais casos. Só notas da SysEmp com origem cadastrada.',
    condicao: `${INTERESTADUAL} AND org.fis_origem IS NOT NULL AND f.vt_icms > 0 AND ABS(f.aliq_icms - ${ALIQ_INTERESTADUAL_ESPERADA}) > 0.001`,
    esperado: ALIQ_INTERESTADUAL_ESPERADA,
    rotuloEsperado: 'ALÍQ. ESPERADA',
  },
  {
    id: 'difal_ausente',
    titulo: 'Venda a não contribuinte de outra UF sem DIFAL',
    explicacao:
      'CFOP 6107/6108 (venda a não contribuinte em outra UF) com ICMS destacado e DIFAL + FECP zerados. Desde a EC 87/2015 o DIFAL dessa venda é do vendedor.',
    condicao: `${INTERESTADUAL} AND ${CFOP_NAO_CONTRIBUINTE} AND f.vt_icms > 0 AND f.vt_icms_difal + f.vt_fecp = 0`,
    esperado: `CASE WHEN dest.fis_interna IS NOT NULL THEN GREATEST(${DIFAL_BASE_SIMPLES}, 0) END`,
    rotuloEsperado: 'DIFAL ESPERADO',
  },
  {
    id: 'difal_conta',
    titulo: 'DIFAL não bate com a alíquota interna do destino',
    explicacao:
      'O DIFAL destacado (sem o FECP) difere tanto da base simples, base × (interna − interestadual), quanto da base dupla. A alíquota interna por UF ainda precisa ser validada pelo contador.',
    condicao: `${INTERESTADUAL} AND f.vt_icms_difal > 0 AND dest.fis_interna IS NOT NULL
      AND ABS(f.vt_icms_difal - ${DIFAL_BASE_SIMPLES}) > ${TOLERANCIA}
      AND ABS(f.vt_icms_difal - ${DIFAL_BASE_DUPLA}) > ${TOLERANCIA}`,
    esperado: DIFAL_BASE_SIMPLES,
    rotuloEsperado: 'DIFAL BASE SIMPLES',
  },
];

export function regraValida(id: string | undefined): RegraAuditoria | undefined {
  return REGRAS.find((r) => r.id === id);
}

/** Auditoria olha só saídas: a nota de devolução espelha a de venda e dobraria os alertas. */
type FiltroAuditoria = Omit<FiltroFaturamento, 'tipoOperacao'>;

function montarWhere(filtros: FiltroAuditoria, escopo: EmpresaPermitida[]) {
  return montarFiltroComEscopo({ ...filtros, tipoOperacao: 'S' }, escopo);
}

export interface ResultadoRegra {
  id: string;
  titulo: string;
  explicacao: string;
  itens: number;
  /** Valor de venda dos itens em alerta. */
  vendas: number;
  /** Imposto possivelmente pago a mais, quando a regra permite estimar. */
  estimativa: number | null;
  /** Cabeçalho da coluna "esperado" nas linhas; `null` quando a regra não tem esperado. */
  rotuloEsperado: string | null;
}

export interface ResumoAuditoria {
  itensAnalisados: number;
  regras: ResultadoRegra[];
}

/** Uma consulta só: cada regra vira um par de somas condicionais sobre o mesmo filtro. */
export function montarSqlResumo(where: string): string {
  const somas = REGRAS.map((r, i) => {
    const partes = [
      `COALESCE(SUM(${r.condicao}), 0) AS itens_${i}`,
      `COALESCE(SUM(CASE WHEN ${r.condicao} THEN f.vt_merc END), 0) AS vendas_${i}`,
    ];
    if (r.estimativa) partes.push(`COALESCE(SUM(CASE WHEN ${r.condicao} THEN ${r.estimativa} END), 0) AS estimativa_${i}`);
    return partes.join(', ');
  }).join(',\n       ');

  return `SELECT COUNT(*) AS itens,\n       ${somas}\n  FROM etl_fatcom f ${JOIN_FISCAL}\n WHERE ${where}`;
}

export async function buscarResumoAuditoria(filtros: FiltroAuditoria, escopo: EmpresaPermitida[]): Promise<ResumoAuditoria> {
  const { where, params } = montarWhere(filtros, escopo);
  const [rows] = await pool.query<RowDataPacket[]>(montarSqlResumo(where), params);
  const l = rows[0] ?? ({} as RowDataPacket);

  return {
    itensAnalisados: Number(l.itens ?? 0),
    regras: REGRAS.map((r, i) => ({
      id: r.id,
      titulo: r.titulo,
      explicacao: r.explicacao,
      itens: Number(l[`itens_${i}`] ?? 0),
      vendas: Number(l[`vendas_${i}`] ?? 0),
      estimativa: r.estimativa ? Number(l[`estimativa_${i}`] ?? 0) : null,
      rotuloEsperado: r.rotuloEsperado ?? null,
    })),
  };
}

export interface LinhaAuditoria {
  recno: number;
  empresa: string;
  data: string;
  nf: string;
  serie: string;
  uf: string;
  canal: string;
  cdProduto: string;
  produto: string;
  ncm: string;
  cfop: string;
  cst: string;
  vendas: number;
  frete: number;
  desconto: number;
  baseIcms: number;
  aliqIcms: number;
  icms: number;
  difal: number;
  basePis: number;
  aliqPis: number;
  pis: number;
  baseCofins: number;
  aliqCofins: number;
  cofins: number;
  estimativa: number | null;
  /** UF do emitente (só SysEmp). */
  ufEmitente: string | null;
  /** Origem da mercadoria no cadastro do produto, 0 a 8 (só SysEmp). */
  origem: number | null;
  /** Alíquota interna da UF de destino, da `dash_fiscal_aliquota_uf`. */
  aliqInterna: number | null;
  /** Valor esperado pela regra (alíquota ou DIFAL), quando ela tem. */
  esperado: number | null;
}

/** Teto de itens listados por regra. Quem precisa de todos restringe o período. */
export const LIMITE_LINHAS_AUDITORIA = 500;

export async function buscarLinhasAuditoria(
  filtros: FiltroAuditoria,
  escopo: EmpresaPermitida[],
  regra: RegraAuditoria,
): Promise<LinhaAuditoria[]> {
  const { where, params } = montarWhere(filtros, escopo);

  const [linhas] = await pool.query<RowDataPacket[]>(
    `SELECT f.recno, f.dc_filial, DATE_FORMAT(f.dt_movto, '%Y-%m-%d') AS dt_movto, f.nf, f.serie, f.uf, f.canal,
            f.cd_produto, f.dc_produto, f.ncm, f.cfop, f.cst,
            f.vt_merc, f.vt_frete, f.vt_desconto,
            f.vb_icms, f.aliq_icms, f.vt_icms, f.vt_icms_difal + f.vt_fecp AS difal,
            f.vb_pis, f.aliq_pis, f.vt_pis, f.vb_cofins, f.aliq_cofins, f.vt_cofins,
            ${regra.estimativa ?? 'NULL'} AS estimativa,
            emit.fis_uf_emit, org.fis_origem, dest.fis_interna,
            ${regra.esperado ?? 'NULL'} AS esperado
       FROM etl_fatcom f ${JOIN_FISCAL}
      WHERE ${where} AND (${regra.condicao})
      ORDER BY ${regra.estimativa ? 'estimativa DESC' : 'f.vt_merc DESC'}, f.recno ASC
      LIMIT ?`,
    [...params, LIMITE_LINHAS_AUDITORIA],
  );

  return linhas.map((l) => ({
    recno: Number(l.recno),
    empresa: String(l.dc_filial ?? ''),
    data: String(l.dt_movto ?? ''),
    nf: String(l.nf ?? ''),
    serie: String(l.serie ?? ''),
    uf: String(l.uf ?? ''),
    canal: String(l.canal ?? ''),
    cdProduto: String(l.cd_produto ?? ''),
    produto: String(l.dc_produto ?? ''),
    ncm: String(l.ncm ?? ''),
    cfop: String(l.cfop ?? ''),
    cst: String(l.cst ?? ''),
    vendas: Number(l.vt_merc),
    frete: Number(l.vt_frete),
    desconto: Number(l.vt_desconto),
    baseIcms: Number(l.vb_icms),
    aliqIcms: Number(l.aliq_icms),
    icms: Number(l.vt_icms),
    difal: Number(l.difal),
    basePis: Number(l.vb_pis),
    aliqPis: Number(l.aliq_pis),
    pis: Number(l.vt_pis),
    baseCofins: Number(l.vb_cofins),
    aliqCofins: Number(l.aliq_cofins),
    cofins: Number(l.vt_cofins),
    estimativa: l.estimativa === null || l.estimativa === undefined ? null : Number(l.estimativa),
    ufEmitente: (l.fis_uf_emit as string | null) ?? null,
    origem: l.fis_origem === null || l.fis_origem === undefined ? null : Number(l.fis_origem),
    aliqInterna: l.fis_interna === null || l.fis_interna === undefined ? null : Number(l.fis_interna),
    esperado: l.esperado === null || l.esperado === undefined ? null : Number(l.esperado),
  }));
}
