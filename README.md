# simple-app

Todo API (Node.js + Postgres) di Kubernetes (k3s, Civo) dengan **GitOps**, **autoscaling**, dan **monitoring**.

```
push app/ ─► GitHub Actions ─► build image ─► GHCR
                           └─► update tag di k8s/ ─┐
push k8s/ ─────────────────────────────────────────┤
                                                   ▼
                              Argo CD (cek Git tiap 60 detik) ─► cluster
                                                   │
                    HPA (2–10 pod) ◄── CPU ──── Prometheus ──► Grafana
```

## Isi repo

| Folder / file | Fungsi |
|---|---|
| `app/` | Kode API + Dockerfile. Ada `/metrics` buat Prometheus |
| `k8s/` | Manifest app (Kustomize). **Ini yang di-deploy Argo CD** |
| `k8s/dashboards/` | Dashboard Grafana (JSON → ConfigMap) |
| `monitoring/` | Setelan Helm chart kube-prometheus-stack |
| `argocd/` | Definisi Application Argo CD + patch polling |
| `loadtest/` | Generator beban buat tes HPA (manual, bukan GitOps) |
| `chart/` | WIP: versi Helm chart app ini, **belum dipakai** |

## Cara ubah sesuatu

| Mau ubah | Edit | Hasil |
|---|---|---|
| Kode API | `app/` | CI build image baru → Argo CD deploy |
| Env, resource, Service | `k8s/api.yaml` | Argo CD langsung deploy |
| Batas autoscaling | `k8s/hpa.yaml` | Argo CD langsung deploy |
| Dashboard | `k8s/dashboards/simple-api.json` | Grafana reload otomatis |
| Setelan monitoring | `monitoring/kube-prometheus-stack-values.yaml` | Argo CD sync ulang stack |

Aturan: **ubah lewat Git, bukan `kubectl edit`** — Argo CD (selfHeal) bakal balikin perubahan manual.
Rollback: `git revert <commit>` lalu push.

## Akses (port-forward)

```powershell
$env:KUBECONFIG = "<path-kubeconfig>"   # jangan taruh kubeconfig di repo ini

kubectl -n simple-app port-forward svc/simple-api 3000:80        # API      http://localhost:3000
kubectl -n argocd     port-forward svc/argocd-server 8080:443    # Argo CD  https://localhost:8080
kubectl -n monitoring port-forward svc/kps-grafana 3001:80       # Grafana  http://localhost:3001
kubectl -n monitoring port-forward svc/kps-prometheus 9090:9090  # Prometheus http://localhost:9090
kubectl -n simple-app exec -it postgres-0 -- psql -U app -d appdb   # Database
```

<details>
<summary>Password login</summary>

```powershell
# Argo CD (user: admin)
$p = kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}"
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p))

# Grafana (user: admin) — dari Secret buatan sendiri, nggak ada di Git
$p = kubectl -n monitoring get secret grafana-admin -o jsonpath="{.data.admin-password}"
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p))
```
</details>

## API

| Endpoint | Fungsi |
|---|---|
| `GET /` | Info app, versi, nama pod |
| `GET /stats` | Jumlah todo total & selesai |
| `GET/POST /todos` | List / tambah todo `{"title":"..."}` |
| `PATCH/DELETE /todos/:id` | Toggle selesai / hapus |
| `GET /healthz`, `/livez` | Health check (dipakai Kubernetes) |
| `GET /metrics` | Metrics Prometheus |

## Autoscaling (HPA)

Pod ditambah kalau rata-rata CPU **> 50% dari `requests.cpu` (50m)**, min 2, max 10, turun lagi setelah 60 detik sepi.

```powershell
kubectl -n simple-app get hpa simple-api -w        # pantau
kubectl apply  -f .\loadtest\loadgen.yaml          # kasih beban
kubectl delete -f .\loadtest\loadgen.yaml          # stop beban
```

## Monitoring

- Stack: **kube-prometheus-stack** (ns `monitoring`), di-deploy Argo CD dari [`argocd/monitoring.yaml`](argocd/monitoring.yaml).
- Prometheus scrape `simple-api` lewat [`k8s/servicemonitor.yaml`](k8s/servicemonitor.yaml).
- Grafana → folder **simple-app** → dashboard **simple-api**: trafik, latency, error, HPA, CPU/RAM, volume Postgres.
- Dashboard bawaan (node, pod, PVC, dll) ada di folder **General**.

## Setup manual (sekali aja, nggak lewat Git)

```powershell
kubectl apply -f argocd/application.yaml          # app
kubectl apply -f argocd/monitoring.yaml           # monitoring
kubectl -n argocd patch configmap argocd-cm --type merge --patch-file argocd/argocd-cm-patch.yaml
kubectl -n argocd rollout restart statefulset argocd-application-controller
kubectl -n monitoring create secret generic grafana-admin --from-literal=admin-user=admin --from-literal=admin-password=<password>
```

## Catatan

- Password Postgres plaintext di `k8s/postgres.yaml` — **cuma buat lab**.
- Image GHCR harus **public** biar cluster bisa pull.
- Data Prometheus & dashboard yang dibikin lewat UI Grafana **hilang kalau pod restart** (belum pakai PVC). Simpan dashboard di `k8s/dashboards/`.
- Sebelum hapus cluster: hapus PVC (`kubectl -n simple-app delete pvc --all`) biar volume Civo nggak nyangkut & ditagih.
