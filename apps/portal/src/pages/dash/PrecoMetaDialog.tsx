import { useEffect, useRef } from 'react';

/**
 * Calculadora de preço por meta de margem (Specs/spec_modulo_dash.md,
 * seção 2.8). Os preços chegam calculados da API
 * (`mcVendasCalculos.precoParaMeta`): a tela só mostra.
 *
 * Trazida do JNAKAO27. Como lá, só calcula: trocar o preço do anúncio
 * continua sendo feito no painel do canal.
 */

export interface PremissasPreco {
  precoUnitario: number;
  custoUnitario: number;
  freteUnitario: number;
  tarifaPerc: number;
  impostoPerc: number;
}

export interface VendaParaPreco {
  produto: string;
  cdProduto: string;
  canal: string;
  qtde: number;
  percMc: number | null;
  premissasPreco: PremissasPreco;
  precosMeta: { meta: number; preco: number | null }[];
}

function moeda(v: number | null): string {
  if (v === null) return '—';
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function pct(v: number | null): string {
  if (v === null) return '—';
  return `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export function PrecoMetaDialog({ venda, onFechar }: { venda: VendaParaPreco | null; onFechar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (venda && !dialogo.open) dialogo.showModal();
    if (!venda && dialogo.open) dialogo.close();
  }, [venda]);

  const p = venda?.premissasPreco;

  return (
    <dialog
      ref={ref}
      onClose={onFechar}
      aria-labelledby="preco-meta-titulo"
      className="w-full max-w-lg rounded-xl border border-slate-200 p-0 shadow-xl backdrop:bg-slate-900/40"
    >
      {venda && p && (
        <div className="space-y-4 p-5">
          <div>
            <h2 id="preco-meta-titulo" className="font-semibold text-slate-900">
              Preço para a margem que eu quero
            </h2>
            <p className="text-sm text-slate-600">
              {venda.cdProduto} · {venda.produto}
            </p>
            <p className="text-xs text-slate-500">{venda.canal}</p>
          </div>

          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <p className="mb-1 text-xs font-medium text-slate-500">Como foi vendido (por unidade)</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
              <span className="text-slate-600">Preço</span>
              <span className="text-right">{moeda(p.precoUnitario)}</span>
              <span className="text-slate-600">Custo líquido</span>
              <span className="text-right">{moeda(p.custoUnitario)}</span>
              <span className="text-slate-600">Frete do vendedor</span>
              <span className="text-right">{moeda(p.freteUnitario)}</span>
              <span className="text-slate-600">Tarifa do canal</span>
              <span className="text-right">{pct(p.tarifaPerc)} do preço</span>
              <span className="text-slate-600">Impostos (ICMS, PIS/COFINS, DIFAL)</span>
              <span className="text-right">{pct(p.impostoPerc)} do preço</span>
              <span className="font-medium text-slate-900">MC desta venda</span>
              <span className="text-right font-medium">{pct(venda.percMc)}</span>
            </div>
          </div>

          <table className="w-full text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-1 text-left font-medium">Margem que eu quero</th>
                <th className="py-1 text-right font-medium">Preço por unidade</th>
                <th className="py-1 text-right font-medium">Diferença</th>
              </tr>
            </thead>
            <tbody>
              {venda.precosMeta.map(({ meta, preco }) => (
                <tr key={meta} className="border-t border-slate-100">
                  <td className="py-2">{meta}%</td>
                  <td className="py-2 text-right font-semibold tabular-nums">
                    {preco === null ? <span className="font-normal text-slate-500">não cabe no preço</span> : moeda(preco)}
                  </td>
                  <td className="py-2 text-right tabular-nums text-slate-600">
                    {preco === null ? '—' : `${preco >= p.precoUnitario ? '+' : ''}${moeda(preco - p.precoUnitario)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-xs text-slate-500">
            Preço = (custo + frete) ÷ (1 − tarifa % − impostos % − margem %), arredondado para cima no centavo. Tarifa e
            impostos ficam no mesmo percentual desta venda; mudar de faixa de preço pode mudar a tarifa do canal. O portal
            só calcula: a troca do preço no anúncio continua sendo feita no painel do canal.
          </p>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onFechar}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
