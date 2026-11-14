#!/bin/bash
set -e

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Uncommitted changes found. Commit first."
  exit 1
fi

TAG=$(git rev-parse --short HEAD)
echo "Deploying tag: $TAG"

docker build -t cheebo1/login-app:$TAG ./sourcecode
docker push cheebo1/login-app:$TAG

sed -i "s|image: cheebo1/login-app:.*|image: cheebo1/login-app:$TAG|" webapp.yaml
kubectl apply -f webapp.yaml
kubectl rollout status deployment/webapp-deployment
