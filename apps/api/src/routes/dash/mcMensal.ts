import { Router } from 'express';
import { authTenant } from '../../middlewares/authTenant.js';
import { requirePermissao } from '../../middlewares/requirePermissao.js';
import { buscarEmpresasPermitidas } from '../../services/escopoEmpresas.js';
import { buscarFiltrosDisponiveis } from '../../services/faturamento.js';
import { hojeBrasilia } from '../../services/dash/datas.js';
import { PERIODOS_MESES, buscarMcMensal } from '../../services/dash/mcMensal.js';

/** MC Mensal. Ver Specs/spec_modulo_dash.md, seção 4. */
export const dashMcMensalRouter = Router();

const ROTA = '/dash/mc-mensal';

dashMcMensalRouter.use(authTenant);

function lista(valor: string | undefined): string[] | undefined {
  const itens = valor?.split(',').filter(Boolean);
  return itens?.length ? itens : undefined;
}

dashMcMensalRouter.get('/filtros', requirePermissao(ROTA, 'podeVisualizar'), async (req, res) => {
  res.json(await buscarFiltrosDisponiveis(await buscarEmpresasPermitidas(req.usuario!.id)));
});

dashMcMensalRouter.get('/', requirePermissao(ROTA, 'podeVisualizar'), async (req, res) => {
  const query = req.query as Record<string, string | undefined>;
  const empresas = lista(query.empresas)
    ?.map(Number)
    .filter((n) => !Number.isNaN(n));
  const meses = Number(query.meses);

  res.json(
    await buscarMcMensal(
      {
        empresas: empresas?.length ? empresas : undefined,
        marcas: lista(query.marcas),
        canais: lista(query.canais),
        // Lista fechada: cada mês a mais é um mês a mais de notas varrido.
        meses: (PERIODOS_MESES as readonly number[]).includes(meses) ? meses : 12,
      },
      await buscarEmpresasPermitidas(req.usuario!.id),
      hojeBrasilia(),
    ),
  );
});
