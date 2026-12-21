# Node.js Login App on Kubernetes

A small Node.js + MongoDB login app, deployed to Minikube with Kustomize: a hardened
non-root container, a separate least-privilege database user, health checks, two web
replicas, a CI pipeline with a vulnerability scan, and Secrets kept out of git.

## 🏗️ Architecture

```
Browser ──► webapp-service (NodePort 30100)
              └─► webapp-deployment, 2 replicas (Node 22, non-root)
                    initContainer create-user: creates/updates the web login user
                    │ connects as the app's own MongoDB user (readWrite on one database)
                    ▼
            mongodb-service (headless) ──► StatefulSet mongo (mongo:7.0, non-root)
                                             └─ 1Gi PersistentVolumeClaim at /data/db
```

Everything runs in the `login-app` namespace with standard `app.kubernetes.io/*` labels.

- **Deployment**: the web app, 2 replicas, with a PodDisruptionBudget so at least one stays up.
- **StatefulSet**: MongoDB with a persistent volume, so data survives pod restarts.
- **Services**: `NodePort` for external access; headless Service for internal DB discovery.
- **initContainer**: `createuser.js` runs before the server in each pod and makes sure the
  web login user exists with the password from the Secret.
- **Health checks**: `/readyz` (ready only while the database is connected) and `/healthz`
  (process is up), used by the readiness and liveness probes. MongoDB has its own probes.

## 🔒 Security

- **Three separate credentials** in one Secret:
  - MongoDB **root** user: only the MongoDB pod gets it.
  - The app's **own MongoDB user**: `readWrite` on `simple-login-app` only, created by
    `k8s/mongo-init.js` when MongoDB first starts.
  - The **web login** user: only the initContainer gets its password.
- **Non-root containers**: `USER node` in the Dockerfile and a `securityContext` (no privilege
  escalation, all Linux capabilities dropped, read-only root filesystem, seccomp).
- **Passwords**: bcrypt-hashed in MongoDB and never logged. Failed logins always answer
  "Invalid username or password", so they don't reveal which usernames exist.
- **No query injection**: form fields are parsed as plain strings, so input like
  `username[$ne]=x` can't become a MongoDB query.
- **Secrets stay out of git**: only `k8s/mongo-secret.example.yaml` is committed.
- **Image scan**: CI fails on fixable HIGH or CRITICAL vulnerabilities (Trivy). npm is removed
  from the final image, since the app only needs `node`.

## 📦 Image

- `node:22-slim` base, production dependencies only (`npm ci --omit=dev`).
- **83 MB** compressed (the download size Docker Hub shows), 266 MB unpacked.

## 📁 Files

| Path | What it is |
|---|---|
| `sourcecode/app.js` | Express routes (login form, login, health endpoints) |
| `sourcecode/server.js` | Connects to MongoDB and starts the server |
| `sourcecode/createuser.js` | Creates/updates the web login user (initContainer) |
| `sourcecode/test/` | API tests (Jest + Supertest), no database needed |
| `k8s/kustomization.yaml` | Lists the manifests, namespace, labels and image tag |
| `k8s/mongo.yaml` | MongoDB StatefulSet, volume and headless Service |
| `k8s/webapp.yaml` | Web app Deployment, NodePort Service and PodDisruptionBudget |
| `k8s/mongo-init.js` | Creates the app's MongoDB user on first start |
| `k8s/mongo-secret.example.yaml` | Template for the Secret (the real one is git-ignored) |
| `deploy.sh` | Builds, tags with the git commit and deploys |
| `.github/workflows/ci.yml` | Test → build → Trivy scan → push to Docker Hub |

## Tech Stack

Node.js 22 · Express 5 · MongoDB 7 · Mongoose · bcryptjs · Docker · Kubernetes · Kustomize ·
Jest + Supertest · GitHub Actions · Trivy

---

## 🚀 Getting Started

### 1. Start Minikube
```bash
minikube start
```

### 2. Create the Secret
```bash
cp k8s/mongo-secret.example.yaml k8s/mongo-secret.yaml   # set strong passwords in it
chmod 600 k8s/mongo-secret.yaml
kubectl apply -f k8s/namespace.yaml -f k8s/mongo-secret.yaml
```

### 3. Deploy
```bash
./deploy.sh            # build, push to Docker Hub, deploy
./deploy.sh --local    # or: build and load into Minikube, no Docker Hub
```
`deploy.sh` tags the image with the current git commit and sets that tag through a
temporary Kustomize overlay, so the repo stays clean after a deploy.

### 4. Open the app
```bash
minikube service webapp-service -n login-app
```

### 5. Check status and logs
```bash
kubectl -n login-app get all
kubectl -n login-app logs -l app.kubernetes.io/name=webapp -c create-user   # login user created?
kubectl -n login-app logs -l app.kubernetes.io/name=webapp                  # server logs
```

#### Restart
```bash
kubectl -n login-app rollout restart deployment webapp-deployment
kubectl -n login-app delete pod mongo-0
```

### 6. Change the credentials
- **Web login password**: change `login-password` in `k8s/mongo-secret.yaml`, apply it, and
  restart the web app. The initContainer updates the stored password.
- **MongoDB passwords**: MongoDB only creates its users when its volume is empty, so change
  them in MongoDB first, then in the Secret:
  ```bash
  # App user (same for the root user, with mongo-root-* and the admin database)
  kubectl -n login-app exec -it mongo-0 -- mongosh -u root -p ROOT_PASSWORD --authenticationDatabase admin \
    --eval 'db.getSiblingDB("simple-login-app").changeUserPassword("login-app", "NEW_PASSWORD")'
  # Put the same password in k8s/mongo-secret.yaml, then:
  kubectl apply -f k8s/mongo-secret.yaml
  kubectl -n login-app rollout restart deployment webapp-deployment
  ```
- **Start over** (deletes all data):
  `kubectl -n login-app delete statefulset mongo && kubectl -n login-app delete pvc mongo-data-mongo-0`,
  then `./deploy.sh` again.

## 🧪 Tests and local run

```bash
cd sourcecode
npm ci && npm test                 # API tests, no database needed

cp .env.example .env               # set your own values
docker compose up --build          # app + MongoDB on http://localhost:3000
```

## ⚙️ CI (GitHub Actions)

On every push and pull request: install, run the tests, check the manifests render, build the
image and scan it with Trivy. On `main` it also pushes `cheebo1/login-app:<commit>` and
`:latest` to Docker Hub, once these repository secrets are set:
`DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (a Docker Hub access token).

## 🔐 Secrets and encryption at rest

Base64 in a Secret is encoding, not encryption: anyone with `kubectl get secret` access can
read it. **Encryption at rest** keeps Secrets encrypted inside etcd, so a copy of the etcd data
or a backup doesn't reveal them. On Minikube:

```bash
# Encryption config with a secretbox key; Minikube copies ~/.minikube/files into the node on start
mkdir -p ~/.minikube/files/var/lib/minikube/certs/encryption
# ...write an EncryptionConfiguration to config.yaml there (see the Kubernetes docs)
minikube start --extra-config=apiserver.encryption-provider-config=/var/lib/minikube/certs/encryption/config.yaml
# Rewrite existing Secrets so they are stored encrypted
kubectl get secrets -A -o json | kubectl replace -f -
```

On Minikube the key sits on the same machine as etcd. In production, use a KMS provider
(for example AWS KMS or Google Cloud KMS) so the key lives elsewhere.
