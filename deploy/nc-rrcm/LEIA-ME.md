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
| `web` | nginx com o build do Vite, em `127.0.0.1:8082`. Repassa `/api` e `/downloads` para a `api` e devolve o `index.html` em rota desconhecida (SPA) |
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

Estão **desligados** desde a implantação, à espera da SysEmp:

```bash
docker compose --profile cron up -d cron   # ligar
docker compose stop cron                   # desligar
```

Nunca deixar os jobs ligados aqui e na DigitalOcean ao mesmo tempo, porque as duas instâncias
consumiriam a mesma fila SysEmp. Um job novo no `.do/app.yaml` precisa entrar também no `crontab` desta pasta.

## 4. Pendências conhecidas

- O nginx não desliga o buffering em `/api/`. O acompanhamento ao vivo das execuções (SSE) pode chegar
  em blocos em vez de linha a linha. Se acontecer, acrescentar `proxy_buffering off;` no `location /api/`.
- Não está confirmado se o backup diário `backup-rrcm-fiscal` (Kopia, para o Backblaze B2) inclui o banco `jnk_portal_base`.
