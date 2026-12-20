#!/usr/bin/env bash
# One-command build + Stellar Testnet deployment for Bastione.
#
#   ./scripts/deploy-testnet.sh
#
# Deploys: bastione-mldsa-verifier, bastione-policy, bastione-factory (with the
# v1 vault WASM as its Protocol 28 shared executable) and bastione-registry,
# uploads both vault v1 and v2 WASMs, and writes:
#   - apps/web/.env.local         (contract IDs for the Vite workbench)
#   - deployments.testnet.json    (public deployment record, no secrets)
set -euo pipefail
cd "$(dirname "$0")/.."

NETWORK="${STELLAR_NETWORK:-testnet}"
KEY_NAME="${STELLAR_KEY_NAME:-bastione-admin}"
RPC_URL="${STELLAR_RPC_URL:-https://soroban-testnet.stellar.org}"
HORIZON_URL="${STELLAR_HORIZON_URL:-https://horizon-testnet.stellar.org}"
FRIENDBOT_URL="${STELLAR_FRIENDBOT_URL:-https://friendbot.stellar.org}"

echo "▸ Building WASMs…"
./scripts/build-wasm.sh

# Ensure an admin identity exists and is funded.
if ! stellar keys ls 2>/dev/null | grep -qx "$KEY_NAME"; then
  echo "▸ Generating testnet admin key '$KEY_NAME'…"
  stellar keys generate "$KEY_NAME" --network "$NETWORK" --fund >/dev/null 2>&1 || \
    stellar keys generate "$KEY_NAME" --network "$NETWORK" >/dev/null
fi

ADMIN_ADDRESS="${ADMIN_ADDRESS:-$(stellar keys address "$KEY_NAME" | tail -1 | tr -d '[:space:]')}"
ADMIN_SECRET="$(stellar keys show "$KEY_NAME" | tail -1 | tr -d '[:space:]')"

# Make sure the admin account is funded.
if ! curl -fsS "$HORIZON_URL/accounts/$ADMIN_ADDRESS" >/dev/null 2>&1; then
  echo "▸ Funding admin via Friendbot…"
  curl -fsS "$FRIENDBOT_URL?addr=$ADMIN_ADDRESS" >/dev/null || true
  sleep 2
fi

upload() {
  stellar contract upload --quiet --wasm "$1" --source "$KEY_NAME" --network "$NETWORK" | tail -1 | tr -d '[:space:]'
}
deploy() {
  stellar contract deploy --quiet --wasm "$1" --source "$KEY_NAME" --network "$NETWORK" "${@:2}" | tail -1 | tr -d '[:space:]'
}

echo "▸ Uploading vault WASM v1 + v2…"
V1_HASH="$(upload wasm/bastione_vault_v1.wasm)"
V2_HASH="$(upload wasm/bastione_vault_v2.wasm)"
echo "   v1: $V1_HASH"
echo "   v2: $V2_HASH"

echo "▸ Deploying mldsa-verifier…"
VERIFIER_ID="$(deploy wasm/bastione_mldsa_verifier.wasm)"
echo "   $VERIFIER_ID"

echo "▸ Deploying policy…"
POLICY_ID="$(deploy wasm/bastione_policy.wasm)"
echo "   $POLICY_ID"

echo "▸ Deploying factory (shared executable -> vault v1)…"
FACTORY_ID="$(deploy wasm/bastione_factory.wasm -- \
  --admin "$ADMIN_ADDRESS" \
  --initial_vault_wasm_hash "$V1_HASH" \
  --verifier "$VERIFIER_ID" \
  --policy "$POLICY_ID")"
echo "   $FACTORY_ID"

echo "▸ Deploying quantum readiness registry…"
REGISTRY_ID="$(deploy wasm/bastione_registry.wasm -- --factory "$FACTORY_ID")"
echo "   $REGISTRY_ID"

cat > apps/web/.env.local <<EOF
VITE_NETWORK_NAME=Stellar Testnet
VITE_NETWORK_PASSPHRASE=Test SDF Network ; September 2015
VITE_RPC_URL=$RPC_URL
VITE_HORIZON_URL=$HORIZON_URL
VITE_FRIENDBOT_URL=$FRIENDBOT_URL
VITE_VERIFIER_ID=$VERIFIER_ID
VITE_POLICY_ID=$POLICY_ID
VITE_FACTORY_ID=$FACTORY_ID
VITE_REGISTRY_ID=$REGISTRY_ID
VITE_VAULT_WASM_V1_HASH=$V1_HASH
VITE_VAULT_WASM_V2_HASH=$V2_HASH
VITE_ADMIN_ADDRESS=$ADMIN_ADDRESS
VITE_DEMO_ADMIN_SECRET=$ADMIN_SECRET
EOF

cat > deployments.testnet.json <<EOF
{
  "network": "$NETWORK",
  "rpcUrl": "$RPC_URL",
  "verifierId": "$VERIFIER_ID",
  "policyId": "$POLICY_ID",
  "factoryId": "$FACTORY_ID",
  "registryId": "$REGISTRY_ID",
  "vaultWasmV1Hash": "$V1_HASH",
  "vaultWasmV2Hash": "$V2_HASH",
  "adminAddress": "$ADMIN_ADDRESS"
}
EOF

echo ""
echo "✅ Deployment complete"
echo "   verifier : $VERIFIER_ID"
echo "   policy   : $POLICY_ID"
echo "   factory  : $FACTORY_ID"
echo "   registry : $REGISTRY_ID"
echo "   vault v1 : $V1_HASH"
echo "   vault v2 : $V2_HASH"
echo "   admin    : $ADMIN_ADDRESS"
echo ""
echo "   Wrote apps/web/.env.local (contains the throwaway testnet admin key — gitignored)."
echo "   Next: pnpm dev"
