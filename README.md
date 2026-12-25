# simple-app

Todo API (Node.js + Express) + Postgres di Kubernetes, pakai CI/CD GitOps:

```
git push (app/) ──► GitHub Actions ──► build image ──► push ke GHCR
                                   └─► update tag di k8s/kustomization.yaml (commit)
                                                   │
Argo CD (di cluster) ◄── watch repo ───────────────┘ ──► sync ke cluster
```

## Struktur

```
app/                    # source code API + Dockerfile
k8s/                    # manifest Kubernetes (dibaca Argo CD)
argocd/application.yaml # definisi Application Argo CD
.github/workflows/      # CI GitHub Actions
```

## API

| Method | Path          | Fungsi                 |
|--------|---------------|------------------------|
| GET    | `/`           | info app + nama pod    |
| GET    | `/healthz`    | readiness (cek DB)     |
| GET    | `/todos`      | list todo              |
| POST   | `/todos`      | tambah `{"title":".."}`|
| PATCH  | `/todos/:id`  | toggle done            |
| DELETE | `/todos/:id`  | hapus                  |
