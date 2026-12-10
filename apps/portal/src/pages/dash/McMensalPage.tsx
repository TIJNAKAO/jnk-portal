import { AlertTriangle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { SERIE_1 } from '../../lib/paletaViz';
import { useApi } from '../../lib/useApi';
import { FiltroMultiplo } from './FiltroMultiplo';

/**
 * MC Mensal: vendas e margem de contribuição mês a mês, da empresa e por
 * marca. Ver Specs/spec_modulo_dash.md, seção 4.
 *
 * Trazida do JNAKAO27. Todo número vem calculado da API
 * (`services/dash/mcMensalCalculos.ts`); aqui só as variações entre dois
 * números já prontos.
 */

interface Agregado {
  itens: number;
  itensComCusto: number;
  qtde: number;
  vendas: number;
  mc: number | null;
  percMc: number | null;
  cobertura: number | null;
}

interface Mes extends Agregado {
  mes: string;
  emAndamento: boolean;
  notas: number;
  skus: number;
  ticket: number | null;
  ateODia: Agregado;
}

interface Marca {
  marca: string;
  total: Agregado;
  porMes: Record<string, Agregado>;
}

interface Resposta {
  hoje: string;
  diaCorte: number;
  meses: Mes[];
  marcas: Marca[];
}

interface OpcaoFiltro {
  valor: string;
  rotulo: string;
}

interface FiltrosDisponiveis {
  empresas: OpcaoFiltro[];
  marcas: OpcaoFiltro[];
  canais: OpcaoFiltro[];
}

type Metrica = 'vendas' | 'mc' | 'percMc';

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** `2026-11` → `nov/26`, sem `Date`: mês puro não tem fuso. */
function rotuloMes(anoMes: string): string {
  const [ano, mes] = anoMes.split('-');
  return `${MESES_CURTOS[Number(mes) - 1] ?? mes}/${(ano ?? '').slice(2)}`;
}

function moeda(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
}

function pct(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

/** Mesma escala da MC Vendas: vermelho abaixo de 10%, verde a partir de 20%. */
function corMc(perc: number | null): string {
  if (perc === null) return 'text-slate-500';
  if (perc < 10) return 'text-red-700';
  if (perc >= 20) return 'text-green-700';
  return 'text-slate-900';
}

function variacao(atual: number | null, antes: number | null, pontos = false): { texto: string; cor: string } | null {
  if (atual === null || antes === null) return null;
  let valor: number;
  if (pontos) valor = atual - antes;
  else if (antes === 0) return null;
  else valor = ((atual - antes) / Math.abs(antes)) * 100;
  const numero = valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return {
    texto: `${valor >= 0 ? '+' : ''}${numero}${pontos ? ' p.p.' : '%'}`,
    cor: valor >= 0 ? 'text-green-700' : 'text-red-700',
  };
}

function Var({ atual, antes, pontos }: { atual: number | null; antes: number | null; pontos?: boolean }) {
  const v = variacao(atual, antes, pontos);
  if (!v) return <span className="text-slate-400">—</span>;
  return <span className={`font-medium ${v.cor}`}>{v.texto}</span>;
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

/**
 * O que comparar com o mês anterior. O mês em andamento compara até o mesmo
 * dia; os fechados, inteiros. Comparar dez dias de dezembro com novembro
 * inteiro daria sempre queda.
 */
function comparaveis(mes: Mes, anterior: Mes | undefined): { atual: Agregado; antes: Agregado | null } {
  if (!anterior) return { atual: mes, antes: null };
  return mes.emAndamento ? { atual: mes.ateODia, antes: anterior.ateODia } : { atual: mes, antes: anterior };
}

export function McMensalPage() {
  const api = useApi();

  const [opcoes, setOpcoes] = useState<FiltrosDisponiveis>({ empresas: [], marcas: [], canais: [] });
  const [empresas, setEmpresas] = useState<string[] | null>(null);
  const [marcas, setMarcas] = useState<string[] | null>(null);
  const [canais, setCanais] = useState<string[] | null>(null);
  const [meses, setMeses] = useState(12);
  const [metrica, setMetrica] = useState<Metrica>('vendas');

  const [dados, setDados] = useState<Resposta | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api<FiltrosDisponiveis>('/dash/mc-mensal/filtros')
      .then(setOpcoes)
      .catch((e: Error) => setErro(e.message));
  }, [api]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ meses: String(meses) });
      if (empresas?.length) params.set('empresas', empresas.join(','));
      if (marcas?.length) params.set('marcas', marcas.join(','));
      if (canais?.length) params.set('canais', canais.join(','));
      setCarregando(true);
      setErro(null);
      api<Resposta>(`/dash/mc-mensal?${params.toString()}`)
        .then(setDados)
        .catch((e: Error) => setErro(e.message))
        .finally(() => setCarregando(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [api, meses, empresas, marcas, canais]);

  const lista = dados?.meses ?? [];
  const atual = lista[lista.length - 1];
  const anterior = lista[lista.length - 2];
  const maiorVenda = Math.max(1, ...lista.map((m) => m.vendas));

  const comparacaoAtual = atual ? comparaveis(atual, anterior) : null;

  const valorMarca = useMemo(
    () => (a: Agregado | undefined) => (a ? (metrica === 'vendas' ? a.vendas : metrica === 'mc' ? a.mc : a.percMc) : null),
    [metrica],
  );
  const totalVendas = lista.reduce((s, m) => s + m.vendas, 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">MC Mensal</h1>
        <p className="text-sm text-slate-500">
          Vendas e margem de contribuição mês a mês, da empresa e por marca. Cada mês usa o custo líquido do seu próprio
          Fechamento de Custo. Somente notas autorizadas pela SEFAZ.
        </p>
      </div>

      {erro && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500">Período</span>
          <div className="flex gap-1">
            {[12, 6, 3].map((n) => (
              <Pilula key={n} ativa={meses === n} onClick={() => setMeses(n)}>
                {`Últimos ${n} meses`}
              </Pilula>
            ))}
          </div>
        </div>
        <FiltroMultiplo rotulo="Empresa" opcoes={opcoes.empresas} selecionadas={empresas} onChange={setEmpresas} />
        <FiltroMultiplo rotulo="Canal" opcoes={opcoes.canais} selecionadas={canais} onChange={setCanais} />
        <FiltroMultiplo rotulo="Marca" opcoes={opcoes.marcas} selecionadas={marcas} onChange={setMarcas} />
        {carregando && <span className="pb-3 text-sm text-slate-500">Carregando…</span>}
      </div>

      {atual && comparacaoAtual && dados && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">
              Vendas de {rotuloMes(atual.mes)}
              {atual.emAndamento ? ` até o dia ${dados.diaCorte}` : ''}
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{moeda(comparacaoAtual.atual.vendas)}</p>
            <p className="text-xs text-slate-600">
              {anterior ? rotuloMes(anterior.mes) : 'mês anterior'}
              {atual.emAndamento ? ` até o dia ${dados.diaCorte}` : ''}: {moeda(comparacaoAtual.antes?.vendas)}{' '}
              <Var atual={comparacaoAtual.atual.vendas} antes={comparacaoAtual.antes?.vendas ?? null} />
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Margem de contribuição</p>
            <p className={`mt-1 text-2xl font-semibold tabular-nums ${corMc(comparacaoAtual.atual.percMc)}`}>
              {moeda(comparacaoAtual.atual.mc)}
            </p>
            <p className="text-xs text-slate-600">
              antes: {moeda(comparacaoAtual.antes?.mc)}{' '}
              <Var atual={comparacaoAtual.atual.mc} antes={comparacaoAtual.antes?.mc ?? null} />
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">MC %</p>
            <p className={`mt-1 text-2xl font-semibold tabular-nums ${corMc(comparacaoAtual.atual.percMc)}`}>
              {pct(comparacaoAtual.atual.percMc)}
            </p>
            <p className="text-xs text-slate-600">
              antes: {pct(comparacaoAtual.antes?.percMc)}{' '}
              <Var atual={comparacaoAtual.atual.percMc} antes={comparacaoAtual.antes?.percMc ?? null} pontos />
            </p>
            <p className="text-xs text-slate-500">sobre as vendas com custo</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Mês anterior fechado</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{moeda(anterior?.vendas)}</p>
            <p className={`text-xs font-semibold ${corMc(anterior?.percMc ?? null)}`}>
              MC {moeda(anterior?.mc)} · {pct(anterior?.percMc)}
            </p>
            <p className="text-xs text-slate-500">{(anterior?.notas ?? 0).toLocaleString('pt-BR')} notas</p>
          </div>
        </div>
      )}

      {lista.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-medium text-slate-900">Vendas e MC por mês</h2>
          <p className="mb-4 mt-0.5 text-xs text-slate-500">
            Barra = vendas do mês. Embaixo, a MC em R$ (vermelha quando negativa) e a MC %. * = mês em andamento.
          </p>
          <div className="flex items-end gap-2 overflow-x-auto pb-1">
            {lista.map((m) => (
              <div key={m.mes} className="flex min-w-[56px] flex-1 flex-col items-center gap-1 text-xs">
                <span className="tabular-nums text-slate-600">{moeda(m.vendas / 1000).replace(/\s?R\$\s?/, '')} mil</span>
                <div className="flex h-36 w-full items-end">
                  <div
                    className="w-full rounded-t"
                    style={{ height: `${Math.max(1, (m.vendas / maiorVenda) * 100)}%`, backgroundColor: SERIE_1 }}
                    title={`${rotuloMes(m.mes)}: ${moeda(m.vendas)}`}
                  />
                </div>
                <span className="font-medium text-slate-900">
                  {rotuloMes(m.mes)}
                  {m.emAndamento ? '*' : ''}
                </span>
                <span className={`tabular-nums ${m.mc !== null && m.mc < 0 ? 'text-red-700' : 'text-slate-700'}`}>
                  {moeda(m.mc)}
                </span>
                <span className={`font-semibold tabular-nums ${corMc(m.percMc)}`}>{pct(m.percMc)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="p-3 font-medium">MÊS</th>
              <th className="p-3 text-right font-medium">NOTAS</th>
              <th className="p-3 text-right font-medium">VENDAS</th>
              <th className="p-3 text-right font-medium">VAR.</th>
              <th className="p-3 text-right font-medium">MC R$</th>
              <th className="p-3 text-right font-medium">VAR.</th>
              <th className="p-3 text-right font-medium">MC %</th>
              <th className="p-3 text-right font-medium">VAR.</th>
              <th className="p-3 text-right font-medium">TICKET</th>
              <th className="p-3 text-right font-medium">SKUS</th>
              <th className="p-3 text-right font-medium" title="Quanto das vendas tem custo líquido e por isso entrou na MC">
                COBERTURA
              </th>
            </tr>
          </thead>
          <tbody>
            {[...lista].reverse().map((m) => {
              const idx = lista.indexOf(m);
              const { atual: a, antes } = comparaveis(m, lista[idx - 1]);
              return (
                <tr key={m.mes} className="border-b border-slate-100 last:border-0">
                  <td className="whitespace-nowrap p-3 font-medium text-slate-900">
                    {rotuloMes(m.mes)}
                    {m.emAndamento && <span className="ml-1 text-xs font-normal text-slate-500">até o dia {dados?.diaCorte}</span>}
                  </td>
                  <td className="p-3 text-right tabular-nums">{m.notas.toLocaleString('pt-BR')}</td>
                  <td className="p-3 text-right tabular-nums">{moeda(m.vendas)}</td>
                  <td className="p-3 text-right tabular-nums">
                    <Var atual={a.vendas} antes={antes?.vendas ?? null} />
                  </td>
                  <td className={`p-3 text-right tabular-nums ${m.mc !== null && m.mc < 0 ? 'text-red-700' : ''}`}>
                    {moeda(m.mc)}
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    <Var atual={a.mc} antes={antes?.mc ?? null} />
                  </td>
                  <td className={`p-3 text-right font-semibold tabular-nums ${corMc(m.percMc)}`}>{pct(m.percMc)}</td>
                  <td className="p-3 text-right tabular-nums">
                    <Var atual={a.percMc} antes={antes?.percMc ?? null} pontos />
                  </td>
                  <td className="p-3 text-right tabular-nums">{moeda(m.ticket)}</td>
                  <td className="p-3 text-right tabular-nums">{m.skus.toLocaleString('pt-BR')}</td>
                  <td className="p-3 text-right tabular-nums text-slate-600">{pct(m.cobertura)}</td>
                </tr>
              );
            })}
            {dados && lista.every((m) => m.vendas === 0) && (
              <tr>
                <td colSpan={11} className="p-6 text-center text-slate-500">
                  Nenhuma venda para estes filtros.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {dados && dados.marcas.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium text-slate-900">Por marca</h2>
            <div className="flex gap-1" role="group" aria-label="Métrica da tabela por marca">
              <Pilula ativa={metrica === 'vendas'} onClick={() => setMetrica('vendas')}>
                Vendas
              </Pilula>
              <Pilula ativa={metrica === 'mc'} onClick={() => setMetrica('mc')}>
                MC R$
              </Pilula>
              <Pilula ativa={metrica === 'percMc'} onClick={() => setMetrica('percMc')}>
                MC %
              </Pilula>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="p-2 font-medium">MARCA</th>
                  {lista.map((m) => (
                    <th key={m.mes} className="whitespace-nowrap p-2 text-right font-medium">
                      {rotuloMes(m.mes)}
                      {m.emAndamento ? '*' : ''}
                    </th>
                  ))}
                  <th className="p-2 text-right font-medium">TOTAL</th>
                  <th className="p-2 text-right font-medium">% DAS VENDAS</th>
                </tr>
              </thead>
              <tbody>
                {dados.marcas.map((marca) => (
                  <tr key={marca.marca} className="border-b border-slate-100 last:border-0">
                    <td className="p-2">
                      <button
                        type="button"
                        onClick={() => setMarcas([marca.marca])}
                        title="Ver só esta marca no mês a mês"
                        className="text-left text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900"
                      >
                        {marca.marca}
                      </button>
                    </td>
                    {lista.map((m) => {
                      const a = marca.porMes[m.mes];
                      const v = valorMarca(a);
                      return (
                        <td
                          key={m.mes}
                          className={`whitespace-nowrap p-2 text-right tabular-nums ${
                            metrica === 'percMc' ? corMc(v) : metrica === 'mc' && v !== null && v < 0 ? 'text-red-700' : ''
                          }`}
                        >
                          {metrica === 'percMc' ? pct(v) : moeda(v)}
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap p-2 text-right font-semibold tabular-nums">
                      {metrica === 'percMc' ? pct(valorMarca(marca.total)) : moeda(valorMarca(marca.total))}
                    </td>
                    <td className="p-2 text-right tabular-nums text-slate-600">
                      {pct(totalVendas > 0 ? (marca.total.vendas / totalVendas) * 100 : null)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            As 100 marcas que mais venderam no período. Clique numa marca para ver só ela no mês a mês; limpe o filtro Marca
            para voltar à empresa inteira.
          </p>
        </div>
      )}

      <p className="text-xs text-slate-500">
        MC = valor da venda − custo líquido − ICMS − PIS/COFINS − DIFAL − tarifa do canal − frete do vendedor, a mesma
        conta da MC Vendas. Cada mês usa o custo do Fechamento de Custo mais recente até o fim dele, então um mês antigo
        não é valorizado com o custo de hoje. Venda sem custo fica fora da MC; a cobertura diz quanto das vendas entrou. O
        mês em andamento é comparado com o anterior até o mesmo dia.
      </p>
    </div>
  );
}
