import { describe, expect, test } from 'vitest';
import { JOIN_FISCAL, REGRAS, montarSqlResumo, regraValida } from './auditoriaFiscal.js';

/** Verifica as regras e o SQL gerado; não executa no banco. */

describe('REGRAS', () => {
  test('ids são únicos', () => {
    const ids = REGRAS.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('toda condição lê só o fato, com alias f, e não leva parâmetro', () => {
    for (const r of REGRAS) {
      expect(r.condicao).toContain('f.');
      expect(r.condicao).not.toContain('?');
      expect(r.estimativa ?? '').not.toContain('?');
    }
  });

  test('a regra do ICMS na base de PIS/COFINS compara com mercadoria + frete − desconto − ICMS', () => {
    const regra = regraValida('pis_cofins_base_com_icms');
    expect(regra?.condicao).toContain('f.vb_pis > (f.vt_merc + f.vt_frete - f.vt_desconto - f.vt_icms)');
    expect(regra?.estimativa).toContain('(f.aliq_pis + f.aliq_cofins) / 100');
  });

  test('alíquotas do lucro real são 1,65% e 7,6%', () => {
    const regra = regraValida('pis_cofins_aliquota');
    expect(regra?.condicao).toContain('f.aliq_pis - 1.65');
    expect(regra?.condicao).toContain('f.aliq_cofins - 7.6');
  });
});

describe('regraValida', () => {
  test('só aceita regra conhecida', () => {
    expect(regraValida('icms_conta')?.id).toBe('icms_conta');
    expect(regraValida('1 = 1')).toBeUndefined();
    expect(regraValida(undefined)).toBeUndefined();
  });
});

describe('montarSqlResumo', () => {
  test('uma soma de itens e uma de vendas por regra, no mesmo filtro', () => {
    const sql = montarSqlResumo('ent_sai = ?');
    REGRAS.forEach((_, i) => {
      expect(sql).toContain(`AS itens_${i}`);
      expect(sql).toContain(`AS vendas_${i}`);
    });
    expect(sql).toContain('FROM etl_fatcom f');
    expect(sql).toContain('WHERE ent_sai = ?');
    // O único parâmetro é o do filtro: as regras não acrescentam nenhum.
    expect((sql.match(/\?/g) ?? []).length).toBe(1);
  });

  test('estimativa só existe nas regras que sabem estimar', () => {
    const sql = montarSqlResumo('1 = 1');
    REGRAS.forEach((r, i) => {
      if (r.estimativa) expect(sql).toContain(`AS estimativa_${i}`);
      else expect(sql).not.toContain(`AS estimativa_${i}`);
    });
  });
});

describe('regras com UF do emitente, origem do produto e alíquota interna', () => {
  test('os JOINs só expõem colunas com prefixo fis_, para os filtros sem alias não ficarem ambíguos', () => {
    const expostas = [...JOIN_FISCAL.matchAll(/ AS (\w+)/g)].map((m) => m[1]);
    expect(expostas.length).toBeGreaterThan(0);
    for (const coluna of expostas) expect(coluna).toMatch(/^fis_/);
    expect(JOIN_FISCAL).not.toContain('?');
  });

  test('origem e UF do emitente só para notas da SysEmp (o KPL não tem essas tabelas)', () => {
    expect(JOIN_FISCAL.match(/f\.origem_dados = 'SYSEMP'/g)?.length).toBe(2);
  });

  test('interestadual: 4% para importado (origem 1, 2, 3, 8); 7% do Sul/Sudeste para N/NE/CO/ES; senão 12%', () => {
    const regra = regraValida('icms_interestadual');
    expect(regra?.condicao).toContain('f.uf <> emit.fis_uf_emit');
    expect(regra?.esperado).toContain('IN (1, 2, 3, 8) THEN 4');
    expect(regra?.esperado).toContain('THEN 7');
    expect(regra?.esperado).toContain('ELSE 12');
    // Sem origem conhecida não há como saber se é 4%: a regra não acusa.
    expect(regra?.condicao).toContain('org.fis_origem IS NOT NULL');
  });

  test('venda a não contribuinte para outra UF sem DIFAL (CFOP 6107/6108, com ou sem ponto)', () => {
    const regra = regraValida('difal_ausente');
    expect(regra?.condicao).toContain("REPLACE(f.cfop, '.', '') IN ('6107', '6108')");
    expect(regra?.condicao).toContain('f.vt_icms_difal + f.vt_fecp = 0');
  });

  test('DIFAL destacado não bate nem com base simples nem com base dupla', () => {
    const regra = regraValida('difal_conta');
    expect(regra?.condicao).toContain('dest.fis_interna IS NOT NULL');
    expect(regra?.condicao).toContain('f.vb_icms * (dest.fis_interna - f.aliq_icms) / 100');
    expect(regra?.condicao).toContain('(1 - dest.fis_interna / 100)');
  });
});
