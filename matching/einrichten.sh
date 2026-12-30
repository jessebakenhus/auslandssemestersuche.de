#!/bin/bash
# Liefert den Abgleich-Dienst nach AWS aus (Anleitung: aws/README.md). Erneut ausführen aktualisiert ihn.
#   ./einrichten.sh bauen   Image bauen und im Container prüfen, ohne AWS
#   ./einrichten.sh test    bauen, in die Testumgebung ausliefern und die Testseite veröffentlichen
#   ./einrichten.sh prod    genau das Image, das in der Testumgebung läuft, in die Produktion übernehmen
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=eu-central-1 AWS_PAGER=""
NAME=kursabgleich
STAND=$(git rev-parse --short=12 HEAD:./) # ändert sich nur, wenn sich matching/ ändert
ANFRAGE='{"uni":"UC Davis","modul":{"name":"Datenbanken"}}'
TEXT='{"text":"Es soll möglichst wenig kosten."}'

bauen() {
  for datei in daten/kurse.json daten/vektoren.npz modelle/ggml-org/Qwen3-Reranker-0.6B-Q8_0-GGUF/qwen3-reranker-0.6b-q8_0.gguf modelle/intfloat/multilingual-e5-small/model.safetensors; do
    [ -f "$datei" ] || { echo "Es fehlt: matching/$datei (siehe matching/README.md)"; exit 1; }
  done
  docker build --platform linux/arm64 --provenance=false -t "$NAME:$STAND" .
  echo "Image im Container prüfen"
  docker run --rm -d --name $NAME-probe --platform linux/arm64 --memory 3008m -p 9000:8080 "$NAME:$STAND" >/dev/null
  trap 'docker logs --tail 30 $NAME-probe; docker stop $NAME-probe >/dev/null' EXIT
  for fall in "/ $ANFRAGE" "/fokus $TEXT"; do
    antwort=$(jq -n --arg pfad "${fall%% *}" --arg body "${fall#* }" '{requestContext: {http: {method: "POST"}}, rawPath: $pfad, body: $body}' |
      curl -sS --fail --max-time 300 --retry 10 --retry-delay 1 --retry-all-errors -d @- http://localhost:9000/2015-03-31/functions/function/invocations)
    echo "$antwort" | jq -e '.statusCode == 200' >/dev/null || { echo "Falsche Antwort: $antwort"; exit 1; }
  done
  trap - EXIT
  docker stop $NAME-probe >/dev/null
}

ausgabe() { aws cloudformation describe-stacks --stack-name "$NAME-$1" --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue" --output text; }

ausliefern() { # Umgebung, Image mit Digest
  local grenze parallel=2
  grenze=$(aws lambda get-account-settings --query AccountLimit.ConcurrentExecutions --output text)
  if [ "$grenze" -le 10 ]; then
    parallel=0
    echo "Hinweis: Neue Konten erlauben keine eigene Begrenzung. Es gilt die Kontogrenze von $grenze gleichzeitigen Aufrufen."
  fi
  aws cloudformation deploy --stack-name "$NAME-$1" --template-file ../aws/umgebung.yaml \
    --parameter-overrides Umgebung="$1" Image="$2" Parallel=$parallel Speicher="${SPEICHER:-3008}"
  URL=$(ausgabe "$1" Adresse)
  echo "Probe, der erste Aufruf dauert länger"
  curl -sS --fail-with-body --max-time 150 --retry 2 -o /dev/null -w "Kurse: %{time_total} s\n" -H "content-type: application/json" -d "$ANFRAGE" "$URL"
  curl -sS --fail-with-body --max-time 150 --retry 2 -w "\nZiele: %{time_total} s\n" -H "content-type: application/json" -d "$TEXT" "${URL}fokus"
  echo "Adresse: $URL"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "url=$URL" >> "$GITHUB_OUTPUT"; fi
}

digest() { aws ecr describe-images --repository-name $NAME --image-ids imageTag="$1" --query "imageDetails[0].imageDigest" --output text; }

case "${1:-}" in
  bauen) bauen ;;
  test)
    [ -z "$(git status --porcelain .)" ] || { echo "In matching/ gibt es Änderungen ohne Commit. Erst committen, sonst passt das Image nicht zum Stand."; exit 1; }
    REGISTRY=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.$AWS_REGION.amazonaws.com
    if ! digest "test-$STAND" >/dev/null 2>&1; then
      bauen
      aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"
      docker tag "$NAME:$STAND" "$REGISTRY/$NAME:test-$STAND"
      docker push "$REGISTRY/$NAME:test-$STAND"
    fi
    ausliefern test "$REGISTRY/$NAME@$(digest "test-$STAND")"
    (cd .. && PUBLIC_ABGLEICH_URL=$URL npm run build:pages)
    aws s3 sync ../dist-pages "s3://$(ausgabe test Ablage)" --delete
    aws cloudfront create-invalidation --distribution-id "$(ausgabe test Verteilung)" --paths "/*" >/dev/null
    SEITE=$(ausgabe test Seite)
    curl -sS --fail --retry 5 --retry-all-errors -o /dev/null -o /dev/null "$SEITE" "${SEITE}methodik/"
    echo "Testseite: $SEITE" ;;
  prod)
    IMAGE=$(ausgabe test Image)
    PROD=prod-$(echo "${IMAGE#*sha256:}" | cut -c1-12)
    # Die Marke schützt das Image davor, mit alten Testständen aufgeräumt zu werden.
    if ! digest "$PROD" >/dev/null 2>&1; then
      MANIFEST=$(aws ecr batch-get-image --repository-name $NAME --image-ids imageDigest="${IMAGE#*@}" --query "images[0].imageManifest" --output text)
      aws ecr put-image --repository-name $NAME --image-tag "$PROD" --image-manifest "$MANIFEST" >/dev/null
    fi
    ausliefern prod "$IMAGE" ;;
  *) echo "Aufruf: $0 bauen|test|prod"; exit 1 ;;
esac
