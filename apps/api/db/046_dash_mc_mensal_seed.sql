-- DASH JULINHO: segunda tela, MC Mensal (vendas e margem de contribuicao
-- mes a mes, da empresa e por marca). Ver Specs/spec_modulo_dash.md, secao 4.
--
-- Trazida do portal JNAKAO27. So menu: le etl_fatcom e
-- estoque_custo_fechamento, como a MC Vendas.
--
-- A rota (App.tsx) e o router (app.ts) sobem no mesmo commit/deploy.
-- NAO concede permissao: a tela fica invisivel ate ser marcada em
-- Configurador -> Perfis -> Salvar. Expoe custo e margem.

INSERT INTO telas_modulo (modulo_id, nome_tela, rota_tela)
SELECT m.id, t.nome_tela, t.rota_tela
FROM modulos_sistema m
JOIN (
    SELECT 'MC Mensal' AS nome_tela, '/dash/mc-mensal' AS rota_tela
) t ON m.chave_modulo = 'DASH'
WHERE NOT EXISTS (
    SELECT 1 FROM telas_modulo existente
    WHERE existente.modulo_id = m.id AND existente.rota_tela = t.rota_tela
);
