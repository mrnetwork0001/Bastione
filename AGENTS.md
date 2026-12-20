# AGENTS.md — Bastione

## Prerequisites
- Rust (`rustc` 1.85+) with `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- Stellar CLI `30.1.0` (`brew install stellar-cli`)
- Node.js `22.12+` and `pnpm`

## Commands
- Test Soroban contracts: `cargo test`
- Build WASM contracts: `stellar contract build` (or `pnpm build:wasm` for `./wasm` including vault v1 and v2)
- Deploy to Stellar Testnet: `pnpm deploy:testnet` (writes `apps/web/.env.local` and `deployments.testnet.json`)
- Start frontend demo: `pnpm install && pnpm dev`
- Type-check and build the frontend: `pnpm build:web`
- Run every feature on Testnet: `pnpm demo:e2e`
- Run the HTTP 402 paid-API demo: `pnpm demo:x402`

## Notes
- Contracts must be built with `stellar contract build`; a plain `cargo build --target wasm32v1-none` is refused by the SDK.
- `pnpm demo:e2e` leaves the factory under two-admin governance. Run `pnpm deploy:testnet` again for a fresh factory.
- Signed-action digests are defined once per side and must stay in step: `contracts/bastione-vault/src/lib.rs` (`d_*` functions) and `apps/web/src/lib/digest.ts`.
