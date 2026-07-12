# mall-demo

Minimal Vue 3 + Node H5 mall demo — the operated-upon target for devflow automated dev-to-deploy.

## Structure

- `apps/web/` — Vue 3 + Vite frontend
- `apps/api/` — Express backend with `/health` endpoint
- `packages/shared/` — shared TypeScript types

## Local dev

```bash
pnpm install
pnpm dev
```

## Health check

`GET /health` returns `{ healthy: true }` — used by devflow's canary observe step.

## Ops / deploy runbook

Known deployment pitfalls, observed 2026-07-12 after a full devflow pipeline
unblock. Future operators should check this list first when `deploy-canary`,
`build`, or the container health check fails.

### `build` step claims success but `deploy-canary` fails with `denied` / `not found`

Almost always one of:

1. **PAT lacks `write:packages`.** The CVM's `~/.docker/config.json`
   `auths.ghcr.io.auth` must be `base64("Div-student:<PAT>")` where the PAT
   carries `write:packages` + `read:packages`. A PAT with only `repo` will
   pass `docker login` (just verifies identity) but every `docker push` /
   `docker pull` returns `denied`. Verify scopes:
   ```bash
   curl -sI -H "Authorization: Bearer <PAT>" https://api.github.com/user | grep -i x-oauth-scopes
   ```
   Must contain `write:packages`. If missing, regenerate PAT and run:
   ```bash
   AUTH=$(printf "Div-student:<PAT>" | base64 -w0)
   python3 -c "import json; p='/root/.docker/config.json'; d=json.load(open(p)); d['auths']['ghcr.io']['auth']='$AUTH'; json.dump(d, open(p,'w'), indent=2)"
   docker push ghcr.io/div-student/mall-demo:<tag>  # smoke test
   ```

2. **Docker registry mirror unreachable** — `docker build` fails at
   `FROM node:20-alpine: not found`. Check `/etc/docker/daemon.json`:
   the stock `docker.1ms.run` mirror is unreliable. Use:
   ```json
   {
     "registry-mirrors": [
       "https://docker.1panel.live",
       "https://docker.m.daocloud.io"
     ]
   }
   ```
   Then `systemctl restart docker`. Sanity check:
   `docker pull node:20-alpine` must succeed before any task is submitted.

3. **`@types/node` missing in `apps/api`.** The `tsconfig.json` declares
   `types: ["node"]` but `devDependencies` lacked `@types/node`, so the
   `docker build` `tsc` step exits with `TS2688: Cannot find type definition
   file for 'node'`. The Dockerfile swallows this only when `pnpm install`
   hoists a transitive `@types/node` into place — not reliable with pnpm's
   strict isolation. Always keep `@types/node` in `apps/api/package.json`
   `devDependencies` (locked by commit `73a1113`).

### Container exits with `PathError: Missing parameter name at index 1: *`

The API entry `apps/api/src/index.ts` registers an SPA fallback route.
Express 5 bundles `path-to-regexp@8`, which rejects bare `*` wildcards.
Use the named wildcard `*splat` instead (fixed in commit `5adb041`):

```ts
app.get("*splat", (_req, res) => res.sendFile(path.join(webDist, "index.html")));
```

A regression test (`apps/api/src/spa-fallback.test.ts`) locks this in.

### orchestrator can't see `GITHUB_PAT` (or any `.env` value) at runtime

`/opt/devflow/start.sh` originally hard-coded environment values and never
sourced `/opt/devflow/.env`. After any secret rotation the orchestrator
still ran with the old PAT.

The updated `start.sh` sources `.env` first:
```bash
if [ -f .env ]; then
  set -a; . ./.env; set +a
fi
```

Always `systemctl restart` (or `bash start.sh`) after touching `.env`.

### End-to-end smoke test after any of the above changes

```bash
# 1. trigger a real task via devflow
curl -X POST http://localhost:4096/task \
  -H "Content-Type: application/json" \
  -d '{"instruction":"在 apps/web/src/pages/home/Index.vue 的 <h1>H5 商城</h1> 下面加一行 <p>retry</p>。只改 Index.vue 不要跑测试"}'

# 2. wait for gate, then approve
curl -X POST "http://localhost:4096/api/tasks/<TASK_ID>/approve"

### Browser sees 502 / "页面无变化" on the mall-demo URL

Cause: the CVM\'s `:80` was previously serving another project ("名宝宝·八字起名"
in `/var/www/namebaby`). mall-demo ran in a Docker container on `:3000` only,
so visiting `http://<host>/` returned the wrong site and `/api/*` was the only
thing properly proxying to mall-demo.

Fix (applied 2026-07-12, see `/etc/nginx/conf.d/mall-demo.conf`):

```nginx
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    # Delegate everything to the mall-demo Express container, which itself
    # serves /assets + SPA fallback (apps/api/src/index.ts).
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

The old "namebaby" configs are backed up under
`/root/nginx-backup-<timestamp>/` so you can roll back by restoring them to
`/etc/nginx/sites-enabled/` and `/etc/nginx/conf.d/` respectively, then
`systemctl reload nginx`.

If the mall-demo Docker container is ever stopped, `:80` will return 502
because nginx has no upstream. Restart with `docker start mall-demo`
(or trigger a new devflow task to rebuild & redeploy).

### SSH connections randomly drop with `Connection closed by remote host`

The CVM sshd uses stock `MaxStartups 10:30:100` with no per-IP cap.
Internet-wide brute-force attempts against :22 fill the slots. Verify
the cause:

```bash
journalctl -u ssh --since "10 min ago" --no-pager | grep -aE "failed password" | grep -oE "from [0-9.]+" | sort | uniq -c | sort -rn | head
ss -tn state established '''( sport = :22 )''' | wc -l   # how many slots busy
```

Ban the offender manually (`iptables` rules do not survive reboot, so
persist them in `/etc/iptables/rules.v4`):

```bash
iptables -I INPUT -s <OFFENDER_IP> -j DROP
# persist (Ubuntu):
apt-get install -y iptables-persistent
netfilter-persistent save
```

Consider installing `fail2ban` with a recidive jail for long-term
mitigation, or restrict :22 to specific source IPs via the Tencent
Cloud security group.

# 3. watch the log for clean step completion
grep -aE '\[step-(started|completed)\]|Inngest function error|StepError' /opt/devflow.log | tail -20
```

All 8 steps should complete with no `StepError`. `deploy-canary` building +
running + the container serving `GET /health` returning 200 is the
ultimate proof.
