# simple-app

Todo API (Node.js + Express) + Postgres di Kubernetes (k3s di Civo), dengan CI/CD GitOps dan autoscaling (HPA).

```
git push (app/) ──► GitHub Actions ──► build image ──► push ke GHCR
                                   └─► update tag di k8s/kustomization.yaml (commit bot)
                                                   │
Argo CD (di cluster) ◄── polling repo tiap ~3 menit ┘ ──► sync k8s/ ke cluster
                                                            │
                                     HPA ──► atur jumlah pod simple-api (2–10) sesuai CPU
```

## Struktur

```
app/                       # source code API + Dockerfile
k8s/                       # manifest Kubernetes (Kustomize) — INI yang dibaca Argo CD
├── kustomization.yaml     #   daftar resource + image/tag (tag di-update CI)
├── namespace.yaml
├── postgres.yaml          #   Secret + Service + StatefulSet (PVC 5Gi)
├── api.yaml               #   Deployment + Service simple-api (tanpa `replicas`, diatur HPA)
└── hpa.yaml               #   HorizontalPodAutoscaler simple-api
loadtest/loadgen.yaml      # generator beban buat tes HPA (apply manual, bukan bagian Argo CD)
argocd/application.yaml    # definisi Application Argo CD (path: k8s, auto-sync + prune + selfHeal)
.github/workflows/ci.yaml  # CI: build + push image, update tag di k8s/
chart/                     # WIP: versi Helm chart — BELUM dipakai (Argo CD & CI masih ke k8s/)
```

## Alur deploy

| Yang diubah | CI jalan? | Yang terjadi |
|---|---|---|
| `app/**` (kode) | ✅ | Build image `sha-<commit>` → bot update `newTag` di `k8s/kustomization.yaml` → Argo CD rolling update |
| `k8s/**` (manifest) | ❌ | Argo CD langsung apply pakai image yang ada |
| `.github/workflows/ci.yaml` | ✅ | CI jalan buat ngetes workflow |
| Lainnya (README, `chart/`, `loadtest/`) | ❌ | Nggak ada efek ke cluster |

- Argo CD cek repo tiap ~3 menit. Mau langsung: klik **Refresh** di UI, atau
  ```powershell
  kubectl -n argocd annotate application simple-app argocd.argoproj.io/refresh=normal --overwrite
  ```
- Perubahan manual di cluster (`kubectl edit/scale/delete`) bakal dibalikin Argo CD (selfHeal). Ubah lewat Git.
- Rollback: `git revert <commit>` lalu push.

## API

| Method | Path          | Fungsi                              |
|--------|---------------|-------------------------------------|
| GET    | `/`           | info app, versi (`APP_VERSION`), nama pod |
| GET    | `/stats`      | jumlah todo total & done + nama pod |
| GET    | `/livez`      | liveness (proses hidup)             |
| GET    | `/healthz`    | readiness (cek DB)                  |
| GET    | `/todos`      | list todo                           |
| POST   | `/todos`      | tambah `{"title":".."}`             |
| PATCH  | `/todos/:id`  | toggle done                         |
| DELETE | `/todos/:id`  | hapus                               |

## Akses

Set kubeconfig dulu (file kubeconfig **jangan** ditaruh di repo ini):
```powershell
$env:KUBECONFIG = "<path-ke-kubeconfig>"
```

**API**
```powershell
kubectl -n simple-app port-forward svc/simple-api 3000:80
Invoke-RestMethod http://localhost:3000/
Invoke-RestMethod http://localhost:3000/todos -Method Post -ContentType "application/json" -Body '{"title":"halo"}'
```

**Postgres** (user `app`, db `appdb`)
```powershell
# tanpa port-forward
kubectl -n simple-app exec -it postgres-0 -- psql -U app -d appdb

# atau lewat port-forward (pakai port lain kalau 5432 lokal kepakai)
kubectl -n simple-app port-forward svc/postgres 5433:5432
psql -h 127.0.0.1 -p 5433 -U app -d appdb
```

**Shell ke pod API** (image Alpine → pakai `sh`, bukan `bash`)
```powershell
kubectl -n simple-app exec -it deploy/simple-api -- sh
```

**Argo CD UI**
```powershell
kubectl -n argocd port-forward svc/argocd-server 8080:443   # buka https://localhost:8080, user: admin
$p = kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}"
[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p))
```

## Autoscaling (HPA)

Setelan di [`k8s/hpa.yaml`](k8s/hpa.yaml):

| Setting | Nilai | Arti |
|---|---|---|
| `minReplicas` / `maxReplicas` | 2 / 10 | batas jumlah pod |
| `averageUtilization` | 50% | dari `requests.cpu` (50m) → scale up kalau rata-rata > 25m per pod |
| `scaleDown.stabilizationWindowSeconds` | 60 | nunggu 60 detik sebelum scale down (default 300) |

Rumus: `replica = ceil(replica_sekarang × CPU_sekarang / target)`.
Butuh metrics-server (bawaan k3s) dan `resources.requests.cpu` di Deployment.

**Tes HPA**
```powershell
# terminal 1 — pantau
kubectl -n simple-app get hpa simple-api -w

# terminal 2 — kasih beban
kubectl apply -f .\loadtest\loadgen.yaml
kubectl -n simple-app top pods
kubectl -n simple-app describe hpa simple-api   # liat Events: alasan scale

# selesai — matiin beban, replica turun ke 2 setelah ~60 detik
kubectl delete -f .\loadtest\loadgen.yaml
```

## Catatan

- Password Postgres plaintext di `k8s/postgres.yaml` — **cuma buat lab**.
- PVC Postgres = volume Civo berbayar. Sebelum hapus cluster: hapus Application Argo CD lalu `kubectl -n simple-app delete pvc --all`.
- Image GHCR harus **public** (atau pasang `imagePullSecret`) supaya cluster bisa pull.
