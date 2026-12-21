#!/bin/bash
# Build the image tagged with the current git commit and deploy it with Kustomize.
#   ./deploy.sh           push the image to Docker Hub, then deploy
#   ./deploy.sh --local   load the image straight into Minikube (no Docker Hub)
# The tag is set through a temporary overlay, so no tracked file changes and
# the repo stays clean after a deploy.
set -euo pipefail
cd "$(dirname "$0")"

IMAGE=cheebo1/login-app
NAMESPACE=login-app
LOCAL=false
[ "${1:-}" = "--local" ] && LOCAL=true

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Uncommitted changes found. Commit first."
  exit 1
fi

if ! kubectl get namespace "$NAMESPACE" >/dev/null 2>&1 \
  || ! kubectl -n "$NAMESPACE" get secret mongo-secret >/dev/null 2>&1; then
  echo "Secret mongo-secret not found in namespace $NAMESPACE. Create it first:"
  echo "  cp k8s/mongo-secret.example.yaml k8s/mongo-secret.yaml   # set strong values"
  echo "  kubectl apply -f k8s/namespace.yaml -f k8s/mongo-secret.yaml"
  exit 1
fi

TAG=$(git rev-parse --short HEAD)
echo "Deploying $IMAGE:$TAG"

docker build -t "$IMAGE:$TAG" ./sourcecode
if $LOCAL; then
  minikube image load "$IMAGE:$TAG"
else
  docker push "$IMAGE:$TAG"
fi

OVERLAY=$(mktemp -d "$PWD/.deploy-overlay.XXXXXX")   # git-ignored
trap 'rm -rf "$OVERLAY"' EXIT
cat > "$OVERLAY/kustomization.yaml" <<EOF
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../k8s
images:
  - name: $IMAGE
    newTag: "$TAG"
EOF

kubectl apply -k "$OVERLAY"
kubectl -n "$NAMESPACE" rollout status statefulset/mongo --timeout=180s
kubectl -n "$NAMESPACE" rollout status deployment/webapp-deployment --timeout=180s
