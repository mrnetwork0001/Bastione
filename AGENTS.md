# AGENTS.md — Bastione

## Prerequisites
- Rust (`rustc` 1.85+) with `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- Stellar CLI `30.1.0` (`brew install stellar-cli`)
- Node.js `22.12+` and `pnpm`

## Commands
- Run the demo from a fresh clone (Node.js and pnpm only): `pnpm install && pnpm dev`, then open http://localhost:5173. It uses the public Testnet deployment built into `apps/web/src/config.ts`; no environment variables are required.
- Test Soroban contracts: `cargo test`
- Build WASM contracts: `stellar contract build` (or `pnpm build:wasm` for `./wasm` including vault v1 and v2)
- Deploy to Stellar Testnet: `pnpm deploy:testnet` (writes `apps/web/.env.local` and `deployments.testnet.json`)
- Start frontend demo: `pnpm install && pnpm dev`
- Type-check and build the frontend: `pnpm build:web`
- Run every feature on Testnet: `pnpm demo:e2e`
- Run the HTTP 402 paid-API demo: `pnpm demo:x402`
- Re-check every on-chain claim in the README, no keys: `pnpm verify:testnet` (CI runs it on every push and daily)
- Refresh the README's measured figures: `pnpm evidence:stats` (writes `docs/evidence/testnet.json`); update the README if they changed

## Notes
- No secrets are needed or committed. `apps/web/.env.local` is gitignored and optional; `pnpm deploy:testnet` writes it, with a throwaway Testnet admin key that only the fleet-upgrade step uses.
- `pnpm demo:e2e` and `pnpm demo:x402` need `deployments.testnet.json`, so run `pnpm deploy:testnet` first.
- Contracts must be built with `stellar contract build`; a plain `cargo build --target wasm32v1-none` is refused by the SDK.
- `pnpm demo:e2e` leaves the factory under two-admin governance. Run `pnpm deploy:testnet` again for a fresh factory.
- Signed-action digests are defined once per side and must stay in step: `contracts/bastione-vault/src/lib.rs` (`d_*` functions) and `apps/web/src/lib/digest.ts`.
- Deploy the frontend on Vercel: import the repo with the root directory left as the repo root. `vercel.json` sets the install command, build command and output directory (`apps/web/dist`). Add no environment variables; the app uses the public Testnet deployment in `apps/web/src/config.ts`. Never set `VITE_DEMO_ADMIN_SECRET` on a hosted deployment, because every `VITE_*` value is built into the public page.
