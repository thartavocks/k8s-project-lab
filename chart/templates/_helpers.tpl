{{/*
File yang diawali "_" nggak dirender jadi manifest.
Isinya "fungsi" (named template) yang dipanggil pakai {{ include "nama" . }}
*/}}

{{/* Label standar buat metadata semua resource */}}
{{- define "simple-app.labels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end }}
