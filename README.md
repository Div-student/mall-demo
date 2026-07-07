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
