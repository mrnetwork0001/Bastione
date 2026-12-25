#!/usr/bin/env bash
# One-command build + deployment for Bastione.
#
#   ./scripts/deploy-testnet.sh                                  # Testnet, throwaway admin key
#   STELLAR_NETWORK=mainnet STELLAR_KEY_NAME=<identity> ./scripts/deploy-testnet.sh
#
# On mainnet the admin must be an existing, funded Stellar CLI identity
# (add it with `stellar keys add <identity> --secret-key`). The script never
# creates or funds a mainnet key, and never writes a mainnet secret to disk.
#
# Deploys: bastione-mldsa-verifier, bastione-policy, bastione-factory (with the
# v1 vault WASM as its Protocol 28 shared executable) and bastione-registry,
# uploads both vault v1 and v2 WASMs, and writes:
#   - deployments.<network>.json  (public deployment record, no secrets)
#   - apps/web/.env.local         (Testnet only: contract IDs and the throwaway admin key)
set -euo pipefail
cd "$(dirname "$0")/.."

NETWORK="${STELLAR_NETWORK:-testnet}"
KEY_NAME="${STELLAR_KEY_NAME:-bastione-admin}"
if [ "$NETWORK" = "mainnet" ]; then
  RPC_URL="${STELLAR_RPC_URL:-https://mainnet.sorobanrpc.com}"
  HORIZON_URL="${STELLAR_HORIZON_URL:-https://horizon.stellar.org}"
  PASSPHRASE="Public Global Stellar Network ; September 2015"
  NETWORK_NAME="Stellar Mainnet"
  if [ "$KEY_NAME" = "bastione-admin" ]; then
    echo "On mainnet, set STELLAR_KEY_NAME to your own funded identity (stellar keys add <name> --secret-key)." >&2
    exit 1
  fi
else
  RPC_URL="${STELLAR_RPC_URL:-https://soroban-testnet.stellar.org}"
  HORIZON_URL="${STELLAR_HORIZON_URL:-https://horizon-testnet.stellar.org}"
  FRIENDBOT_URL="${STELLAR_FRIENDBOT_URL:-https://friendbot.stellar.org}"
  PASSPHRASE="Test SDF Network ; September 2015"
  NETWORK_NAME="Stellar Testnet"
fi

# Check the mainnet admin before spending time on a build.
if [ "$NETWORK" = "mainnet" ] && ! stellar keys ls 2>/dev/null | grep -qx "$KEY_NAME"; then
  echo "No Stellar CLI identity named '$KEY_NAME'. Add it with: stellar keys add $KEY_NAME --secret-key" >&2
  exit 1
fi

echo "▸ Building WASMs…"
./scripts/build-wasm.sh

# Ensure an admin identity exists and is funded.
if [ "$NETWORK" = "mainnet" ]; then
  :
elif ! stellar keys ls 2>/dev/null | grep -qx "$KEY_NAME"; then
  echo "▸ Generating testnet admin key '$KEY_NAME'…"
  stellar keys generate "$KEY_NAME" --network "$NETWORK" --fund >/dev/null 2>&1 || \
    stellar keys generate "$KEY_NAME" --network "$NETWORK" >/dev/null
fi

ADMIN_ADDRESS="${ADMIN_ADDRESS:-$(stellar keys address "$KEY_NAME" | tail -1 | tr -d '[:space:]')}"

# Make sure the admin account is funded.
if [ "$NETWORK" = "mainnet" ]; then
  if ! curl -fsS "$HORIZON_URL/accounts/$ADMIN_ADDRESS" >/dev/null 2>&1; then
    echo "Mainnet account $ADMIN_ADDRESS does not exist. Send it XLM first." >&2
    exit 1
  fi
elif ! curl -fsS "$HORIZON_URL/accounts/$ADMIN_ADDRESS" >/dev/null 2>&1; then
  echo "▸ Funding admin via Friendbot…"
  curl -fsS "$FRIENDBOT_URL?addr=$ADMIN_ADDRESS" >/dev/null || true
  sleep 2
fi

upload() {
  stellar contract upload --quiet --wasm "$1" --source "$KEY_NAME" --rpc-url "$RPC_URL" --network-passphrase "$PASSPHRASE" | tail -1 | tr -d '[:space:]'
}
deploy() {
  stellar contract deploy --quiet --wasm "$1" --source "$KEY_NAME" --rpc-url "$RPC_URL" --network-passphrase "$PASSPHRASE" "${@:2}" | tail -1 | tr -d '[:space:]'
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

if [ "$NETWORK" != "mainnet" ]; then
ADMIN_SECRET="$(stellar keys show "$KEY_NAME" | tail -1 | tr -d '[:space:]')"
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
fi

cat > "deployments.$NETWORK.json" <<EOF
{
  "network": "$NETWORK",
  "networkName": "$NETWORK_NAME",
  "networkPassphrase": "$PASSPHRASE",
  "rpcUrl": "$RPC_URL",
  "horizonUrl": "$HORIZON_URL",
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
echo "   Wrote deployments.$NETWORK.json."
if [ "$NETWORK" != "mainnet" ]; then
  echo "   Wrote apps/web/.env.local (contains the throwaway testnet admin key — gitignored)."
fi
echo "   Next: pnpm dev"
