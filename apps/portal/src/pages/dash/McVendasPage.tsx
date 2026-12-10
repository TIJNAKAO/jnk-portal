import { AlertTriangle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CampoBusca } from '../../components/CampoBusca';
import { ThOrdenavel } from '../../components/ThOrdenavel';
import { SERIE_1 } from '../../lib/paletaViz';
import type { DirecaoOrdenacao } from '../../lib/tabela';
import { useApi, useApiDownload } from '../../lib/useApi';
import { FiltroMultiplo } from './FiltroMultiplo';
import { PrecoMetaDialog, type PremissasPreco, type VendaParaPreco } from './PrecoMetaDialog';
import { PrevisaoMes, type Previsao } from './PrevisaoMes';

/**
 * MC Vendas: margem de contribuição venda a venda, para empresa de lucro
 * real. Ver Specs/spec_modulo_dash.md, seção 2.
 *
 * Todo número vem calculado da API (`services/mcVendasCalculos.ts`). A tela
 * só formata: nenhuma fórmula de margem mora aqui.
 */

type FaixaMc = 'lt10' | 'f1015' | 'f1520' | 'f2025' | 'ge25' | 'semcusto';

interface LinhaMc {
  recno: number;
  empresa: string;
  data: string;
  nf: string;
  serie: string;
  uf: string;
  canal: string;
  cdProduto: string;
  produto: string;
  marca: string;
  qtde: number;
  valorUnitario: number;
  vendas: number;
  custoLiquidoUnitario: number | null;
  custoLiquido: number | null;
  icms: number;
  aliqIcms: number | null;
  pisCofins: number;
  aliqPisCofins: number | null;
  difal: number;
  aliqDifal: number | null;
  tarifa: number;
  frete: number;
  mc: number | null;
  percMc: number | null;
  premissasPreco: PremissasPreco | null;
  precosMeta: { meta: number; preco: number | null }[] | null;
  pedidoMarketplace: string | null;
  linkVenda: string | null;
  chaveNfe: string | null;
}

interface ComponentesComCusto {
  vendas: number;
  custoLiquido: number;
  icms: number;
  pisCofins: number;
  difal: number;
  tarifa: number;
  frete: number;
}

interface Agregado {
  itens: number;
  itensComCusto: number;
  qtde: number;
  vendas: number;
  comCusto: ComponentesComCusto;
  mc: number | null;
  percMc: number | null;
  cobertura: number | null;
}

interface Grupo extends Agregado {
  rotulo: string;
}

interface Resumo {
  total: Agregado & { notas: number };
  porCanal: Grupo[];
  topProdutos: (Grupo & { produto: string })[];
  fechamentoCusto: string | null;
  atualizadoEm: string | null;
}

interface ItemRanking extends Grupo {
  produto: string;
  marca: string;
  abc: 'A' | 'B' | 'C' | null;
}

interface RegraAuditoria {
  id: string;
  titulo: string;
  explicacao: string;
  itens: number;
  vendas: number;
  estimativa: number | null;
  rotuloEsperado: string | null;
}

interface ResumoAuditoria {
  itensAnalisados: number;
  regras: RegraAuditoria[];
}

interface LinhaAuditoria {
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
  ufEmitente: string | null;
  origem: number | null;
  aliqInterna: number | null;
  esperado: number | null;
}

interface OpcaoFiltro {
  valor: string;
  rotulo: string;
}

interface FiltrosDisponiveis {
  empresas: OpcaoFiltro[];
  marcas: OpcaoFiltro[];
  canais: OpcaoFiltro[];
  periodo: { minimo: string | null; maximo: string | null };
}

const TAMANHO_PAGINA = 50;

/** Células da tabela venda a venda: respiro mínimo, para as 16 colunas caberem sem rolagem lateral. */
const TH = 'px-1.5 py-2';
const TD = 'px-1.5 py-1.5';
const NUM = `${TD} whitespace-nowrap text-right tabular-nums`;

const FAIXAS: { id: FaixaMc | ''; rotulo: string }[] = [
  { id: '', rotulo: 'Todas' },
  { id: 'lt10', rotulo: 'Abaixo de 10%' },
  { id: 'f1015', rotulo: '10 a 15%' },
  { id: 'f1520', rotulo: '15 a 20%' },
  { id: 'f2025', rotulo: '20 a 25%' },
  { id: 'ge25', rotulo: '25% ou mais' },
  { id: 'semcusto', rotulo: 'Sem custo' },
];

type VisaoRanking = 'mc' | 'percMc' | 'vendas' | 'qtde';

const VISOES: { id: VisaoRanking; rotulo: string }[] = [
  { id: 'mc', rotulo: 'Maior margem R$' },
  { id: 'percMc', rotulo: 'Maior margem %' },
  { id: 'vendas', rotulo: 'Mais faturam' },
  { id: 'qtde', rotulo: 'Mais unidades' },
];

function moeda(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function moedaInteira(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
}

function numero(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pct(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

/** Alíquota: até duas casas, sem zeros sobrando. 9,25% não pode virar 9,3%. */
function aliq(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}%`;
}

/**
 * Consulta pública da NF-e no portal nacional. O portal não guarda o PDF nem
 * o XML da nota, e a consulta da SEFAZ pede captcha e não aceita a chave
 * pela URL: por isso a chave vai para a área de transferência, para colar.
 */
const CONSULTA_NFE = 'https://www.nfe.fazenda.gov.br/portal/consultaRecaptcha.aspx?tipoConsulta=resumo&tipoConteudo=7PhJ+gAVw2g=';

function abrirDanfe(chave: string) {
  // Sem permissão de área de transferência a consulta abre do mesmo jeito; a chave está no title do botão.
  navigator.clipboard?.writeText(chave).catch(() => undefined);
  window.open(CONSULTA_NFE, '_blank', 'noopener,noreferrer');
}

/** `2026-11-26` → `26/11/2026`, sem passar por `Date`: data de NF não tem hora nem fuso. */
function dataBr(iso: string | null): string {
  if (!iso) return '—';
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : iso;
}

/** Data local em `YYYY-MM-DD`. `toISOString` daria o dia seguinte depois das 21h em Brasília. */
function isoLocal(d: Date): string {
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

/** Vermelho abaixo de 10%, verde a partir de 20%. O sinal e o número dizem o mesmo sem depender da cor. */
function corMc(perc: number | null): string {
  if (perc === null) return 'text-slate-500';
  if (perc < 10) return 'text-red-700';
  if (perc >= 20) return 'text-green-700';
  return 'text-slate-900';
}

function Pilula({ ativa, onClick, children }: { ativa: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativa}
      className={`min-h-[44px] rounded-full border px-3 text-sm ${
        ativa ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
      }`}
    >
      {children}
    </button>
  );
}

function LinhaComponente({ nome, valor, base }: { nome: string; valor: number; base: number }) {
  return (
    <div className="flex justify-between gap-3 text-sm">
      <span className="text-slate-700">{nome}</span>
      <span className="tabular-nums text-slate-900">
        {moedaInteira(valor)} <span className="text-slate-500">({pct(base > 0 ? (valor / base) * 100 : null)})</span>
      </span>
    </div>
  );
}

/**
 * Botão "p/ 5%" sob a MC % de cada venda: o preço unitário que daria 5% de
 * MC, ou "≥ 5%" quando a venda já passou disso. Abre a calculadora com as
 * outras metas. Sem custo não há premissa, e o botão não aparece.
 */
function BotaoPreco({ linha: l, onAbrir }: { linha: LinhaMc; onAbrir: (v: VendaParaPreco) => void }) {
  if (!l.premissasPreco || !l.precosMeta) return null;
  const preco5 = l.precosMeta.find((p) => p.meta === 5)?.preco ?? null;
  const acima = l.percMc !== null && l.percMc >= 5;
  const venda: VendaParaPreco = {
    produto: l.produto,
    cdProduto: l.cdProduto,
    canal: l.canal,
    qtde: l.qtde,
    percMc: l.percMc,
    premissasPreco: l.premissasPreco,
    precosMeta: l.precosMeta,
  };
  return (
    <button
      type="button"
      onClick={() => onAbrir(venda)}
      title="Preço por unidade para chegar a 5% de MC (e outras metas)"
      className={`mt-0.5 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium ${
        acima ? 'border-slate-200 text-slate-500 hover:bg-slate-50' : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
      }`}
    >
      {acima ? '≥ 5%' : preco5 === null ? 'p/ 5%: —' : `p/ 5%: ${numero(preco5)}`}
    </button>
  );
}

export function McVendasPage() {
  const api = useApi();
  const baixar = useApiDownload();

  const [opcoes, setOpcoes] = useState<FiltrosDisponiveis>({
    empresas: [],
    marcas: [],
    canais: [],
    periodo: { minimo: null, maximo: null },
  });

  const [aba, setAba] = useState<'vendas' | 'ranking' | 'auditoria'>('vendas');
  const [empresas, setEmpresas] = useState<string[] | null>(null);
  const [marcas, setMarcas] = useState<string[] | null>(null);
  const [canais, setCanais] = useState<string[] | null>(null);
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [busca, setBusca] = useState('');
  const [faixa, setFaixa] = useState<FaixaMc | ''>('');

  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [previsao, setPrevisao] = useState<Previsao | null>(null);
  const [vendaPreco, setVendaPreco] = useState<VendaParaPreco | null>(null);
  const [linhas, setLinhas] = useState<LinhaMc[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [ordenarPor, setOrdenarPor] = useState('data');
  const [direcao, setDirecao] = useState<DirecaoOrdenacao>('desc');
  const [ranking, setRanking] = useState<ItemRanking[]>([]);
  const [visao, setVisao] = useState<VisaoRanking>('mc');

  const [auditoria, setAuditoria] = useState<ResumoAuditoria | null>(null);
  const [regraAberta, setRegraAberta] = useState<string | null>(null);
  const [linhasAuditoria, setLinhasAuditoria] = useState<LinhaAuditoria[]>([]);

  const [carregando, setCarregando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api<FiltrosDisponiveis>('/dash/mc-vendas/filtros')
      .then((dados) => {
        setOpcoes(dados);
        // Abre no mês da última venda disponível, não no histórico inteiro:
        // o JOIN de custo sobre anos de notas pesa, e ninguém decide preço
        // olhando a margem de 2026 inteiro de uma vez.
        const maximo = dados.periodo.maximo;
        if (maximo) {
          setDataInicio(`${maximo.slice(0, 8)}01`);
          setDataFim(maximo);
        }
      })
      .catch((e: Error) => setErro(e.message));
  }, [api]);

  /** Filtros comuns às três consultas. Faixa e ordenação são só da tabela. */
  const queryBase = useCallback(() => {
    const params = new URLSearchParams();
    // `null` é "todas": não manda a lista, e o servidor não restringe. Lista vazia também
    // não restringe, senão desmarcar tudo esvaziaria a tela no meio da escolha.
    if (empresas?.length) params.set('empresas', empresas.join(','));
    if (marcas?.length) params.set('marcas', marcas.join(','));
    if (canais?.length) params.set('canais', canais.join(','));
    if (dataInicio) params.set('dataInicio', dataInicio);
    if (dataFim) params.set('dataFim', dataFim);
    if (busca.trim()) params.set('busca', busca.trim());
    return params;
  }, [empresas, marcas, canais, dataInicio, dataFim, busca]);

  const queryTabela = useCallback(() => {
    const params = queryBase();
    if (faixa) params.set('faixa', faixa);
    params.set('ordenarPor', ordenarPor);
    params.set('direcao', direcao);
    return params;
  }, [queryBase, faixa, ordenarPor, direcao]);

  const periodoPronto = Boolean(dataInicio && dataFim);

  // Resumo e ranking dependem só dos filtros comuns: trocar de página ou de
  // faixa na tabela não refaz as agregações.
  useEffect(() => {
    if (!periodoPronto) return;
    const timer = setTimeout(() => {
      const params = queryBase().toString();
      Promise.all([
        api<Resumo>(`/dash/mc-vendas/resumo?${params}`),
        api<{ itens: ItemRanking[] }>(`/dash/mc-vendas/ranking?${params}`),
      ])
        .then(([dadosResumo, dadosRanking]) => {
          setResumo(dadosResumo);
          setRanking(dadosRanking.itens);
        })
        .catch((e: Error) => setErro(e.message));
      // Em separado: são quatro consultas, e a tela não precisa esperar por elas.
      api<Previsao>(`/dash/mc-vendas/previsao?${params}`)
        .then(setPrevisao)
        .catch((e: Error) => setErro(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [api, queryBase, periodoPronto]);

  // A auditoria varre todos os itens do período: só roda quando a aba é aberta.
  useEffect(() => {
    if (!periodoPronto || aba !== 'auditoria') return;
    const timer = setTimeout(() => {
      setRegraAberta(null);
      setLinhasAuditoria([]);
      api<ResumoAuditoria>(`/dash/mc-vendas/auditoria?${queryBase().toString()}`)
        .then(setAuditoria)
        .catch((e: Error) => setErro(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [api, queryBase, periodoPronto, aba]);

  function abrirRegra(id: string) {
    if (regraAberta === id) {
      setRegraAberta(null);
      return;
    }
    setRegraAberta(id);
    setLinhasAuditoria([]);
    const params = queryBase();
    params.set('regra', id);
    api<{ linhas: LinhaAuditoria[] }>(`/dash/mc-vendas/auditoria/linhas?${params.toString()}`)
      .then((dados) => setLinhasAuditoria(dados.linhas))
      .catch((e: Error) => setErro(e.message));
  }

  const carregarTabela = useCallback(
    async (paginaAtual: number) => {
      setCarregando(true);
      setErro(null);
      try {
        const params = queryTabela();
        params.set('pagina', String(paginaAtual));
        params.set('tamanhoPagina', String(TAMANHO_PAGINA));
        const dados = await api<{ linhas: LinhaMc[]; total: number }>(`/dash/mc-vendas?${params.toString()}`);
        setLinhas(dados.linhas);
        setTotal(dados.total);
        setPagina(paginaAtual);
      } catch (e) {
        setErro((e as Error).message);
      } finally {
        setCarregando(false);
      }
    },
    [api, queryTabela],
  );

  // Trocar filtro sempre volta pra primeira página: manter a página 7 de um
  // resultado que agora tem 2 mostraria tela vazia sem explicação.
  useEffect(() => {
    if (!periodoPronto) return;
    const timer = setTimeout(() => {
      carregarTabela(1).catch(console.error);
    }, 250);
    return () => clearTimeout(timer);
  }, [carregarTabela, periodoPronto]);

  function ordenar(campo: string) {
    if (campo === ordenarPor) {
      setDirecao((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setOrdenarPor(campo);
      // Número abre do maior para o menor: é o que se procura numa coluna de valor.
      setDirecao(['canal', 'produto'].includes(campo) ? 'asc' : 'desc');
    }
  }

  function atalhoPeriodo(qual: 'hoje' | 'ontem' | 'mes' | 'mesAnterior') {
    const hoje = new Date();
    if (qual === 'hoje') {
      setDataInicio(isoLocal(hoje));
      setDataFim(isoLocal(hoje));
    } else if (qual === 'ontem') {
      const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
      setDataInicio(isoLocal(ontem));
      setDataFim(isoLocal(ontem));
    } else if (qual === 'mes') {
      setDataInicio(isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), 1)));
      setDataFim(isoLocal(hoje));
    } else {
      setDataInicio(isoLocal(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1)));
      // Dia 0 do mês corrente é o último dia do mês anterior.
      setDataFim(isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), 0)));
    }
  }

  async function exportar() {
    setExportando(true);
    setErro(null);
    try {
      await baixar(`/dash/mc-vendas/exportar?${queryTabela().toString()}`, { nomeArquivo: 'mc-vendas.xlsx' });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setExportando(false);
    }
  }

  const rankingOrdenado = useMemo(() => {
    const copia = [...ranking];
    // Sem custo vai para o fim nas visões de margem: não há o que comparar.
    const valor = (i: ItemRanking) => i[visao] ?? Number.NEGATIVE_INFINITY;
    copia.sort((a, b) => valor(b) - valor(a));
    return copia;
  }, [ranking, visao]);

  const totalPaginas = Math.max(1, Math.ceil(total / TAMANHO_PAGINA));
  const t = resumo?.total;
  const cc = t?.comCusto;
  const maiorCanal = Math.max(1, ...(resumo?.porCanal ?? []).map((c) => c.vendas));
  const props = { campoOrdenado: ordenarPor, direcao, onOrdenar: ordenar };
  const semCobertura = t ? t.itens - t.itensComCusto : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">MC Vendas</h1>
          <p className="text-sm text-slate-500">
            Margem de contribuição venda a venda, com os impostos da NF de saída e o custo líquido de créditos.
            Somente notas autorizadas pela SEFAZ.{' '}
            {resumo?.atualizadoEm &&
              `Dados do último processamento em ${new Date(resumo.atualizadoEm).toLocaleString('pt-BR')}.`}
          </p>
        </div>
        <button
          type="button"
          onClick={exportar}
          disabled={exportando || total === 0}
          className="min-h-[44px] rounded-lg bg-slate-900 px-4 text-sm text-white disabled:opacity-50"
        >
          {exportando ? 'Exportando…' : 'Exportar Excel'}
        </button>
      </div>

      {erro && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      {resumo && resumo.fechamentoCusto === null && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>
            Não há Fechamento de Custo calculado até o fim deste período, então nenhuma venda tem custo líquido e a MC
            fica em branco. O custo vem de Estoque › Fechamento Mensal › Cálculo de custo.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500">Período</span>
          <div className="flex flex-wrap gap-1">
            <Pilula ativa={false} onClick={() => atalhoPeriodo('hoje')}>
              Hoje
            </Pilula>
            <Pilula ativa={false} onClick={() => atalhoPeriodo('ontem')}>
              Ontem
            </Pilula>
            <Pilula ativa={false} onClick={() => atalhoPeriodo('mes')}>
              Mês atual
            </Pilula>
            <Pilula ativa={false} onClick={() => atalhoPeriodo('mesAnterior')}>
              Mês anterior
            </Pilula>
          </div>
        </div>
        <div>
          <label htmlFor="mc-de" className="mb-1 block text-xs font-medium text-slate-500">
            De
          </label>
          <input
            id="mc-de"
            type="date"
            value={dataInicio}
            onChange={(e) => setDataInicio(e.target.value)}
            className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
          />
        </div>
        <div>
          <label htmlFor="mc-ate" className="mb-1 block text-xs font-medium text-slate-500">
            Até
          </label>
          <input
            id="mc-ate"
            type="date"
            value={dataFim}
            onChange={(e) => setDataFim(e.target.value)}
            className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
          />
        </div>
        <FiltroMultiplo rotulo="Empresa" opcoes={opcoes.empresas} selecionadas={empresas} onChange={setEmpresas} />
        <FiltroMultiplo rotulo="Canal" opcoes={opcoes.canais} selecionadas={canais} onChange={setCanais} />
        <FiltroMultiplo rotulo="Marca" opcoes={opcoes.marcas} selecionadas={marcas} onChange={setMarcas} />
        <CampoBusca valor={busca} onChange={setBusca} placeholder="NF, cliente ou produto..." />
      </div>

      {previsao && <PrevisaoMes previsao={previsao} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Vendas no período</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{moedaInteira(t?.vendas ?? 0)}</p>
          <p className="text-xs text-slate-500">
            {(t?.notas ?? 0).toLocaleString('pt-BR')} notas, {(t?.itens ?? 0).toLocaleString('pt-BR')} itens
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Margem de contribuição</p>
          <p className={`mt-1 text-2xl font-semibold tabular-nums ${corMc(t?.percMc ?? null)}`}>
            {moedaInteira(t?.mc ?? null)}
          </p>
          <p className={`text-sm font-semibold ${corMc(t?.percMc ?? null)}`}>MC {pct(t?.percMc ?? null)}</p>
          <p className="mt-1 text-xs text-slate-500">sobre {moedaInteira(cc?.vendas ?? 0)} de vendas com custo</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Para onde vai a venda</p>
          <div className="mt-2 space-y-1">
            <LinhaComponente nome="Custo líquido" valor={cc?.custoLiquido ?? 0} base={cc?.vendas ?? 0} />
            <LinhaComponente nome="ICMS" valor={cc?.icms ?? 0} base={cc?.vendas ?? 0} />
            <LinhaComponente nome="PIS/COFINS" valor={cc?.pisCofins ?? 0} base={cc?.vendas ?? 0} />
            <LinhaComponente nome="DIFAL" valor={cc?.difal ?? 0} base={cc?.vendas ?? 0} />
            <LinhaComponente nome="Tarifa do canal" valor={cc?.tarifa ?? 0} base={cc?.vendas ?? 0} />
            <LinhaComponente nome="Frete do vendedor" valor={cc?.frete ?? 0} base={cc?.vendas ?? 0} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Cobertura de custo</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{pct(t?.cobertura ?? null)}</p>
          <p className="text-xs text-slate-500">das vendas, em valor, têm custo líquido e entram na MC</p>
          <p className="mt-2 text-xs text-slate-500">
            {semCobertura.toLocaleString('pt-BR')} itens sem custo.{' '}
            {resumo?.fechamentoCusto && `Custo do fechamento de ${dataBr(resumo.fechamentoCusto).slice(3)}.`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {(
          [
            { id: 'vendas', rotulo: 'Venda a venda' },
            { id: 'ranking', rotulo: 'Ranking de produtos' },
            { id: 'auditoria', rotulo: 'Auditoria fiscal' },
          ] as const
        ).map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setAba(a.id)}
            aria-pressed={aba === a.id}
            className={`-mb-px min-h-[44px] border-b-2 px-4 text-sm ${
              aba === a.id ? 'border-slate-900 font-semibold text-slate-900' : 'border-transparent text-slate-600'
            }`}
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      {aba === 'vendas' && (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-medium text-slate-900">Vendas por canal</h2>
              <p className="mb-3 mt-0.5 text-xs text-slate-500">Valor vendido no período e a MC de cada canal.</p>
              <div className="space-y-2">
                {(resumo?.porCanal ?? []).map((c) => (
                  <div key={c.rotulo} className="flex items-center gap-3 text-sm">
                    <div className="w-44 shrink-0 truncate text-slate-700" title={c.rotulo}>
                      {c.rotulo || '—'}
                    </div>
                    <div className="h-4 min-w-[40px] flex-1 rounded bg-slate-100">
                      <div
                        className="h-4 rounded"
                        style={{ width: `${Math.max(1, (c.vendas / maiorCanal) * 100)}%`, backgroundColor: SERIE_1 }}
                      />
                    </div>
                    <div className="w-24 shrink-0 text-right tabular-nums text-slate-900">{moedaInteira(c.vendas)}</div>
                    <div className={`w-14 shrink-0 text-right font-semibold tabular-nums ${corMc(c.percMc)}`}>
                      {pct(c.percMc)}
                    </div>
                  </div>
                ))}
                {resumo && resumo.porCanal.length === 0 && (
                  <p className="py-4 text-center text-sm text-slate-500">Sem vendas para estes filtros.</p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="mb-3 font-medium text-slate-900">Top 5 produtos do período</h2>
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr>
                    <th className="py-1 font-medium">Produto</th>
                    <th className="py-1 text-right font-medium">Vendas</th>
                    <th className="py-1 text-right font-medium">Un.</th>
                    <th className="py-1 text-right font-medium">MC</th>
                  </tr>
                </thead>
                <tbody>
                  {(resumo?.topProdutos ?? []).map((p) => (
                    <tr key={p.rotulo} className="border-t border-slate-100">
                      <td className="py-2">
                        <span className="font-medium text-slate-900">{p.rotulo}</span>{' '}
                        <span className="text-slate-600">{p.produto}</span>
                      </td>
                      <td className="py-2 text-right tabular-nums">{moedaInteira(p.vendas)}</td>
                      <td className="py-2 text-right tabular-nums text-slate-600">{p.qtde.toLocaleString('pt-BR')}</td>
                      <td className={`py-2 text-right font-semibold tabular-nums ${corMc(p.percMc)}`}>
                        {pct(p.percMc)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por faixa de MC">
            {FAIXAS.map((f) => (
              <Pilula key={f.id || 'todas'} ativa={faixa === f.id} onClick={() => setFaixa(f.id)}>
                {f.rotulo}
              </Pilula>
            ))}
          </div>

          {/* Tabela compacta: 16 colunas precisam caber numa tela de notebook sem rolagem
              lateral. Por isso letra menor, pouco respiro, data+NF+UF e canal+empresa
              empilhados numa célula só, e produto com quebra de linha. O overflow fica
              como rede de segurança para telas estreitas. */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 align-bottom text-slate-500">
                <tr>
                  <ThOrdenavel campo="data" className={TH} {...props}>
                    DATA / NF
                  </ThOrdenavel>
                  <ThOrdenavel campo="canal" className={TH} {...props}>
                    CANAL
                  </ThOrdenavel>
                  <ThOrdenavel campo="produto" className={TH} {...props}>
                    PRODUTO
                  </ThOrdenavel>
                  <ThOrdenavel campo="qtde" alinharDireita className={TH} {...props}>
                    QTD
                  </ThOrdenavel>
                  <ThOrdenavel campo="vendas" alinharDireita className={TH} {...props}>
                    VALOR
                  </ThOrdenavel>
                  <ThOrdenavel campo="custoLiquido" alinharDireita className={TH} {...props}>
                    CUSTO LÍQ.
                  </ThOrdenavel>
                  <ThOrdenavel campo="icms" alinharDireita className={`${TH} border-l border-slate-200`} {...props}>
                    ICMS R$
                  </ThOrdenavel>
                  <th className={`${TH} text-right font-medium`}>ICMS %</th>
                  <ThOrdenavel campo="pisCofins" alinharDireita className={TH} {...props}>
                    PIS/COF R$
                  </ThOrdenavel>
                  <th className={`${TH} text-right font-medium`}>PIS/COF %</th>
                  <ThOrdenavel campo="difal" alinharDireita className={TH} {...props}>
                    DIFAL R$
                  </ThOrdenavel>
                  <th className={`${TH} border-r border-slate-200 text-right font-medium`}>DIFAL %</th>
                  <ThOrdenavel campo="tarifa" alinharDireita className={TH} {...props}>
                    TARIFA
                  </ThOrdenavel>
                  <ThOrdenavel campo="frete" alinharDireita className={TH} {...props}>
                    FRETE
                  </ThOrdenavel>
                  <ThOrdenavel campo="mc" alinharDireita className={TH} {...props}>
                    MC R$
                  </ThOrdenavel>
                  <ThOrdenavel campo="percMc" alinharDireita className={TH} {...props}>
                    MC %
                  </ThOrdenavel>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.recno} className="border-b border-slate-100 align-top last:border-0">
                    <td className={`${TD} whitespace-nowrap`}>
                      <div className="text-slate-900">{dataBr(l.data).slice(0, 5)}</div>
                      <div className="text-slate-500">
                        {l.nf}
                        {l.uf ? ` · ${l.uf}` : ''}
                      </div>
                      {l.chaveNfe && (
                        <button
                          type="button"
                          onClick={() => abrirDanfe(l.chaveNfe as string)}
                          title={`Copia a chave e abre a consulta da NF-e na SEFAZ. Chave: ${l.chaveNfe}`}
                          className="mt-0.5 rounded border border-slate-300 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          DANFE
                        </button>
                      )}
                    </td>
                    <td className={`${TD} max-w-[9rem]`}>
                      <div className="truncate text-slate-900" title={l.canal}>
                        {l.canal || '—'}
                      </div>
                      <div className="truncate text-slate-500" title={l.empresa}>
                        {l.empresa}
                      </div>
                    </td>
                    <td className={`${TD} min-w-[9rem]`}>
                      {l.linkVenda ? (
                        <a
                          href={l.linkVenda}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir a venda no painel do canal (precisa estar logado na conta que vendeu)"
                          className="text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900"
                        >
                          {l.produto || '—'}
                        </a>
                      ) : (
                        <div className="text-slate-900">{l.produto || '—'}</div>
                      )}
                      <div className="text-slate-500">
                        {l.cdProduto}
                        {l.marca ? ` · ${l.marca}` : ''}
                        {l.pedidoMarketplace ? ` · pedido ${l.pedidoMarketplace}` : ''}
                      </div>
                    </td>
                    <td className={NUM}>{l.qtde.toLocaleString('pt-BR')}</td>
                    <td className={NUM}>{numero(l.vendas)}</td>
                    <td className={NUM}>
                      {l.custoLiquido === null ? (
                        <span className="font-semibold text-amber-800">Sem custo</span>
                      ) : (
                        numero(l.custoLiquido)
                      )}
                    </td>
                    <td className={`${NUM} border-l border-slate-100 text-slate-700`}>{numero(l.icms)}</td>
                    <td className={`${NUM} text-slate-600`}>{aliq(l.aliqIcms)}</td>
                    <td className={`${NUM} text-slate-700`}>{numero(l.pisCofins)}</td>
                    <td className={`${NUM} text-slate-600`}>{aliq(l.aliqPisCofins)}</td>
                    <td className={`${NUM} text-slate-700`}>{numero(l.difal)}</td>
                    <td className={`${NUM} border-r border-slate-100 text-slate-600`}>{aliq(l.aliqDifal)}</td>
                    <td className={`${NUM} text-slate-700`}>{numero(l.tarifa)}</td>
                    <td className={`${NUM} text-slate-700`}>{numero(l.frete)}</td>
                    <td className={`${NUM} font-semibold ${corMc(l.percMc)}`}>{numero(l.mc)}</td>
                    <td className={`${NUM} font-semibold ${corMc(l.percMc)}`}>
                      <div>{pct(l.percMc)}</div>
                      <BotaoPreco linha={l} onAbrir={setVendaPreco} />
                    </td>
                  </tr>
                ))}
                {linhas.length === 0 && !carregando && (
                  <tr>
                    <td colSpan={16} className="p-6 text-center text-sm text-slate-500">
                      Nenhuma venda encontrada para estes filtros.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
            <span>
              {total.toLocaleString('pt-BR')} linha(s), página {pagina} de {totalPaginas}
              {carregando && ' · carregando…'}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pagina <= 1 || carregando}
                onClick={() => carregarTabela(pagina - 1)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={pagina >= totalPaginas || carregando}
                onClick={() => carregarTabela(pagina + 1)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 disabled:opacity-40"
              >
                Próxima
              </button>
            </div>
          </div>
        </>
      )}

      {aba === 'auditoria' && (
        <>
          <p className="text-sm text-slate-600">
            {auditoria
              ? `${auditoria.itensAnalisados.toLocaleString('pt-BR')} itens de NF de saída analisados no período. Cada alerta é um item para conferir, não um erro provado: a regra olha a conta da própria nota, não o NCM nem benefício fiscal.`
              : 'Analisando as notas do período…'}
          </p>

          <div className="space-y-2">
            {(auditoria?.regras ?? []).map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={() => abrirRegra(r.id)}
                  disabled={r.itens === 0}
                  aria-expanded={regraAberta === r.id}
                  className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left disabled:cursor-default"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-slate-900">{r.titulo}</span>
                    <span className="block text-xs text-slate-500">{r.explicacao}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span
                      className={`block text-lg font-semibold tabular-nums ${r.itens > 0 ? 'text-amber-800' : 'text-green-700'}`}
                    >
                      {r.itens > 0 ? `${r.itens.toLocaleString('pt-BR')} itens` : 'Nenhum item'}
                    </span>
                    {r.itens > 0 && (
                      <span className="block text-xs text-slate-500">
                        {moedaInteira(r.vendas)} em vendas
                        {r.estimativa !== null && ` · ${moeda(r.estimativa)} possivelmente a mais`}
                      </span>
                    )}
                  </span>
                </button>

                {regraAberta === r.id && (
                  <div className="overflow-x-auto border-t border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="text-slate-500">
                        <tr>
                          <th className={`${TH} font-medium`}>DATA / NF</th>
                          <th className={`${TH} font-medium`}>CANAL</th>
                          <th className={`${TH} font-medium`}>PRODUTO</th>
                          <th className={`${TH} font-medium`}>CFOP / CST</th>
                          <th className={`${TH} text-right font-medium`}>VALOR</th>
                          <th className={`${TH} text-right font-medium`}>BASE ICMS</th>
                          <th className={`${TH} text-right font-medium`}>ALÍQ.</th>
                          <th className={`${TH} text-right font-medium`}>ICMS</th>
                          <th className={`${TH} text-right font-medium`}>DIFAL</th>
                          <th className={`${TH} text-right font-medium`}>BASE PIS/COF</th>
                          <th className={`${TH} text-right font-medium`}>ALÍQ. PIS</th>
                          <th className={`${TH} text-right font-medium`}>PIS</th>
                          <th className={`${TH} text-right font-medium`}>ALÍQ. COF</th>
                          <th className={`${TH} text-right font-medium`}>COFINS</th>
                          {r.estimativa !== null && <th className={`${TH} text-right font-medium`}>A MAIS</th>}
                          {r.rotuloEsperado && <th className={`${TH} text-right font-medium`}>{r.rotuloEsperado}</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {linhasAuditoria.map((l) => (
                          <tr key={l.recno} className="border-t border-slate-100 align-top">
                            <td className={`${TD} whitespace-nowrap`}>
                              <div className="text-slate-900">{dataBr(l.data)}</div>
                              <div className="text-slate-500">
                                {l.nf}
                                {l.uf ? ` · ${l.uf}` : ''}
                              </div>
                            </td>
                            <td className={`${TD} max-w-[9rem]`}>
                              <div className="truncate text-slate-900" title={l.canal}>
                                {l.canal || '—'}
                              </div>
                              <div className="truncate text-slate-500" title={l.empresa}>
                                {l.empresa}
                              </div>
                            </td>
                            <td className={`${TD} min-w-[9rem]`}>
                              <div className="text-slate-900">{l.produto || '—'}</div>
                              <div className="text-slate-500">
                                {l.cdProduto}
                                {l.ncm ? ` · NCM ${l.ncm}` : ''}
                              </div>
                              {(l.ufEmitente || l.origem !== null) && (
                                <div className="text-slate-500">
                                  {l.ufEmitente ? `${l.ufEmitente} → ${l.uf || '?'}` : ''}
                                  {l.origem !== null ? ` · origem ${l.origem}` : ''}
                                  {l.aliqInterna !== null ? ` · interna destino ${aliq(l.aliqInterna)}` : ''}
                                </div>
                              )}
                            </td>
                            <td className={`${TD} whitespace-nowrap text-slate-700`}>
                              {l.cfop || '—'} / {l.cst || '—'}
                            </td>
                            <td className={NUM}>{numero(l.vendas)}</td>
                            <td className={NUM}>{numero(l.baseIcms)}</td>
                            <td className={NUM}>{aliq(l.aliqIcms)}</td>
                            <td className={NUM}>{numero(l.icms)}</td>
                            <td className={NUM}>{numero(l.difal)}</td>
                            <td className={NUM}>{numero(l.basePis)}</td>
                            <td className={NUM}>{aliq(l.aliqPis)}</td>
                            <td className={NUM}>{numero(l.pis)}</td>
                            <td className={NUM}>{aliq(l.aliqCofins)}</td>
                            <td className={NUM}>{numero(l.cofins)}</td>
                            {r.estimativa !== null && (
                              <td className={`${NUM} font-semibold text-amber-800`}>{numero(l.estimativa)}</td>
                            )}
                            {r.rotuloEsperado && (
                              <td className={`${NUM} font-semibold text-amber-800`}>
                                {/* A regra interestadual espera uma alíquota; as de DIFAL, um valor. */}
                                {r.rotuloEsperado.startsWith('ALÍQ') ? aliq(l.esperado) : numero(l.esperado)}
                              </td>
                            )}
                          </tr>
                        ))}
                        {linhasAuditoria.length === 0 && (
                          <tr>
                            <td colSpan={15} className="p-4 text-center text-sm text-slate-500">
                              Carregando os itens…
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                    {linhasAuditoria.length >= 500 && (
                      <p className="border-t border-slate-100 p-3 text-xs text-slate-500">
                        Mostrando os 500 maiores. Restrinja o período ou os filtros para ver os demais.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {aba === 'ranking' && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Ordenar ranking">
            {VISOES.map((v) => (
              <Pilula key={v.id} ativa={visao === v.id} onClick={() => setVisao(v.id)}>
                {v.rotulo}
              </Pilula>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="p-3 text-right font-medium">#</th>
                  <th className="p-3 font-medium">PRODUTO</th>
                  <th className="p-3 font-medium">MARCA</th>
                  <th className="p-3 text-center font-medium">ABC</th>
                  <th className="p-3 text-right font-medium">VENDAS</th>
                  <th className="p-3 text-right font-medium">UNIDADES</th>
                  <th className="p-3 text-right font-medium">MC R$</th>
                  <th className="p-3 text-right font-medium">MC %</th>
                </tr>
              </thead>
              <tbody>
                {rankingOrdenado.map((r, i) => (
                  <tr key={r.rotulo} className="border-b border-slate-100 last:border-0">
                    <td className="p-3 text-right tabular-nums text-slate-500">{i + 1}</td>
                    <td className="min-w-[260px] p-3">
                      <span className="font-medium text-slate-900">{r.rotulo}</span>{' '}
                      <span className="text-slate-600">{r.produto}</span>
                    </td>
                    <td className="whitespace-nowrap p-3 text-slate-600">{r.marca || '—'}</td>
                    <td className="p-3 text-center">
                      {r.abc ? (
                        <span
                          className={`inline-block min-w-[24px] rounded-md px-1.5 py-0.5 text-xs font-bold ${
                            r.abc === 'A'
                              ? 'bg-green-100 text-green-900'
                              : r.abc === 'B'
                                ? 'bg-blue-100 text-blue-900'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {r.abc}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap p-3 text-right tabular-nums">{moeda(r.vendas)}</td>
                    <td className="whitespace-nowrap p-3 text-right tabular-nums">{r.qtde.toLocaleString('pt-BR')}</td>
                    <td className={`whitespace-nowrap p-3 text-right font-semibold tabular-nums ${corMc(r.percMc)}`}>
                      {r.mc === null ? <span className="text-amber-800">Sem custo</span> : moeda(r.mc)}
                    </td>
                    <td className={`whitespace-nowrap p-3 text-right font-semibold tabular-nums ${corMc(r.percMc)}`}>
                      {pct(r.percMc)}
                    </td>
                  </tr>
                ))}
                {ranking.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-slate-500">
                      Nenhum produto vendido para estes filtros.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            Curva ABC sobre a MC acumulada: A até 80%, B até 95%, C o restante. Até 1.000 produtos, os de maior venda.
          </p>
        </>
      )}

      <p className="text-xs text-slate-500">
        MC = valor da venda − custo líquido − ICMS − PIS/COFINS − DIFAL − tarifa do canal − frete do vendedor. Os
        impostos são os destacados em cada item da NF de saída. ICMS % e PIS/COF % são as alíquotas da própria nota; DIFAL % é o valor sobre a base de cálculo do ICMS. A alíquota não é o peso do imposto sobre a venda: a base inclui frete e, no PIS/COFINS, exclui o ICMS. DIFAL
        inclui o FECP. O custo líquido vem do Fechamento de Custo mais recente até o fim do período, já sem os créditos
        de ICMS, PIS e COFINS. Venda sem custo fica fora da MC, em branco, nunca zero.
      </p>

      <PrecoMetaDialog venda={vendaPreco} onFechar={() => setVendaPreco(null)} />
    </div>
  );
}
