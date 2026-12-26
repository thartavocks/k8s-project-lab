# Razdhan K8s Platform

[![CI](https://github.com/thartavocks/k8s-project-lab/actions/workflows/ci.yaml/badge.svg)](https://github.com/thartavocks/k8s-project-lab/actions/workflows/ci.yaml)
[![Security scan](https://github.com/thartavocks/k8s-project-lab/actions/workflows/security.yaml/badge.svg)](https://github.com/thartavocks/k8s-project-lab/actions/workflows/security.yaml)

**End-to-end GitOps platform on Kubernetes**: CI/CD (GitHub Actions + Argo CD), autoscaling (HPA), observability (Prometheus · Grafana · Blackbox), dan security scanning (Trivy · Gitleaks · Hadolint).

Workload contoh: Todo API (Node.js + Postgres) yang jalan di cluster k3s (Civo).

*Built by Razdhan Hadi Ilyasa*

---

## Arsitektur

```mermaid
flowchart LR
    dev([git push]) --> gh[(GitHub repo)]
    gh -->|app/ berubah| ci[GitHub Actions<br/>build + scan image]
    ci -->|push image| ghcr[(GHCR)]
    ci -->|update tag di k8s/| gh
    gh -->|security.yaml| sec[Gitleaks · Trivy · Hadolint]
    sec --> tab[GitHub Code scanning]

    subgraph cluster[Kubernetes cluster - k3s on Civo]
        argo[Argo CD] -->|sync k8s/| app[simple-api + Postgres]
        argo -->|sync monitoring/| mon[Prometheus · Grafana<br/>Alertmanager · Blackbox]
        hpa[HPA] -->|2-10 pod| app
        mon -->|scrape /metrics + probe endpoint| app
    end

    gh -->|dicek tiap 60 detik| argo
    ghcr -->|pull image| app
```

## Fitur

| Area | Yang dipakai |
|---|---|
| **CI** | GitHub Actions: build image, push ke GHCR, update tag manifest otomatis |
| **CD / GitOps** | Argo CD: auto-sync, prune, self-heal. Semua perubahan lewat Git |
| **Manifest** | Kustomize (app) · Helm chart (monitoring) |
| **Autoscaling** | HPA berbasis CPU (2-10 pod), dites pakai load generator |
| **Observability** | kube-prometheus-stack, ServiceMonitor `/metrics`, blackbox probe tiap endpoint, dashboard Grafana as code |
| **Security** | Secret scan (Gitleaks), SCA + IaC + image scan (Trivy), Dockerfile lint (Hadolint), multi-stage image tanpa npm |

## Struktur repo

```
app/                    Kode API (Node.js) + Dockerfile multi-stage
k8s/                    Manifest app (Kustomize): api, postgres, hpa
monitoring/
├── *-values.yaml       Setelan Helm chart kube-prometheus-stack & blackbox-exporter
└── manifests/          ServiceMonitor, Probe, dashboard Grafana (JSON)
argocd/                 Definisi Application Argo CD + patch polling
.github/workflows/      ci.yaml (build & deploy) · security.yaml (scan)
loadtest/               Load generator buat tes HPA (manual)
chart/                  WIP: versi Helm chart app (belum dipakai)
```

## Alur kerja

| Ubah | Yang terjadi |
|---|---|
| `app/` | CI build + scan image → update tag di `k8s/` → Argo CD rolling update |
| `k8s/` | Argo CD langsung sync (tanpa build) |
| `monitoring/` | Argo CD sync ulang stack monitoring / dashboard |
| Push apa pun | `security.yaml` jalan; hasil di tab **Security and quality → Code scanning** |

Rollback: `git revert <commit>` lalu push. Perubahan manual via `kubectl` dibalikin Argo CD (self-heal).

## Akses

```powershell
$env:KUBECONFIG = "<path-kubeconfig>"   # jangan taruh kubeconfig di repo

kubectl -n simple-app port-forward svc/simple-api 3000:80          # API         http://localhost:3000
kubectl -n argocd     port-forward svc/argocd-server 8080:443      # Argo CD     https://localhost:8080
kubectl -n monitoring port-forward svc/kps-grafana 3001:80         # Grafana     http://localhost:3001
kubectl -n monitoring port-forward svc/kps-prometheus 9090:9090    # Prometheus  http://localhost:9090
kubectl -n simple-app exec -it postgres-0 -- psql -U app -d appdb  # Database
```

<details>
<summary>Password login</summary>

```powershell
# Argo CD (user: admin)
$p = kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}"
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p))

# Grafana (user: admin), dari Secret buatan sendiri, nggak ada di Git
$p = kubectl -n monitoring get secret grafana-admin -o jsonpath="{.data.admin-password}"
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p))
```
</details>

## API

| Endpoint | Fungsi |
|---|---|
| `GET /` | Info app, versi, nama pod |
| `GET /stats` | Jumlah todo total & selesai |
| `GET` / `POST /todos` | List / tambah todo `{"title":"..."}` |
| `PATCH` / `DELETE /todos/:id` | Toggle selesai / hapus |
| `GET /healthz`, `/livez` | Health check (readiness / liveness) |
| `GET /metrics` | Metrics Prometheus |

## Monitoring

Grafana → folder **simple-app** → **simple-api - Health**:
- **Status app** UP/DOWN, jumlah endpoint UP, uptime 24 jam, pod siap
- **Per endpoint**: status, HTTP code, waktu respon (dicek blackbox tiap 30 detik)
- **Trafik per endpoint**: req/s, error 4xx/5xx, latency p95, restart container

Dashboard bawaan (node, pod, PVC, network) ada di folder **General**.

## Autoscaling

Pod ditambah kalau rata-rata CPU > 50% dari `requests.cpu` (50m). Min 2, max 10.

```powershell
kubectl -n simple-app get hpa simple-api -w     # pantau
kubectl apply  -f .\loadtest\loadgen.yaml       # kasih beban
kubectl delete -f .\loadtest\loadgen.yaml       # stop
```

## Setup dari nol (sekali aja)

1. Cluster Kubernetes + [Argo CD](https://argo-cd.readthedocs.io/en/stable/getting_started/) terpasang.
2. Repo & package GHCR di-set **public**.
3. Jalankan:
   ```powershell
   kubectl -n monitoring create secret generic grafana-admin --from-literal=admin-user=admin --from-literal=admin-password=<password>
   kubectl apply -f argocd/application.yaml
   kubectl apply -f argocd/monitoring.yaml
   kubectl -n argocd patch configmap argocd-cm --type merge --patch-file argocd/argocd-cm-patch.yaml
   kubectl -n argocd rollout restart statefulset argocd-application-controller
   ```

## Catatan

- Ini **lab / portfolio project**: password Postgres masih plaintext di `k8s/postgres.yaml`, dan akses masih lewat port-forward (belum ada Ingress).
- Data Prometheus & dashboard yang dibikin lewat UI Grafana hilang kalau pod restart (belum pakai PVC). Dashboard permanen disimpan di `monitoring/manifests/dashboards/`.
- Sebelum hapus cluster: `kubectl -n simple-app delete pvc --all` biar volume Civo nggak nyangkut & ditagih.

## Roadmap

- [ ] Hardening `securityContext` (non-root, read-only root filesystem)
- [ ] Security scan mode blokir (fail CI kalau ada CRITICAL/HIGH)
- [ ] Ingress + HTTPS (cert-manager)
- [ ] Alertmanager → Telegram
- [ ] Sealed Secrets buat password
