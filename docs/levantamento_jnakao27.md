# Levantamento do portal JNAKAO27 (Julinho) para trazer ao módulo DASH JULINHO

Data: 10/12/2026. Base: 17 telas + login/senha + `menu.js`, `tema.js`, `preco.js` e 22 amostras `api_*.json`, todos capturados do front-end (o backend não é visível). Tudo o que está marcado como **deduzido** vem de texto de tela, nome de endpoint, formato do JSON ou mensagem de erro; está citado o trecho que sustenta a dedução.

Comparação feita contra o repositório `jnk-portal` (master `eb08ba2`): `Specs/spec_modulo_dash.md`, `apps/api/src/routes/dash/mcVendas.ts`, `apps/api/src/services/dash/*`, `apps/portal/src/pages/dash/McVendasPage.tsx` e as migrations `apps/api/db/001`–`045`.

---

## 1. Visão geral do JNAKAO27

- **Stack visível:** uma página HTML com JS puro por tela, `app.css` comum, `menu.js` monta o menu pelas permissões que `/api/eu` devolve (`{ usuario, pode, versao }`). Sessão por cookie (`/api/login`, `/api/sair`, `/api/minha-senha`, troca obrigatória no primeiro acesso: `usuario.trocar_senha`; senha nova com no mínimo 10 caracteres). Ajuda por tela em `/ajuda.js`, histórico de versões em `/api/mudancas`, CSV com BOM e `;` (`window.baixarCsv`).
- **Contas do Mercado Livre próprias:** `/api/ml/contas` devolve `{ contas: [{ id, apelido }] }`: JNAKAO MAQUINAS (id 1) e JNAKAO OFICIAL (id 2). Quase todo endpoint aceita `conta=<id>`. Há uma tela "Contas" (`/`, permissões `contas` e `contas_gerenciar`) que não foi capturada: é ela que conecta as contas ao ML por OAuth.
- **Ele chama a API do Mercado Livre direto, com token próprio.** As mensagens de erro do sync trazem a URL da API do ML:
  - `"JNAKAO MAQUINAS reclamacao 5140392330: ML 401 em /post-purchase/v1/claims/5140392330/detail: This functionality is not available for Claims 1.0"` (`api_devolucoes_sync.json`);
  - `"JNAKAO MAQUINAS DEAL P-MLB18377236: ML 500 em /seller-promotions/promotions/P-MLB18377236/items?promotion_type=DEAL&app_version=v2&limit=50"` (`api_promocoes.json`);
  - o botão "Atualizar agora" da MC mostra `"Buscando no Mercado Livre…"` e chama `POST /api/sync/pedidos`.
- **Base própria de pedidos ML:** `GET /api/sync/pedidos` → `base: { pedidos: 30000, de: "2025-12-30", ate: hoje, nfs: 26921 }`, `ultimo: { pedidos, envios, nfs }`. Ou seja, o sync traz **pedido + envio (shipment) + nota fiscal** juntos.
- **Jobs automáticos citados nas telas:** pedidos (o "Atualizar" é manual, mas a MC recarrega a cada 60 s), clientes "toda madrugada", devoluções "a cada 30 minutos", Mercado Pago "a liberar" "a cada 30 minutos", Ads "a cada 3 horas", Fiscal IA "todo dia de manhã".
- **IA externa: Anthropic (Claude).** Texto da tela Fiscal: `"Desligada: falta colocar a chave da Anthropic no servidor. Depois disso a IA revisa as notas todo dia de manhã, pesquisando a legislação vigente."` e `"A IA vê um resumo das notas (sem dados de comprador) e pesquisa a legislação na internet."`; confirmação: `"Cada análise tem custo (alguns reais)"`. A DRE também tem IA prevista e desligada (`"falta a chave da IA no servidor"`). Em `api_fiscal_ia.json`: `"configurado": false`, ou seja, **a IA ainda não está ligada em produção**.
- **Precificadora** (`preco.js`, "usada pela MC Vendas no navegador e pelos testes no servidor"):
  - `premissas(venda)`: preço = base/qtd, custo = custo_total/qtd, frete = frete/qtd, tar% = comissão/base, imp% = imposto/base. Devolve null se faltar lucro, custo, base ou quantidade.
  - `precoPara(p, meta)`: `sobra = 1 − tar% − imp% − meta%`; se `sobra ≤ 0,01` → "não fecha"; senão `preço = ceil(((custo + frete) / sobra) × 100) / 100` (arredonda para cima, nunca fica abaixo da meta).
  - `conta(p, preço)`: `MC = preço − custo − preço×tar% − frete − preço×imp%`; `MC% = MC / preço`.

---

## 2. Mapa de menus → telas

| Grupo do menu | Rota | Título | Permissão (`pode.*`) | Capturada? |
|---|---|---|---|---|
| Vendas | `/mc` | MC Vendas | `mc` | sim |
| Vendas | `/mc-mensal` | MC Mensal | `mc` | sim |
| Vendas | `/rentabilidade` | Rentabilidade | `rentabilidade` | sim |
| Vendas | `/custos` | Custos | `custos` (+`custos_editar`) | sim |
| Vendas | `/promocoes` | Promoções | `promocoes` (+`promocoes_editar`) | sim |
| Vendas | `/concorrencia` | Concorrência | `concorrencia` | **não** (só aparece no menu) |
| Vendas | `/clientes` | Clientes Marketplace | `clientes` (+`clientes_editar`) | sim |
| Fiscal | `/fiscal` | Robô Tributário | `fiscal` (+`fiscal_conferir`) | sim |
| Fiscal | `/dre` | DRE | `dre` (+`dre_editar`) | sim |
| Financeiro | `/fluxo` | Fluxo de Caixa | `fluxo` (+`fluxo_editar`) | sim |
| Logística | `/devolucoes` | Devoluções | `devolucoes` (+`devolucoes_editar`) | sim |
| Logística | `/expedicao` | Expedição (+ `/expedicao/tv`, painel da TV) | `expedicao` (+`expedicao_editar`) | sim (TV não) |
| Marketing | `/ads` | Ads | `ads` | sim |
| Marketing | `/materiais` | Materiais | `materiais` (+`materiais_editar`) | sim |
| RH | `/rh` | Colaboradores | `rh` (+`rh_editar`, `rh_salario`) | sim |
| Admin | `/contratos` | Contratos | `contratos` (+`contratos_editar`) | sim |
| Admin | `/documentos` | Documentos | `documentos` (+`documentos_editar`) | sim |
| Engrenagem | `/` | Contas (ML) | `contas`, `contas_gerenciar` | não |
| Engrenagem | `/usuarios`, `/acessos` | Usuários, Histórico de Acessos | `usuario.admin` | não |
| Engrenagem | `/cofre` | Cofre | `cofre` (+`cofre_editar`) | sim |
| Engrenagem | `/senha` | Minha senha | todos | sim |

Permissões soltas sem tela própria: `margem` (provavelmente libera colunas de custo/margem), `sincronizar` (botões "Atualizar agora"/"Ler agora"). O padrão dele é `tela` + `tela_editar` (+ casos especiais `rh_salario`, `fiscal_conferir`), parecido com o nosso `requirePermissao(rota, 'podeVisualizar'|'podeEditar')`.

---

## 3. Tela a tela

Convenção dos campos de venda (mesmo objeto em `/api/mc/aovivo` `vendas[]` e `/api/rentabilidade` `linhas[]`): `pedido, data, conta_id, conta, pack, item_id, titulo, sku, quantidade, preco_unit, uf, logistica (fulfillment|...), modalidade (FULL|FLEX|...), nf_numero, estoque, marca, base, comissao, frete, liquido, custo_unit, custo_total, tem_nf, icms(+_pct), difal(+_pct), pis_cofins(+_pct), imposto(+_pct), rebate, lucro, margem_pct`.

Fórmula da MC que o backend dele aplica (deduzida dos totais de `api_rentabilidade.json` e de `preco.js`):

```
liquido = base − comissao − frete                         (36.619,34 = 47.227,54 − 6.261,83 − 4.346,37)
imposto = icms + difal + pis_cofins                       (10.190,38 = 4.007,11 + 2.589,52 + 3.593,75), da NF de saída (XML)
lucro   = liquido − custo_total − imposto (+ rebate)      (null se faltar custo, NF ou frete)
margem% = lucro / base ; nos totais: Σ lucro / Σ base das linhas com lucro (base_com_lucro)
cobertura% = base_mc / vendas
```
O texto da tela confirma: `"O lucro é a margem de contribuição antes de anúncios, devoluções, armazenagem e despesas fixas."`.

### 3.1. MC Vendas (`/mc`)

- **Objetivo:** margem de contribuição em tempo quase real das vendas do ML, venda a venda, com previsão do mês.
- **Abas:** "Ao vivo" e "Ranking". Modo `?tela=cheia` para TV.
- **Filtros (Ao vivo):** chips Hoje / Ontem / 7 / 15 / 30 dias; De/Até livres; Loja (conta ML); Forma de envio (filtra no navegador: FULL, FLEX, coleta…); busca por SKU/produto/MLB/pedido; chips de faixa de MC `<0`, `0 a 10`, `10 a 15`, `15 a 20`, `20 a 25`, `≥25`, `sem MC`. Recarrega sozinha a cada 60 s.
- **Painéis:**
  - **Previsão de vendas do mês:** `previsão = realizado + média diária dos dias fechados × dias que faltam`. Começa no 2º dia do mês. `amostra_pequena` avisa instabilidade. Cards: Vendas previstas vs mês anterior fechado, MC prevista vs mês anterior, % MC do mês até agora (variação em p.p.), Mesmo período (dia 1 a N de cada mês: `mes_anterior_ate_o_dia`), SKUs vendidos. Aviso se o mês anterior tem menos de 28 dias com venda na base.
  - **Vendas aprovadas e MC:** vendas, pedidos, unidades, canceladas (qtde e R$), MC R$ e %, cobertura ("MC apurada em X% das vendas (as demais estão sem custo, sem nota ou sem frete)").
  - **Custo, imposto e frete:** custo do produto (% sobre base_mc), tarifa ML (% sobre vendas), frete do vendedor, ICMS, DIFAL, PIS/COFINS, imposto total (NF).
  - **Contra o dia anterior até a mesma hora** (`ontem_mesmo_horario`, `corte_minutos`) e o dia anterior inteiro; para períodos de N dias, os N dias anteriores.
  - **Faturamento do mês**, **Por loja**, **Por forma de envio**, **Top 5 produtos do dia**, **Mais vendidos nos últimos 30 dias** (com estoque do anúncio; janela "Ver mais" com filtro "Só sem estoque").
- **Tabela Venda a venda:** Hora/Data, Loja, Pedido (link para `mercadolivre.com.br/vendas/<pack|pedido>/detalhe`), Produto (SKU + MLB com link + título), **Preço p/ 5%** (botão que abre a calculadora), Qtd, Estq ("Estoque disponível hoje no anúncio do Mercado Livre"), Envio, UF, NF, Valor, Custo, Tarifa, Frete, ICMS, %, DIFAL, %, PIS/COF, %, MC R$, MC %.
  - Classe do botão: `ruim` se MC < 0, `fraca` se < 5%, `ok` se ≥ 5% ("já acima de 5%").
- **Calculadora de preço (diálogo):** metas 5/8/10/15/20%; "Margem que eu quero" ↔ "Preço de venda" (calcula um pelo outro); ajuste de custo, tarifa %, frete, imposto %; compara "como foi vendido" × "simulação"; "Copiar preço". Texto: `"O app só calcula. A troca do preço no anúncio continua sendo feita por você no Mercado Livre."`.
- **Ranking:** De/Até, Loja, Agrupar por SKU ou Anúncio (MLB), busca; visões Consolidado / Maior margem % / Maior margem R$ / Mais faturam / Mais unidades. Colunas: #, ABC, SKU/Anúncio, Produto, Unid., Pedidos, Vendas, Custo, Tarifa, Frete, Imposto (NF) (com "(n s/ NF)"), MC R$, MC %. **Curva ABC pela MC em R$: A até 80%, B até 95%, C o restante** (igual à nossa).
- **Ações que escrevem:** `POST /api/sync/pedidos {dias: 1}` + polling de `GET /api/sync/pedidos` a cada 3 s.
- **Endpoints:** `GET /api/mc/aovivo?dia=AAAA-MM-DD[&de=][&conta=]`; `GET /api/mc/top30[?conta=]` (de/ate = 30 dias, itens com unidades, vendas, estoque); `GET /api/mc/ranking?de&ate&grupo=sku|anuncio[&conta]`; `GET/POST /api/sync/pedidos`; `GET /api/ml/contas`; `GET /api/eu`.
- **Origem dos dados (deduzida):**
  - pedidos, itens, tarifa (`comissao`), frete, modalidade, pack, estoque do anúncio: **API do ML direta** (sync próprio de orders + shipments + items; `logistica: "fulfillment"`, `substatus`, link do pedido);
  - impostos: **XML da NF-e de saída**: `"Imposto = valores da nota fiscal de saída de cada venda (XML). Nada é estimado."` e `"N linha(s) ainda sem nota fiscal lida"`. O XML vem pelo mesmo sync dos pedidos (contador `nfs` junto de `pedidos` e `envios`). Como ele não tem acesso à SysEmp, a fonte mais provável é a **API de documentos fiscais do ML** (a NF que o faturador anexa ao pedido/pack). Isso é hipótese: o endpoint não aparece;
  - custo: **tabela própria de custos** (tela Custos), casada por SKU do anúncio (`"Cadastre o SKU exatamente como está no anúncio do Mercado Livre."`).
- **Permissão:** `mc`.

### 3.2. MC Mensal (`/mc-mensal`)

- **Objetivo:** evolução mensal de vendas e MC da empresa e por marca.
- **Filtros:** Loja; Período 12/6/3 meses; Marca (recorta cards, gráfico e tabela); busca de marca; métrica da tabela por marca (Vendas, MC R$, MC %).
- **Cards:** vendas do mês atual até o dia N vs mês anterior até o dia N (`ate_o_dia`); MC R$; MC % (variação em p.p.); pedidos; mês anterior fechado.
- **Gráfico** de colunas vendas × MC (vermelha se negativa) com MC % embaixo; mês corrente com `*`.
- **Tabela mês a mês:** Mês, Pedidos, Vendas, Var., MC R$, Var., MC %, Var. p.p., Ticket, SKUs, Cobertura ("Quanto das vendas tem custo, frete e nota lida e por isso entrou na MC"). O mês em andamento compara com o anterior **até o mesmo dia**.
- **Tabela por marca:** marca × meses + Total + % das vendas; clicar na marca a seleciona no mês a mês.
- **Escreve:** nada. Exporta CSV.
- **Endpoint:** `GET /api/mc/mensal?meses=12[&conta=]` → `{ hoje, de, meses_pedidos, historico_desde, meses[{mes, em_andamento, dias_com_venda, vendas, mc, mc_pct, base_mc, cobertura_pct, pedidos, unidades, skus, ticket, ate_o_dia{...}}], marcas[{marca, ..., por_mes{AAAA-MM:{..., ate_o_dia}}}] }`.
- **Origem:** a mesma base de pedidos ML + NF + custos. `historico_desde: 2025-12-30` = começo da base dele.
- **Ponto a validar:** a amostra mostra **MC negativa em todos os meses de 2026** (jan −10,8%, MAKITA −8% a −16%), enquanto o "Ao vivo" de nov/dez dá +0,6% a +7%. Pode ser custo atual aplicado ao histórico ou NF ausente; vale entender antes de copiar a regra.
- **Permissão:** `mc`.

### 3.3. Rentabilidade (`/rentabilidade`)

- **Objetivo:** a mesma conta da MC, pedido a pedido, paginada (100/página) e ordenável, com a aba antiga de custos.
- **Filtros:** De/Até (padrão últimos 7 dias), Loja, Mostrar (todas / margem negativa / margem < 10% / sem lucro calculado), busca SKU/título/pedido.
- **Cards:** Valor da mercadoria (linhas, unidades); Comissão (%); Frete do vendedor (%); Custo líquido; ICMS (%); DIFAL (%); PIS/COFINS (%); Lucro dos pedidos (margem).
- **Avisos:** `sem_lucro` = sem custo + sem NF + sem frete; texto da NF/XML e "antes de anúncios, devoluções, armazenagem e despesas fixas".
- **Colunas:** Data, Pedido, Loja, SKU/Produto, Qtd, Valor, Comissão, Frete, Líquido, Custo un., Custo, Estoque, Envio, UF, NF, ICMS/%, DIFAL/%, PIS/COF/%, Imposto/%, **Rebate**, Lucro, Margem.
- **Aba Custos por SKU (legada):** importar texto `SKU;custo líquido` (`"já descontado dos créditos de entrada (ICMS e PIS/COFINS da compra) e com o IPI somado quando houver"`), lista "SKUs vendidos sem custo (últimos 92 dias)" com CSV pronto para preencher, lista de custos cadastrados.
- **Escreve:** `POST /api/sync/pedidos {dias}` (dias = de "De" até hoje, máximo 92); `POST /api/custos/importar {texto}`.
- **Endpoints:** `GET /api/rentabilidade?de&ate[&conta]` → `{ linhas[], totais{...}, avisos{sem_custo, sem_frete, sem_nf, sem_lucro} }`; `GET /api/custos?busca=`; `GET /api/custos/faltando`.
- **Origem:** ML direto + XML + tabela de custos (colagem de planilha).
- **Permissão:** `rentabilidade` (custos: `custos`/`custos_editar`).

### 3.4. Custos (`/custos`)

- **Objetivo:** cadastro do custo líquido por SKU, "usado no cálculo da margem em todo o app", com histórico de quem trocou.
- **Abas:** Tabela de custos; Histórico de alterações; Importar vários (só quem edita).
- **Filtros:** busca (SKU, produto, marca, código de barras), Marca (com contagem de SKUs), Mostrar (todos / só sem custo / só alterados). Paginação de 100.
- **Resumo:** SKUs cadastrados (22.612), com custo (22.469), sem custo, total no filtro.
- **Colunas:** SKU, Marca, Produto, Custo líquido, Custo anterior, Última alteração (ou "carga inicial DD/MM/AAAA"), Quem alterou (nº de trocas), botão Alterar/Histórico.
- **Diálogo:** custo atual, novo custo, motivo opcional ("nota de compra nova, reajuste do fornecedor"), histórico do SKU; "Novo SKU" (SKU igual ao do anúncio).
- **Histórico:** De/Até, busca, colunas Quando, SKU, Produto, De, Para, Variação %, Quem alterou, Por onde (`origem`: `tela` = "Tela de Custos"; nulo = "Suporte"), Motivo.
- **Escreve:** `PUT /api/custos/sku {sku, custo, motivo}` (responde `mudou`); `POST /api/custos/importar {texto}` (responde `gravados`, `alterados`).
- **Endpoints:** `GET /api/custos/tabela?busca&marca&filtro=sem|alterados&pagina[&tudo=1]`; `GET /api/custos/historico?sku=` ou `?de&ate&busca`; `GET /api/custos/marcas`.
- **Origem:** **planilha de custos carregada uma vez** (carga inicial em 05/12/2026, com `cod_barra`, `marca`, `produto`: cara de exportação de cadastro do ERP) e depois **lançamento manual** pela tela ou colagem. `api_custos_historico.json` mostra troca feita por um usuário pela tela ("edmilson", "Tela de Custos").
- **Permissão:** `custos` / `custos_editar`.

### 3.5. Promoções (`/promocoes`)

- **Objetivo:** dizer, para cada anúncio candidato ou participante de promoção do ML, se ele entraria pela margem mínima. **Modo simulação:** `"O app só lê do Mercado Livre e mostra o que entraria ou não pela margem. Ele não entra em promoção, não cria desconto e não muda preço."`.
- **Filtros:** Loja; Margem mínima (MC %, padrão 5); "Contar a parte que o ML paga" (`com_rebate`); Tipo de promoção; busca; clique numa promoção filtra os anúncios dela; cards clicáveis filtram por decisão.
- **Cards (decisões):** Tudo, Entrariam, Não entrariam, Ativas abaixo da margem, Ativas ok, Sem custo, Sem SKU, Manuais ("oferta do dia, relâmpago e outras"). Também existem `ativa_sem_base`, `sem_preco`, `fora`.
- **Tabela de promoções:** Loja, Promoção, Tipo (ex. SMART "Campanha com ajuda do ML", DEAL…; `categoria` auto/manual), Termina, Anúncios, Entrariam, Não entrariam, Ativos ok, Ativos abaixo, Sem custo.
- **Tabela de anúncios:** Loja, Promoção, Anúncio, Preço cheio, Preço promo, Desc. %, ML paga (`meli_pct`), Custo, MC R$, MC %, MC c/ ML %, Situação (com `motivo`, ex. "Passa na trava de margem."). `origem_base = "media"` ("≈"): `"Tarifa, frete e imposto pela média da empresa: anúncio sem venda com nota nos últimos 60 dias"`; caso contrário, usa as premissas das vendas recentes do próprio anúncio.
- **Escreve:** `PUT /api/promocoes/config {margem_min, com_rebate}`; `POST /api/promocoes/varrer` (lê tudo do ML; varredura de exemplo: 52 promoções, 8.930 linhas, ~3 min).
- **Endpoint:** `GET /api/promocoes[?conta&decisao&promo&tipo&busca]` (devolve até 500 itens, `total_filtrado`).
- **Origem:** **API Seller Promotions do ML** (`/seller-promotions/promotions/{id}/items?promotion_type=DEAL&app_version=v2`), + custos + premissas das vendas com NF.
- **Permissão:** `promocoes` / `promocoes_editar`.

### 3.6. Clientes Marketplace (`/clientes`)

- **Objetivo:** recompra, para contato comercial com quem compra repetidamente (PF e PJ).
- **Filtros:** 3/6/12 meses ou De/Até; mínimo de recompras (2+, 3+, 5+, Todos); Loja; só CNPJ; só com e-mail; só com telefone; produto (SKU/descrição, recalcula no servidor); busca de cliente.
- **Cards:** Compradores no período (limite de 3.000 maiores), Compraram de novo (% dos compradores), Receita dos recorrentes (% do total), Empresas (CNPJ) "identificadas pela nota fiscal", Com telefone ou e-mail, Neste filtro.
- **Colunas:** Cliente (nome, apelido ML, selo CNPJ), Empresa (razão, CNPJ, cidade), Telefone(s), E-mail (+ fonte do contato), Cidade/UF, Loja, Recompras (= **dias distintos de compra**), Pedidos, Unidades, Produtos, Total, Ticket, Primeira, Última, "ver compras".
- **Diálogo:** todas as compras do cliente (data, loja, venda com link, SKU, produto com link, qtd, valor, status) + formulário de contato manual (telefone, e-mail, anotações).
- **Escreve:** `PUT /api/clientes/{id}/contato {telefone, email, obs}`; `POST /api/clientes/atualizar`.
- **Endpoints:** `GET /api/clientes?meses[&de&ate][&conta][&produto]` → `{ clientes[...], cobertura{desde, pedidos, compradores}, pode_editar, sync{...} }`; `GET /api/clientes/{id}[?conta]` → `{ compras[] }`.
- **Origem:** comprador dos **pedidos do ML** (`id` = buyer id do ML, `apelido` = nickname) + **NF** para nome/CNPJ/cidade (`"identificadas pela nota fiscal"`) + **cadastro público da Receita** para telefone/e-mail de CNPJ (`"vêm do cadastro público da Receita e podem estar desatualizados"`, `contato_fonte: "cadastro do CNPJ"`: alguma API pública de CNPJ, não identificada) + **lançamento manual** (`tel_manual`, `email_manual`, `obs`). `"O Mercado Livre não entrega telefone nem e-mail do comprador."`
- **Risco:** dados pessoais de ~26 mil compradores PF (nome, cidade, histórico de compras), com exportação CSV livre. Ver seção 5.
- **Permissão:** `clientes` / `clientes_editar`.

### 3.7. Robô Tributário (`/fiscal`)

- **Objetivo:** `"O robô lê o XML de cada nota fiscal de saída e mostra só o que saiu diferente das regras. Período pela data de emissão da nota."`
- **Filtros:** De/Até (padrão 35 dias), Loja, Situação (em aberto / conferidos / todos), clique na regra.
- **Cards:** Notas analisadas (itens), Alertas em aberto (% dos itens), **Vendas sem ICMS destacado** (R$, "N itens saíram como isentos"), **Alíquota interestadual** ("X de Y itens tributados para fora de SP na regra").
- **Regras:** vêm do backend (`regras[{id, nome, curto, nivel, alertas, conferidos, ja_conferidos}]`). Ids visíveis no código: `origem` e `ncm` (contadas por **produto**), as demais por item; a de DIFAL `"usa uma tabela de alíquotas internas por estado que ainda precisa ser validada pelo contador"`. A tabela em uso está em `api_fiscal_ia.json` (`tabela_em_uso`, AC…TO).
- **Colunas dos alertas:** Regra, NF (ou "N notas"), Loja, Data, Envio, UF, Produto, NCM, CFOP, Orig. (0 nacional, 1/2/3/8 importado, 6/7 importado sem similar…), CST, Valor, Na nota, Esperado, Diferença R$ ("negativo = ICMS que deixou de ser destacado; positivo = destacado a mais"), botão Conferido/Reabrir.
- **Análise diária por IA (Anthropic):** resumo, achados (`gravidade` alta/média/baixa, título, explicação, o que fazer, itens afetados, notas de exemplo, confiança, fonte com link), mudanças de legislação, e uma **tabela de alíquota interna por UF levantada pela IA**, comparada com a em uso; o admin pode "Usar a tabela da IA na regra do DIFAL" ("Fica registrado quem aplicou").
- **Escreve:** `POST /api/fiscal/conferir {regra, chave, conferido}`; `POST /api/fiscal/ia/rodar` (só admin, com confirmação de custo); `POST /api/fiscal/ia/aplicar-tabela` (só admin).
- **Endpoints:** `GET /api/fiscal/erros?de&ate[&conta]` → `{ resumo{notas, itens, alertas, sem_icms_valor, sem_icms_itens, interestadual_ok, interestadual_total}, regras[], alertas[{regra, chave, nf, notas, loja, data, modalidade, uf, pedido, sku, produto, ncm, cfop, orig, cst, valor, na_nota, esperado, diferenca, detalhe, conferido}] }`; `GET /api/fiscal/ia` → `{ configurado, rodando, etapa, ultima{criado_em, status, erro, periodo_de, periodo_ate, resultado{...}}, tabela_em_uso, admin }`.
- **Origem:** XML das NF de saída (o mesmo do sync de pedidos) + regras fixas + IA externa (Anthropic, com busca na web).
- **Permissão:** `fiscal` / `fiscal_conferir`; IA só `admin`.

### 3.8. DRE (`/dre`)

- **Objetivo:** guardar a DRE mensal da contabilidade, comparar meses e auditar.
- **Abas:** Visão geral; Comparativo mês a mês; Auditoria; Arquivos enviados.
- **Visão geral:** cards de receita líquida, lucro bruto, resultado operacional, lucro líquido (margem sobre a base), acumulado, auditoria (críticos/alertas); gráfico receita líquida × lucro líquido (12 meses); "Relatório geral" em texto **calculado sem IA** (variação primeiro→último mês, o item que mais pesou entre custo/despesas/deduções, melhor e pior mês).
- **Comparativo:** blocos fixos Receita bruta, (−) Impostos e devoluções, Receita líquida, (−) Custo da mercadoria, Lucro bruto, (−) Despesas operacionais, Resultado operacional, (±) Resultado financeiro, (−) IR e CSLL, Lucro líquido; % sobre a receita líquida; "Detalhar contas"; linha **"Vendas no Mercado Livre (app)"** para cruzar; acumulado e último × primeiro.
- **Auditoria:** (1) refaz as somas de cada DRE; (2) receita bruta × vendas pagas no ML do mês; (3) variação de 30% ou mais mês contra mês, queda de margem, prejuízo; (4) IA (desligada). Achados crítico/alerta com "o que fazer"; "conferido" com anotação.
- **Envio:** mês + arquivo **PDF, XLSX, CSV ou texto colado** (até 12 MB, base64) → o servidor lê as linhas → o usuário confere/corrige a classificação ("O que é" = 11 tipos: receita_bruta, deducao, receita_liquida, custo, lucro_bruto, despesa, resultado_operacional, financeiro, imposto_lucro, lucro_liquido…) com conferência de somas ao vivo → grava. Reenviar substitui e guarda versão.
- **Escreve:** `POST /api/dre/arquivo/ler {nome, base64}` ou `{texto}`; `PUT /api/dre/arquivo/{AAAA-MM} {linhas, nome, base64}`; `POST /api/dre/conferir {chave, nota}` / `{chave, reabrir:true}`.
- **Endpoints:** `GET /api/dre` → `{ meses[{mes, nome, linhas[{conta, valor, tipo}], resumo{v{...}, base, deducoes, custo, despesas, financeiro, imposto_lucro}, vendas_app, arquivo_nome, tem_arquivo, enviado_em, enviado_por}], achados[], conferencias_ok, tipos[], totais[], pode_editar, ia{ligada} }`; `GET /api/dre/arquivo/{mes}` (baixa o original). Na amostra, **nenhum mês enviado ainda** (`meses: []`).
- **Origem:** upload/colagem do arquivo da contabilidade (lançamento manual); cruzamento com a base de pedidos ML; IA prevista.
- **Permissão:** `dre` / `dre_editar`.

### 3.9. Fluxo de Caixa (`/fluxo`)

- **Objetivo:** projeção diária do caixa (15/30/60/90 dias), com ou sem previsão de vendas.
- **Cards:** Disponível hoje (soma dos saldos informados à mão), **A receber do Mercado Livre** ("valor real · N pagamentos"), Previsão de novas vendas ("líquido, média das últimas 4 semanas"), Contas a pagar, Menor saldo do período, Saldo ao final. Alerta "o caixa fica negativo em DD/MM", com as maiores saídas até lá.
- **Gráfico dia a dia:** a receber ML (vendas já feitas), previsão de novas vendas, outras entradas, contas a pagar, linha de saldo.
- **Tabelas:** mês corrente dia a dia (só dias com movimento, com lupa de detalhe), 12 meses seguintes somados, resumo por semana, contas a pagar e outras entradas (vencida, "caixa negativo", paga, mensal), **"De onde vem o dinheiro"** (6 fontes: Mercado Pago por conta ML com "a liberar" automático; bancos "em breve"; saldo disponível informado à mão).
- **Regras escritas na tela:**
  - `"O que está a liberar no Mercado Pago vem sozinho do Mercado Livre, a cada 30 minutos."`
  - `"As entradas das vendas já feitas são reais: o Mercado Livre informa, pagamento por pagamento, o valor líquido e o dia em que o dinheiro é liberado… Venda ainda não entregue aparece com a data máxima e adianta quando o cliente recebe."` Fora da conta: pagamentos em mediação.
  - Previsão de vendas novas = média das últimas 4 semanas, liberada `prazo` dias depois (padrão 10; existe "prazo médio real").
  - Sem a integração real: estimativa = líquido de cada dia de venda + prazo.
  - Meses seguintes: só contas lançadas (fixas com "Repetir todo mês").
- **Escreve:** `POST /api/fluxo/lancamentos` / `PUT /api/fluxo/lancamentos/{id}` (tipo pagar/receber, categoria (8: "Fornecedores"…), descrição, valor, vencimento, obs, repetir 1/3/6/12/24); `POST /api/fluxo/lancamentos/{id}/pagar|reabrir|cancelar`; `PUT /api/fluxo/fontes/{id} {saldo}`; `PUT /api/fluxo/config {prazo}`.
- **Endpoint:** `GET /api/fluxo?dias=30&previsao=1` → `{ real{ativo, total, pagamentos, por_conta, atualizado, mediacao, mediacao_valor, pedidos_sem_leitura}, hoje, dias, com_previsao, config{prazo, prazo_real}, longa[], saldo, media_dia[7], projecao[{dia, ent, prev, rec, sai, saldo}], fontes[], lancamentos[], categorias[], pode_editar }`.
- **Origem:** **API do ML/Mercado Pago** (pagamentos com valor líquido e data de liberação: `money_release_date`/status `in_mediation`) + **lançamento manual** de contas e saldos. Não lê banco nem ERP (bancos "em breve").
- **Permissão:** `fluxo` / `fluxo_editar`.

### 3.10. Devoluções (`/devolucoes`)

- **Objetivo:** acompanhar reclamações e devoluções do ML e o controle interno de recebimento, avaria e chamado de ressarcimento.
- **Filtros:** Abertas de/até (padrão 30 dias), Loja, Destino (nosso endereço / depósito do ML Full), busca (SKU, produto, pedido, rastreio, motivo); chips: Pendentes, Chegou: conferir, A caminho, Aguardando postagem, Com problema, Chamados abertos, Devolvido ao Full, Recebido OK, Reclamações (sem devolução), Perda de mercadoria, Frete reverso pago, Todas.
- **Cards:** Chegou: conferir (R$), A caminho, Aguardando postagem, Com problema sem chamado, Chamados abertos (R$ em disputa), **Perda de mercadoria** (= condição ≠ ok ou revisão do ML unsaleable/discard, e chamado não ganho; pelo custo se todos têm custo, senão pelo valor de venda), **Frete reverso pago** (soma e média), **Taxa de devolução** (= devoluções abertas no período ÷ `pedidos_periodo`), Valor devolvido (ressarcido em chamados).
- **Gráficos:** motivos (top 8) e produtos mais devolvidos.
- **Colunas:** Aberta, Loja, Pedido, Produto, Qtd, Valor, Custo, Situação (+ revisão do ML), Destino, Motivo, O que o ML diz (+ prazo), Rastreio, Recebido, Condição, Chamado, Abrir.
- **Ficha:** dados do ML (motivo do comprador, problema, tipo returns/mediations, etapa dispute, prazo e de quem é a ação, resolução, destino e cidade, rastreio, postada, entregue, dinheiro retido/reembolsado/liberado, revisão do ML, frete ida, **frete da volta (tabela do ML)**) + **controle interno** (recebido, data, condição (ok, avariado, usado, faltando peça, produto diferente, embalagem vazia), destino do produto (estoque, assistência, fornecedor, descarte), chamado aberto no ML, nº, status (aberto, em análise, ganho, perdido), valor ressarcido, observações; "Último registro: quem em quando").
- **Escreve:** `PUT /api/devolucoes/{claim}/controle {...}`; `POST /api/devolucoes/atualizar`.
- **Endpoints:** `GET /api/devolucoes?de&ate[&conta]` (400 sem as datas) → `{ linhas[], pedidos_periodo, pode_editar }`; `GET /api/devolucoes/sync`.
- **Origem:** **API post-purchase do ML** (claims, returns, reviews; o erro `"/post-purchase/v1/claims/{id}/detail … not available for Claims 1.0"` comprova) + custos + **lançamento manual** do controle.
- **Permissão:** `devolucoes` / `devolucoes_editar`.

### 3.11. Expedição (`/expedicao` e `/expedicao/tv`)

- **Objetivo:** quadro operacional do dia para Coleta e Flex (Full não aparece): separar → finalizar, pendências, atraso, painel de TV com contagem regressiva.
- **Leitor de código de barras:** `"Cada leitura da etiqueta avança o pedido uma etapa: a primeira marca Separado, a segunda marca Finalizado."` (campo aceita o nº do envio).
- **Cards:** Para despachar hoje (coleta/Flex/unidades), A separar, Separados, Finalizados (já coletados pelo ML), Pendências, Atrasados ("prazo do ML já venceu"), Próximos dias.
- **Filtros:** etapa (Em aberto, A separar, Separados, Pendências, Finalizados, Todos), modo (Coleta, Flex), Loja. Recarrega a cada 30 s.
- **Cartão do envio:** nº do envio, FLEX/COLETA, itens (qtd × SKU · título), loja, venda, etapa, etiqueta impressa, prazo, quem separou/finalizou e a que horas, alertas, botões Marcar separado / Finalizar / Pendência / Pendência resolvida / Desfazer.
- **Pendência:** motivo (sem estoque na prateleira, avaria, sem NF, sem etiqueta, endereço, outro) + obs.
- **Histórico por período:** envios por data da venda, quem separou/finalizou, no prazo/atrasado/sem despacho, cancelados.
- **Escreve:** `POST /api/expedicao/ler {codigo}`; `POST /api/expedicao/{envio}/etapa {acao: separar|finalizar|pendencia|resolver|voltar, motivo, obs}`; `POST /api/expedicao/atualizar`; `PUT /api/expedicao/config {coleta, flex}` (só admin; horários padrão 14:00 e 15:30).
- **Endpoints:** `GET /api/expedicao[?conta]` → `{ agora, config, modos{coleta, flex}, envios[{envio_id, pedido_id, loja, conta_id, modo, etapa, hoje, atrasado, dias_atraso, alertas, itens, unidades, prazo, substatus, etiqueta_impressa, separado_em/por, finalizado_em/por, pendencia(_obs/_por), despachado_em}], atencao, proximos, prateleira, resumo{..., ontem{despachados, no_prazo}}, pessoas, sync }`; `GET /api/expedicao/historico?de&ate[&conta]`.
- **Origem:** **API de shipments do ML** (`substatus: "out_for_delivery"`, prazo, etiqueta impressa, `despachado_em`) + **lançamento operacional** (separado/finalizado/pendência por usuário).
- **Permissão:** `expedicao` / `expedicao_editar`; horários só `admin`.

### 3.12. Ads (`/ads`)

- **Objetivo:** onde o Mercado Ads gasta dinheiro sem retorno, com sugestão por anúncio. `"O app não liga nem desliga anúncio: as sugestões são para você aplicar no painel do Mercado Ads."`
- **Filtros:** janela 7/15/30 dias, Loja, Campanha, busca; chips de veredito (Precisa de ação, Desligar, Dá prejuízo, Reduzir lance, Rever anúncio, Escalar, OK, Todos com gasto, Todos).
- **Cards:** Investido (vs período anterior), Receita por ads (unidades, **participação** % nas vendas totais), **ACOS** (ROAS; vermelho acima de 15%: `piso: 15`), **Perda estimada** (% do investido), Gasto sem nenhuma venda, Anúncios com gasto / ativos.
- **Gráfico diário:** investido; vermelho se ACOS do dia > 30%.
- **Campanhas:** nome, loja, status, orçamento/dia, ACOS alvo, estratégia (PROFITABILITY…), investido, receita, ACOS (vermelho se > 2× o alvo), ROAS, unidades, cliques, anúncios, avaliação.
- **Anúncios:** veredito, produto, loja, campanha, investido, receita (direta/indireta), ACOS, ROAS, unidades, cliques, CPC, conversão, impressões, CTR, **vendas totais** (`vendas_app`, ads ou não), **margem** (MC % antes do ads), estoque, perda estimada, motivo.
- **Regras (textos):** `ACOS = investido ÷ receita do anúncio`; `ROAS = receita ÷ investido`; `TACOS` = investido ÷ vendas totais; `teto_pct` = o que sobra depois de tarifa, frete e imposto (usado quando não há custo); **perda estimada = gasto que não vendeu nada, ou a parte do gasto que passou da margem do produto**; veredito "prejuizo" quando ACOS > margem (ex.: `"ACOS de 78,4% acima da margem de -2,7%: cada venda pelo anúncio dá prejuízo."`).
- **Escreve:** `POST /api/ads/atualizar`.
- **Endpoint:** `GET /api/ads?janela=30[&conta]` → `{ janela, de, ate, piso, resumo{...}, anterior{...}, campanhas[], anuncios[], diario[], sync }`.
- **Origem:** **API do Mercado Ads (Product Ads) do ML** (`"Última atualização com o Mercado Ads"`, `"JNAKAO MAQUINAS: 4 campanhas, 72 anúncios"`) + base de pedidos (vendas totais) + custos/NF (margem).
- **Permissão:** `ads`.

### 3.13. Materiais (`/materiais`)

- **Objetivo:** catálogo de links de nuvem (logos, vídeos, fotos, artes) por categoria (7, ex. "Logos").
- **Campos:** nome, categoria (lista ou nova), link (URL), descrição, arquivado; "Atualizado por X em DD/MM".
- **Escreve:** `POST /api/materiais`, `PUT /api/materiais/{id}`.
- **Endpoint:** `GET /api/materiais` (vazio na amostra).
- **Origem:** lançamento manual.
- **Permissão:** `materiais` / `materiais_editar`.

### 3.14. Colaboradores, Contratos, Documentos e Cofre

Descritos só pela estrutura na seção 5 (dados sensíveis).

### 3.15. Concorrência (`/concorrencia`)

Está no menu (permissão `concorrencia`), mas a página não foi capturada. Nada se pode afirmar sobre ela. Vale pedir a captura.

---

## 4. Comparação com o nosso portal

### 4.1. O que temos hoje (relevante)

| Fonte nossa | O que tem | Observação |
|---|---|---|
| `etl_fatcom` | item de NF de saída (SysEmp + KPL): `vt_merc`, ICMS (`vt_icms`, `aliq_icms`), PIS/COFINS, DIFAL (`vt_icms_difal`), `vt_fecp`, `vt_tx_fatur` (tarifa), `vt_add_frete`, `vt_rebate` (**gravado sempre 0** em `services/etl/fatcom.ts`), `uf`, `ncm`, `cfop`, `cst`, `marca`, `canal`, `cd_clifor`/`dc_clifor` | ETL de hora em hora; só o que virou NF |
| `estoque_custo_fechamento` | custo **líquido de créditos** por produto/mês (`vu_custo`) | fechamento mensal contábil |
| `compras_custo_ultima_entrada` | custo da última NF de entrada (ICMS, PIS, COFINS, IPI, ST da compra) | módulo Compras |
| `sysemp_nota_fiscal` / `_item` | `marketplace_pedido`, `chave_nfe`, `id_cliente`, `canal_venda`, por item `ncm`, `cst`, `aliquota_icms`, `difal`, `fecp`, `valor_comissao_ml`, `frete_seller` (vazio em produção) | é o payload da SysEmp, que espelha a NF |
| `sysemp_parceiro` | razão, CPF/CNPJ, tipo de pessoa, telefone1/2, município, UF | destinatários das NF (se a fila de parceiros trouxer os compradores de marketplace) |
| `sysemp_produto_origem` | `origem_mercadoria` (0 a 8) | serve à regra interestadual 4% |
| `sysemp_empresa` | UF do emitente | idem |
| `ml_conta`, `ml_pedido`, `ml_pedido_item` | orders do ML (status, pack, comprador id/nickname, shipping_id, `frete` e `valor_devolvido` de payments; item com `sku`, `taxa_venda`, `preco_cheio`) | **sem job agendado** (spec de Integração, seção 8.2: "ml_pedidos, sem job"); só roda pelo botão do Painel |
| `ml_estoque_full` | foto do saldo FULL por SKU/dia | job desligado no nc-rrcm desde 09/12 (SECRET do ML a redigitar; branch `ml-items-bulk`) |
| DASH: `/dash/mc-vendas` | MC venda a venda (etl_fatcom + custo do fechamento), cards, canal, top 5, ranking ABC, faixas, exportação, link da venda e DANFE, aba **Auditoria fiscal** (7 regras de aritmética e alíquota) | `routes/dash/mcVendas.ts`, `services/dash/mcVendas*.ts`, `auditoriaFiscal.ts`, `pages/dash/McVendasPage.tsx` |

Não temos: shipments do ML, claims/devoluções do ML, promoções, Mercado Ads, pagamentos/liberação do Mercado Pago, contas a pagar da SysEmp, DRE, cadastro de custo manual, RH, contratos, documentos, cofre. Há `bkpkpl_contas_pagar`/`bkpkpl_contas_receber`, mas são backup bruto do KPL legado.

### 4.2. Tela a tela

| Tela dele | Já temos | Dá para fazer só com o que já sincronizamos | Exige fonte nova |
|---|---|---|---|
| **MC Vendas – venda a venda e ranking** | Quase tudo em `/dash/mc-vendas`: mesma fórmula de MC (nossa: `vt_merc − custo − ICMS − PIS/COFINS − DIFAL+FECP − tarifa − frete`), mesmas faixas, ABC igual, cobertura, top 5, canal | **Calculadora "preço p/ X%"** (`preco.js` é conta pura: tarifa% = `vt_tx_fatur/vt_merc`, imp% = impostos/`vt_merc`, custo do fechamento); faixa `<0` e `0 a 10` separadas; **previsão do mês** e "mesmo período do mês anterior" (é soma sobre `etl_fatcom`); comparação com o dia anterior; agrupar por anúncio só via `sysemp_nota_fiscal.marketplace_pedido` → `ml_pedido_item.item_id` | **Ao vivo** (pedido antes da NF): `ml_pedido`/`ml_pedido_item` existem, mas sem job e sem imposto (o imposto só vem com a NF; ele também mostra "sem NF" nessas linhas). **Forma de envio** (FULL/FLEX/coleta) e **frete real**: `/shipments` (spec de Integração, seção 4.3, "fase futura"). **Estoque do anúncio**: `/items` (para FULL há `ml_estoque_full`) |
| **MC Mensal** | Nada específico | Sim: `etl_fatcom` por mês × marca (`marca` existe), cobertura, ticket, SKUs, variação até o mesmo dia. Atenção à regra de custo (spec DASH, seção 2.2: custo do fechamento vigente no **fim do período**): numa visão de 12 meses, cada mês precisa do custo do próprio mês, ou o histórico distorce (pode ser a causa da MC negativa que aparece no dele) | — |
| **Rentabilidade** | É a nossa venda a venda (com paginação, ordenação, exportação) | Cards de comissão, frete, ICMS, DIFAL, PIS/COFINS com %: já temos | Rebate do ML (`vt_rebate` é 0 no ETL; o dado viria da API de promoções ou do pedido) |
| **Custos** | Custo vem do Fechamento (`estoque_custo_fechamento`) e da última entrada (`compras_custo_ultima_entrada`) | Tela **só leitura**: custo vigente por SKU, origem (fechamento × última entrada), "SKUs vendidos sem custo" (venda em `etl_fatcom` sem fechamento: a cobertura já mede) | Edição manual de custo com histórico = tabela nova `dash_custo_ajuste` (custo, motivo, usuário, data). **Decisão de negócio:** ter um custo manual paralelo ao contábil é justamente o que o spec quis evitar (seção 2.1); se entrar, precisa de regra de precedência clara e de aviso na tela |
| **Promoções** | Nada | — | API Seller Promotions do ML (`/seller-promotions/...`) + config de margem mínima (`dash_promocao_config`). As premissas (tarifa, frete, imposto médios dos últimos 60 dias por anúncio) dá para tirar de `etl_fatcom` + `sysemp_nota_fiscal.marketplace_pedido` → `ml_pedido_item.item_id` |
| **Clientes Marketplace** | Nada | **Em boa parte, sim, e com dado melhor que o dele:** a NF traz o destinatário (`sysemp_nota_fiscal.id_cliente` → `sysemp_parceiro`: nome, CPF/CNPJ, telefone1/2, município, UF; `etl_fatcom.cd_clifor/dc_clifor/uf`). Recompra = dias distintos de NF por `cpf_cnpj`. Conferir se a SysEmp preenche o telefone dos compradores de marketplace | Apelido do ML (`ml_pedido.comprador_nickname`, com job ligado); contato manual (`dash_cliente_contato`); consulta pública de CNPJ (API externa nova). **LGPD**, ver seção 5 |
| **Robô Tributário** | Aba **Auditoria fiscal** (`services/dash/auditoriaFiscal.ts`): 7 regras de aritmética e alíquota sobre `etl_fatcom` | Regras dele que cabem nos nossos dados (e que o nosso spec listou como "fora desta entrega", seção 3.3): **alíquota interestadual 4%/12% por origem** (`sysemp_produto_origem.origem_mercadoria` + UF do emitente em `sysemp_empresa` + `etl_fatcom.uf`); **venda sem ICMS** (já temos); **DIFAL por UF** com tabela de alíquotas internas (tabela nova `dash_fiscal_aliquota_uf`, editável e validada pelo contador); consistência de NCM/origem por produto; "conferido" (`dash_fiscal_conferencia`) | IA (Anthropic): chave em `parametros_sistema` (cifrada, como os demais segredos), job diário, custo por execução. Leitura do XML só se aparecer divergência entre payload e nota (spec DASH, seção 2.6, item 6) |
| **DRE** | Nada | Cruzamento "receita bruta do DRE × vendas" com `etl_fatcom` (todas as empresas e canais, não só o ML: melhor que o dele) | Upload do DRE da contabilidade: `dash_dre_mes`, `dash_dre_linha`, `dash_dre_arquivo`, `dash_dre_achado`. Leitura de XLSX/CSV com o nosso `services/planilha.ts`; PDF exige biblioteca nova (ou começar só com XLSX/CSV/colagem) |
| **Fluxo de Caixa** | Nada | Estimativa "líquido das vendas + prazo" com `etl_fatcom` (`vt_merc − vt_tx_fatur − vt_add_frete`) | **Valor real a liberar**: API de pagamentos do Mercado Pago/ML (data de liberação por pagamento). Contas a pagar: lançamento manual (`dash_fluxo_lancamento`) ou, melhor, o financeiro da SysEmp, se a API tiver (hoje não sincronizamos). Saldos bancários: manual (`dash_fluxo_saldo`) |
| **Devoluções** | Só `ml_pedido.valor_devolvido` e NF de entrada de devolução em `etl_fatcom` (`ent_sai = 'E'`, CFOP de devolução) | Taxa de devolução e valor devolvido por produto **pela NF de devolução** (independe do ML e cobre todos os canais) | Claims/returns/reviews do ML (`/post-purchase/v1/claims`, `/v2/claims/{id}/returns`): nota que **Claims 1.0 dá 401** no detalhe. Controle interno: `dash_devolucao_controle` |
| **Expedição** | Nada | — | `/shipments` do ML (modo, substatus, prazo, etiqueta) + estado operacional (separado/finalizado/pendência). **É operação de chão, não visão gerencial**: não cabe na regra "lê, não escreve" do DASH. Sugiro um módulo de Logística separado |
| **Ads** | Nada (spec DASH, seção 2.6, item 5: "Ads rateado por venda" ficou de fora) | Margem por anúncio (para o veredito) sai da nossa MC | API do Mercado Ads (campanhas, anúncios, métricas diárias): escopo de advertising no app do ML |
| **Materiais** | Nada | — | CRUD manual simples (`dash_material`); não é visão gerencial, avaliar se entra no DASH |
| **RH / Contratos / Documentos / Cofre** | Nada | — | Cadastro manual sensível: não devem ir para o DASH (seção 5) |

### 4.3. Diferenças de concepção que precisam de decisão

1. **Base da venda.** Ele parte do **pedido do ML** e completa com a NF (XML); nós partimos da **NF da SysEmp** (`etl_fatcom`). A nossa cobre todos os canais e empresas, mas só aparece depois de faturada e do ETL. O "Ao vivo" dele só existe porque lê o ML direto.
2. **Custo.** O dele é manual por SKU (planilha + tela); o nosso é o do Fechamento contábil (líquido de créditos). Os números de MC vão divergir; antes de pôr as duas telas lado a lado para a diretoria, vale conciliar alguns SKUs.
3. **Tarifa × frete.** O dele separa os dois, porque lê o pedido e o shipment do ML. No nosso, o frete vem zerado (a SysEmp não preenche `frete_seller`) e a tarifa embute frete e taxa fixa (spec DASH, seção 2.6, item 2). A MC total bate; a separação exige `/shipments/{id}/costs`.
4. **Quem sincroniza a API do ML.** A regra 1.1 do spec DASH manda criar tabela `dash_` quando faltar dado, mas registrar um job novo exige mexer em `services/integracaoRegistry.ts` (arquivo do módulo Integração, fora dos pontos de contato da regra 1.1.4). Duas saídas: (a) as entidades ML novas (`ml_envio`, `ml_reclamacao`, `ml_promocao_item`, `ml_ads_*`, `ml_pagamento`) nascem no módulo Integração, com spec lá, e o DASH só lê; (b) abrir exceção documentada no spec DASH. A (a) é coerente com `ml_pedido` e `ml_estoque_full`, que já estão lá.

---

## 5. Telas com dados sensíveis (estrutura apenas, sem valores)

| Tela | Estrutura | Controles que ele implementou | Risco |
|---|---|---|---|
| **Colaboradores** (`/rh`) | `GET/POST/PUT /api/rh/colaboradores`. Campos: nome, cargo, setor, vínculo (CLT, PJ, estágio, temporário, sócio), **salário/valor mensal**, admissão, desligamento, nascimento, telefone, e-mail, obs. Cards: ativos, CLT, PJ, outros, **folha mensal** (sem encargos), aniversariantes do mês, tempo médio de casa. CSV | Salário só com `rh_salario` (`ve_salario` esconde a coluna e o card) | Dados pessoais e remuneração (LGPD, dado de RH) num servidor pessoal; o CSV inclui salário para quem tem a permissão |
| **Contratos** (`/contratos`) | `GET/POST/PUT /api/contratos`, `POST /api/contratos/{id}/encerrar|reabrir`, `GET /api/contratos/{id}/arquivo`. Campos: prestador, serviço, início, fim (vazio = indeterminado), valor, periodicidade (mensal/anual/único), pagamento (antecipado/vencido), contato (nome, telefone, e-mail), obs, **arquivo do contrato** (PDF/Word/Excel/imagem até 12 MB). Cards: ativos, vencem em 60 dias, vencidos, encerrados, custo mensal dos ativos (anual ÷ 12) | Encerrado não é apagado | Valores contratuais e cópias de contratos fora do controle da TI |
| **Documentos** (`/documentos`) | `GET/POST/PUT/DELETE /api/documentos`, `GET /api/documentos/{id}/arquivo`, `POST/PUT /api/documentos/pastas`. Pastas com tipo (ex. "socio"); documento: pasta, tipo, nome (ex. "RG frente e verso, CND Federal, Procuração banco"), validade, obs, arquivo até 12 MB. Alerta de vencidos ou vencendo em 30 dias | `"Os arquivos ficam cifrados no banco e cada download é registrado com o nome de quem baixou."`; envio desligado sem a chave (`chave_ok`) | **Documentos pessoais dos sócios** e procurações: o vazamento facilita fraude e engenharia social |
| **Cofre de acessos** (`/cofre`) | `GET /api/cofre/estado`, `POST /api/cofre/totp/iniciar {senha}` → QR + segredo, `POST /api/cofre/totp/confirmar {codigo}`, `POST /api/cofre/abrir {codigo}`, `GET /api/cofre/itens`, `GET /api/cofre/itens/{id}/senha`, `POST/PUT/DELETE /api/cofre/itens`, `POST /api/cofre/fechar`, `GET /api/cofre/admin`, `POST /api/cofre/admin/zerar/{usuario}`. Item: categoria (ex. "Marketplaces"), nome (ex. contas do ML, Gmail), URL, login, **senha**, obs | 2º fator TOTP (Google Authenticator) para abrir; fecha em 10 min; senha só sob demanda, mostrada por 30 s; trilha (abriu, consultou senha, criou, alterou, excluiu, errou código, errou senha); admin zera o TOTP | **O mais crítico.** Senhas das contas da empresa (marketplaces, e-mail) num servidor pessoal na DigitalOcean, mantido por uma pessoa, com a chave de cifragem no mesmo servidor. Comprometido o servidor, caem a chave e o cofre juntos |

Riscos gerais do JNAKAO27:

- **Tokens OAuth das duas contas do ML** num servidor fora da governança da TI, com escopo de leitura de pedidos, compradores, pagamentos/Mercado Pago, promoções, Ads e pós-venda. Duas aplicações autorizadas na mesma conta não conflitam tecnicamente, mas são duas superfícies de ataque.
- **Dados pessoais de compradores** (clientes, devoluções, expedição) e de colaboradores, exportáveis em CSV, sem registro de base legal (LGPD).
- **IA externa:** ele afirma que manda à Anthropic "um resumo das notas (sem dados de comprador)". Se for ligada no nosso portal, manter essa regra e registrar o que é enviado.
- **Continuidade:** um único mantenedor; backup e controle de acesso desconhecidos.
- **Duplicidade de verdade:** custo manual dele × fechamento contábil nosso; MC do ML dele × MC da NF nossa.

**Recomendação:** RH, Contratos, Documentos e Cofre **não entram no DASH**: são cadastros administrativos sensíveis, sem relação com as visões gerenciais. Para o Cofre, o caminho certo é um gerenciador de senhas corporativo (ex. Bitwarden/Vaultwarden), não um módulo do portal. Contratos e Documentos, se a diretoria quiser no portal, merecem módulo próprio (Admin), com spec, arquivos cifrados (já temos `services/crypto.ts` AES-256-GCM para parâmetros) e log de download. Decisão da diretoria com a TI.

---

## 6. Sugestão de ordem de implementação no DASH

Respeitando a seção 1.1 do `spec_modulo_dash.md`: só lê dos outros módulos; tabela nova com prefixo `dash_`; código em `routes/dash`, `services/dash`, `pages/dash`; rotas `/dash/...` e `/api/dash/...`; `requirePermissao` em toda rota; escopo de empresas (`montarFiltroComEscopo`) em toda consulta de ERP; cada tela com a migration de seed em `telas_modulo` (`chave_modulo = 'DASH'`, `grupo_menu` para os submenus Vendas/Fiscal/Financeiro/Logística/Marketing), que nasce invisível até Configurador → Perfis. O spec DASH é atualizado no mesmo commit de cada tela.

**Fase 0: decisões (sem código)**
1. Fonte de custo oficial (Fechamento × custo manual) e, se houver custo manual, a precedência.
2. Quem sincroniza as entidades novas do ML (seção 4.3, item 4). Recomendo o módulo Integração.
3. Ligar o job `ml_pedidos` (hoje sem agendamento) e o `ml_estoque_full` no nc-rrcm (falta redigitar o SECRET do ML; branch `ml-items-bulk`). Ambos são do módulo Integração.
4. Escopo: RH, Contratos, Documentos, Cofre e Expedição ficam fora do DASH (seção 5 e tabela 4.2).
5. Pedir ao Julinho a captura de `/concorrencia` e da tela "Contas".

**Fase 1: só com os dados que já temos (sem tabela nova ou com `dash_` de configuração)**
1. MC Vendas, melhorias: calculadora "preço p/ X%" (portar `preco.js` para `services/dash/mcVendasCalculos.ts`, com teste; o front reusa a conta); faixas `<0` e `0–10`; card de **previsão do mês** e "mesmo período do mês anterior"; comparação com o período anterior.
2. **MC Mensal** (`/dash/mc-mensal`): `etl_fatcom` por mês e marca, com o custo do fechamento **de cada mês** (definir no spec; diferente da regra 2.2).
3. **Auditoria fiscal ampliada:** regra interestadual 4%/12% por origem, DIFAL por UF com `dash_fiscal_aliquota_uf` (editável, validada pelo contador), NCM/origem por produto, e "conferido" com `dash_fiscal_conferencia`.
4. **Clientes / recompra** (`/dash/clientes`): pela NF (`sysemp_nota_fiscal` + `sysemp_parceiro`), com a exportação restrita a uma permissão de edição e a decisão de LGPD tomada antes.
5. **Custos (somente leitura)**: custo vigente por SKU (fechamento × última entrada) e "vendidos sem custo".
6. **Devoluções pela NF de entrada**: taxa e valor devolvido por produto e canal, a partir de `etl_fatcom` com `ent_sai = 'E'`.

**Fase 2: com `ml_pedido` sincronizado (depende do job da Fase 0)**
1. "Ao vivo" na MC Vendas: pedidos pagos do dia (`ml_pedido` + `ml_pedido_item`, tarifa = `taxa_venda`), marcados como "sem NF" até o ETL trazer a nota; o imposto entra quando a NF chegar (como no dele).
2. Ranking por anúncio (MLB) e "mais vendidos 30 dias" com estoque FULL (`ml_estoque_full`).
3. Apelido do ML nos Clientes.

**Fase 3: fontes novas do ML (entidades no módulo Integração, leitura no DASH)**
Por valor e dependência:
1. **Shipments** (`/shipments`, `/shipments/{id}/costs`): forma de envio (FULL/FLEX/coleta) e frete real na MC (fecha a pendência 2.6.2 do spec DASH). Também é a base de uma futura Expedição, em outro módulo.
2. **Mercado Ads** → tela `/dash/ads` (veredito ACOS × margem, perda estimada) e o rateio de Ads na MC (spec DASH, seção 2.6, item 5).
3. **Promoções** → `/dash/promocoes` (simulação; `dash_promocao_config` para margem mínima e "contar rebate"). Também alimenta o rebate (`vt_rebate` hoje é 0).
4. **Claims/returns** → `/dash/devolucoes` com o controle interno em `dash_devolucao_controle` (escrita só na tabela do DASH). Usar Claims 2.0: o 1.0 dá 401.
5. **Pagamentos/liberação do Mercado Pago** → base real do Fluxo de Caixa.

**Fase 4: lançamento manual e upload (tabelas `dash_`)**
1. **DRE** (`/dash/dre`): `dash_dre_*`, começando por XLSX/CSV/colagem (`services/planilha.ts`); cruzamento com `etl_fatcom` (todas as empresas); a auditoria de somas e mês contra mês sem IA.
2. **Fluxo de Caixa** (`/dash/fluxo`): `dash_fluxo_lancamento`, `dash_fluxo_saldo`, `dash_fluxo_config`; entradas reais da Fase 3.5 ou estimadas por `etl_fatcom`. Antes, verificar se a API da SysEmp expõe contas a pagar/receber: seria a fonte certa, no lugar de lançar à mão.
3. **Materiais**, se a diretoria quiser no DASH.

**Fase 5: IA (opcional, depois das regras fixas calibradas)**
Chave Anthropic em `parametros_sistema` (cifrada); job diário; só dados agregados e sem comprador; resultado em `dash_fiscal_ia_execucao`; "aplicar tabela" exige perfil com edição e fica registrado. Mesmo desenho para o texto da DRE.

**Fora do DASH:** RH, Contratos, Documentos, Cofre (seção 5) e Expedição (módulo de Logística, porque escreve estado operacional).
