# Deploy do portal no nc-rrcm (192.168.15.210)

Contingência da conta da DigitalOcean, bloqueada em 30/11/2026. O portal roda no servidor
`nc-rrcm` (Ubuntu 24.04, 8 GB de RAM) desde 04/12/2026, em Docker Compose, ao lado do
RRCM Fiscal e do Nextcloud. O deploy da DigitalOcean está em `Specs/deploy_digitalocean.md`.

## 1. Como está montado

| Peça | Onde |
|---|---|
| Código | `/srv/jnk-portal/app` (cópia do repositório, sem `.git`) |
| Esta pasta | `/srv/jnk-portal/app/deploy/nc-rrcm`, com o `.env` real (só no servidor, `chmod 600`) |
| `migrar` | Roda as migrations e sai, como o job `PRE_DEPLOY` da DO. A `api` só sobe se ele terminar bem |
| `api` | Express na 3001, só dentro da rede do compose, limite de 768 MB |
| `web` | nginx com o build do Vite, em `127.0.0.1:8082`. Repassa `/api` (sem buffering, por causa do SSE das execuções) e `/downloads` para a `api` e devolve o `index.html` em rota desconhecida (SPA) |
| `cron` | supercronic com os 15 jobs do App Spec (`crontab`), no horário de Brasília. **Perfil `cron`: não sobe com o `up` comum** |
| Banco | Banco `jnk_portal_base`, usuário `jnk_portal`, no MySQL 8.4 do compose do RRCM Fiscal (`/srv/rrcm-fiscal/app/deploy/nc-rrcm`). O compose entra na rede `rrcm-fiscal_default`, então o RRCM Fiscal tem que estar no ar antes |
| Apache do host | `apache-portal.conf` (no servidor está em `/etc/apache2/sites-enabled/portal-jnakao.conf`): publica `https://portal.jnakao.com.br:9443` com proxy para a 8082 |

O modem manda a porta externa 9443 para a 443 interna, porque a Vivo bloqueia 80 e 443 vindas de fora. O certificado Let's Encrypt é emitido por DNS-01: `_acme-challenge.portal.jnakao.com.br` é CNAME para `nc-rrcm.duckdns.org`.

## 2. Atualizar (reimplantar) uma versão nova

Rodar da máquina de desenvolvimento, com o master atualizado. O `.env` do servidor não é tocado:

```bash
git archive master | ssh nc-rrcm 'tar -x -C /srv/jnk-portal/app'
ssh nc-rrcm 'cd /srv/jnk-portal/app/deploy/nc-rrcm && docker compose up -d --build'
```

O `up --build` refaz as imagens, roda o `migrar` e só depois recria a `api` e a `web`. As migrations
continuam precisando ser aditivas (ver `Specs/deploy_digitalocean.md`, seção 7.1): a versão antiga
fica servindo enquanto o `migrar` roda.

Conferir depois:

```bash
ssh nc-rrcm 'cd /srv/jnk-portal/app/deploy/nc-rrcm && docker compose ps -a && docker compose logs --tail=50 migrar api'
```

## 3. Jobs agendados (serviço `cron`)

Ligados em 09/12/2026, com 14 dos 15 jobs. Ficaram desligados da implantação (04/12) até essa data.

```bash
docker compose --profile cron up -d --build --no-deps cron   # ligar (o crontab vai dentro da imagem: mudou, refaz)
docker compose stop cron                                      # desligar
docker compose logs -f cron                                   # acompanhar
```

O `ml_estoque_full` está comentado no `crontab`: o `SECRET` do Mercado Livre não decifra com a chave deste
servidor (falta redigitar em Configurador → Parâmetros) e o `/items` já respondia 403 na DO (correção no branch
`ml-items-bulk`). Para religar, descomentar a linha e refazer o serviço `cron`.

A `PARAMETROS_ENCRYPTION_KEY` deste servidor não é a da DigitalOcean. Os parâmetros sensíveis cifrados lá não
abrem aqui e precisam ser redigitados no portal. Em 09/12/2026 foram redigitados `SYSEMP/TOKEN` e
`EMAIL/SMTP_PASSWORD`; faltam `MERCADO_LIVRE/SECRET` e `TI/AGENTE_API_KEY`.

Nunca deixar os jobs ligados aqui e na DigitalOcean ao mesmo tempo, porque as duas instâncias
consumiriam a mesma fila SysEmp. Um job novo no `.do/app.yaml` precisa entrar também no `crontab` desta pasta.

## 4. Backup

O backup é feito pelo serviço `backup-rrcm-fiscal` do RRCM Fiscal, que é dono do script. Uma cópia legível está em
`/srv/rrcm-fiscal/app/deploy/nc-rrcm/backup-rrcm-fiscal` (a instalada, em `/usr/local/sbin`, só abre com sudo).
Uma vez por dia (timer às 02:15 com `Persistent=true`), ele:

1. Gera o `mysqldump --single-transaction` do `rrcm_fiscal` e do `jnk_portal_base` e confere se cada dump terminou inteiro.
2. Junta o `.env` desta pasta, que tem a `PARAMETROS_ENCRYPTION_KEY` (sem ela as credenciais das integrações
   não decifram depois de uma restauração), e o `docker-compose.yml`.
3. Envia `/srv/rrcm-fiscal/backup` ao Backblaze B2 pelo Kopia, no mesmo repositório do Nextcloud.

Conferido em 08/12/2026: execuções de 04, 05, 07 e 08/12 com sucesso, dump do portal com 4,3 GB.

```bash
journalctl -u backup-rrcm-fiscal --no-pager -n 30                  # últimas execuções
sudo kopia snapshot list /srv/rrcm-fiscal/backup                    # snapshots no B2
sudo kopia snapshot restore <ID> /tmp/restauracao                   # restaurar
```

## 5. Pendências conhecidas

- **O servidor não fica ligado 24 horas.** O `last -x reboot shutdown` mostra o servidor desligando toda noite
  (entre 19h e 23h), ligando de manhã (entre 5h e 9h) e dias ou fins de semana inteiros desligado. De 07 para 08/12
  não há desligamento registrado (queda de energia ou desligamento forçado). Enquanto isso não for resolvido:
  - o portal fica fora do ar à noite e nos fins de semana;
  - o backup das 02:15 só roda de manhã, quando o servidor liga;
  - com o serviço `cron` ligado, as sincronizações de hora em hora param nesses períodos.

  **Causa** (investigada em 08/12/2026): alguém aperta o botão liga/desliga do gabinete. Antes de cada desligamento
  o journal registra `systemd-logind: Power key pressed short`, seguido de um desligamento normal (42 ocorrências
  no journal). O servidor também é ligado na mão: não há despertador no relógio do computador e os horários variam.
  É um PC de mesa (placa Intel H61) e passa por computador comum. A queda de 07/12 às 17:30 foi outra coisa: um
  pico de energia, e o journal para sem desligamento. O MySQL voltou em 08/12 sem erro de recuperação no log e o
  backup dessa manhã gerou os dumps completos.

  ```bash
  last -x reboot shutdown | head                                    # quando ligou e desligou
  journalctl --no-pager -o short-iso | grep "Power key pressed"     # apertos do botão
  ```

  **O que fazer:**
  1. Combinar com quem fecha o escritório que o servidor não é desligado, e etiquetar o gabinete
     ("SERVIDOR – NÃO DESLIGAR").
  2. Opcional, só depois do combinado: `HandlePowerKey=ignore` em `/etc/systemd/logind.conf` (exige sudo). Sem
     o combinado, quem estranhar o botão "sem efeito" pode segurá-lo e forçar um desligamento brusco, pior que o atual.
  3. Na BIOS, ligar sozinho quando a energia voltar ("Restore on AC Power Loss = Power On").
  4. Nobreak com cabo USB ligado ao servidor: também protege contra picos como o de 07/12. Decidido em 08/12/2026:
     **APC Back-UPS BZ2200I-BR** (2200 VA / 1360 W, entrada e saída em 220 V, semi-senoidal), só para o 210 e os dois
     roteadores (Claro e Vivo), cerca de 100 W. A instalação é toda em 220 V; o BZ1500PBI-BR, cogitado antes, tem
     saída em 115 V. O 211 (Dell Precision 7820, fonte de 950 W ou 1400 W com PFC ativo e Quadro GP100) fica de
     fora: esse tipo de fonte pode desligar quando o nobreak semi-senoidal passa para a bateria. Notebook e monitores
     também ficam de fora. Os BZ brasileiros (linha Microsol) usam o driver `microsol-apc` do NUT, não o
     `usbhid-ups`; o NUT 2.8.1 do servidor já tem esse driver. O NUT já está instalado, mas desativado e com a configuração padrão;
     falta configurá-lo para desligar com segurança quando a bateria estiver acabando.
