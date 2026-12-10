-- DASH JULINHO: aliquota interna de ICMS por UF de destino, usada pela regra
-- de DIFAL da Auditoria fiscal. Ver Specs/spec_modulo_dash.md, secao 3.2.
--
-- Tabela do proprio modulo (prefixo dash_, regra de isolamento da secao 1.1).
-- So a aliquota interna "cheia", SEM o FECP: o FECP chega separado em
-- etl_fatcom.vt_fecp e a regra compara so o DIFAL (vt_icms_difal).
--
-- Valores iniciais: a tabela em uso no portal JNAKAO27 em 10/12/2026, que o
-- proprio portal marca como "ainda precisa ser validada pelo contador". SP
-- (UF de origem) entra para a tabela ficar completa; venda interna nao tem
-- DIFAL. Ate a validacao, alerta desta regra e item para conferir, nao erro.
--
-- Corrigir valor = nova migration com UPDATE (as migrations sao imutaveis
-- depois de aplicadas). Tabela nova, aditiva: o codigo anterior nao a le.

CREATE TABLE IF NOT EXISTS dash_fiscal_aliquota_uf (
    uf                CHAR(2) NOT NULL PRIMARY KEY,
    aliquota_interna  DECIMAL(5,2) NOT NULL,
    fonte             VARCHAR(150) NOT NULL,
    atualizado_em     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO dash_fiscal_aliquota_uf (uf, aliquota_interna, fonte) VALUES
    ('AC', 19.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('AL', 19.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('AM', 20.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('AP', 18.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('BA', 20.50, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('CE', 20.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('DF', 20.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('ES', 17.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('GO', 19.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('MA', 23.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('MT', 17.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('MS', 17.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('MG', 18.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('PA', 19.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('PB', 20.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('PR', 19.50, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('PE', 20.50, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('PI', 22.50, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('RJ', 20.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('RN', 20.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('RS', 17.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('RO', 19.50, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('RR', 20.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('SC', 17.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('SE', 19.00, 'JNAKAO27 10/12/2026, a validar pelo contador'),
    ('SP', 18.00, 'UF de origem; venda interna nao tem DIFAL'),
    ('TO', 20.00, 'JNAKAO27 10/12/2026, a validar pelo contador');
