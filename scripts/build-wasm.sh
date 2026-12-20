#!/usr/bin/env bash
# Build all Bastione contracts (including the vault v2 variant) into ./wasm.
set -euo pipefail
cd "$(dirname "$0")/.."

OUT="wasm"
rm -rf "$OUT"
mkdir -p "$OUT/v1" "$OUT/v2"

echo "▸ Building mldsa-verifier, policy, factory, registry…"
for pkg in bastione-mldsa-verifier bastione-policy bastione-factory bastione-registry; do
  stellar contract build --package "$pkg" --out-dir "$OUT" >/dev/null
done

echo "▸ Building bastione-vault (v1)…"
stellar contract build --package bastione-vault --out-dir "$OUT/v1" >/dev/null
cp "$OUT/v1/bastione_vault.wasm" "$OUT/bastione_vault_v1.wasm"

echo "▸ Building bastione-vault (v2, --features v2)…"
stellar contract build --package bastione-vault --features v2 --out-dir "$OUT/v2" >/dev/null
cp "$OUT/v2/bastione_vault.wasm" "$OUT/bastione_vault_v2.wasm"

rm -rf "$OUT/v1" "$OUT/v2"

echo "✅ WASM build complete:"
shasum -a 256 "$OUT"/*.wasm
