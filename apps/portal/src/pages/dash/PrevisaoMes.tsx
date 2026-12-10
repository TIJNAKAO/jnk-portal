import type { ReactNode } from 'react';

/**
 * Painel "Previsão do mês" da MC Vendas (Specs/spec_modulo_dash.md, seção
 * 2.7). Todo número vem calculado da API (`/dash/mc-vendas/previsao`); aqui
 * só as variações percentuais entre dois números já prontos.
 */

interface AgregadoPeriodo {
  de: string;
  ate: string;
  vendas: number;
  notas: number;
  skus: number;
  qtde: number;
  mc: number | null;
  percMc: number | null;
}

export interface Previsao {
  mes: string;
  emAndamento: boolean;
  diaReferencia: number;
  diasNoMes: number;
  diasFechados: number;
  diasRestantes: number;
  mediaDiaria: number | null;
  vendasPrevistas: number | null;
  mcPrevista: number | null;
  percMcPrevista: number | null;
  atual: AgregadoPeriodo;
  anterior: AgregadoPeriodo;
  anteriorAteODia: AgregadoPeriodo;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** `2026-11` → `novembro de 2026`, sem `Date`: mês puro não tem fuso. */
function nomeMes(anoMes: string): string {
  const [ano, mes] = anoMes.split('-');
  return `${MESES[Number(mes) - 1] ?? mes} de ${ano}`;
}

function moeda(v: number | null): string {
  if (v === null) return '—';
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function pct(v: number | null): string {
  if (v === null) return '—';
  return `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

/** Variação de `atual` sobre `antes`, com sinal. Sem base, sem variação. */
function Variacao({ atual, antes, pontos = false }: { atual: number | null; antes: number | null; pontos?: boolean }) {
  if (atual === null || antes === null) return null;
  let valor: number;
  if (pontos) valor = atual - antes;
  else if (antes === 0) return null;
  else valor = ((atual - antes) / Math.abs(antes)) * 100;
  const texto = `${valor >= 0 ? '+' : ''}${valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}${pontos ? ' p.p.' : '%'}`;
  return <span className={`font-semibold ${valor >= 0 ? 'text-green-700' : 'text-red-700'}`}>{texto}</span>;
}

function Card({ titulo, valor, children }: { titulo: string; valor: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{titulo}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{valor}</p>
      <div className="mt-1 space-y-0.5 text-xs text-slate-600">{children}</div>
    </div>
  );
}

export function PrevisaoMes({ previsao: p }: { previsao: Previsao }) {
  const anterior = nomeMes(p.anterior.de.slice(0, 7));
  const dia = p.diaReferencia;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-700">
        {p.emAndamento ? 'Previsão de vendas de' : 'Fechamento de'} {nomeMes(p.mes)}
      </h2>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-5">
        <Card titulo={p.emAndamento ? 'Vendas previstas' : 'Vendas do mês'} valor={moeda(p.vendasPrevistas)}>
          <p>
            {anterior}: {moeda(p.anterior.vendas)} <Variacao atual={p.vendasPrevistas} antes={p.anterior.vendas} />
          </p>
          {p.emAndamento && <p>Realizado até agora: {moeda(p.atual.vendas)}</p>}
        </Card>

        <Card titulo={p.emAndamento ? 'Margem (MC) prevista' : 'Margem (MC) do mês'} valor={moeda(p.mcPrevista)}>
          <p>
            {anterior}: {moeda(p.anterior.mc)} <Variacao atual={p.mcPrevista} antes={p.anterior.mc} />
          </p>
          {p.emAndamento && <p>Realizado até agora: {moeda(p.atual.mc)}</p>}
        </Card>

        <Card titulo="% MC" valor={pct(p.atual.percMc)}>
          <p>
            {anterior}: {pct(p.anterior.percMc)} <Variacao atual={p.atual.percMc} antes={p.anterior.percMc} pontos />
          </p>
          <p>{p.emAndamento ? 'do mês até agora' : 'do mês'}, sobre as vendas com custo</p>
        </Card>

        <Card titulo="Mesmo período" valor={moeda(p.atual.vendas)}>
          <p>
            {anterior}: {moeda(p.anteriorAteODia.vendas)}{' '}
            <Variacao atual={p.atual.vendas} antes={p.anteriorAteODia.vendas} />
          </p>
          <p>dia 1 a {dia} de cada mês</p>
        </Card>

        <Card titulo="SKUs vendidos" valor={p.atual.skus.toLocaleString('pt-BR')}>
          <p>
            {anterior}: {p.anteriorAteODia.skus.toLocaleString('pt-BR')}{' '}
            <Variacao atual={p.atual.skus} antes={p.anteriorAteODia.skus} />
          </p>
          <p>
            produtos diferentes · {p.atual.qtde.toLocaleString('pt-BR')} unidades · dia 1 a {dia}
          </p>
        </Card>
      </div>
      {p.emAndamento && (
        <p className="mt-3 text-xs text-slate-500">
          {p.vendasPrevistas === null
            ? 'No dia 1 ainda não há dia fechado para tirar a média: a previsão aparece a partir de amanhã.'
            : `Conta: realizado + média diária dos ${p.diasFechados} dia(s) fechado(s) deste mês (${moeda(p.mediaDiaria)} por dia) × ${p.diasRestantes} dia(s) que faltam.`}{' '}
          Conta só o que já virou nota fiscal e passou pelo processamento de hora em hora. A MC prevista usa o custo do
          fechamento mais recente; os comparativos do mês anterior usam o custo dele.
        </p>
      )}
    </div>
  );
}
