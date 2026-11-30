#!/usr/bin/env bash
# check-semaforo-palette.sh — Regua D-TOKEN-SEMAFORO (ME-1.25).
# Proibe hex cru de semaforo (#16A34A / #F2A900 / #DC2626) em CODIGO e
# classes Tailwind de atencao (amber-* / yellow-*) na arvore UI
# (src/app, src/components, src/lib), fora do arquivo de tokens canonico.
# Comentarios puros (linha iniciada por //, * ou /*) sao ignorados: eles
# documentam origem, nao criam ponto de verdade paralelo.
# PDFs (src/server/pdf-templates) ficam fora por ora: debito
# D-TOKEN-SEMAFORO-PDF.
set -o pipefail
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT" || exit 2

TOKENS_FILE="src/lib/design-tokens/colors.ts"
DIRS="src/app src/components src/lib"

HEX=$(grep -rnE "#(16A34A|F2A900|DC2626)" $DIRS --include="*.ts" --include="*.tsx" \
  | grep -vF "$TOKENS_FILE" \
  | grep -vE "^[^:]+:[0-9]+:[[:space:]]*(//|\*|/\*)" || true)
TW=$(grep -rnE "\b(amber|yellow)-[0-9]{2,3}\b" $DIRS --include="*.ts" --include="*.tsx" || true)

RC=0
if [ -n "$HEX" ]; then
  echo "FAIL: hex cru de semaforo em codigo fora de $TOKENS_FILE:"
  echo "$HEX"
  RC=1
fi
if [ -n "$TW" ]; then
  echo "FAIL: classe Tailwind de atencao (amber-*/yellow-*) proibida:"
  echo "$TW"
  RC=1
fi
if [ "$RC" -eq 0 ]; then
  echo "PASS: paleta de semaforo canonica (sem hex cru nem amber/yellow na UI)"
fi
exit $RC
