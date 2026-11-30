export const ObservabilitySecretName = {
  grafanaCloudApiToken: 'GRAFANA_CLOUD_API_TOKEN',
  collectorUrl: 'OBSERVABILITY_COLLECTOR_URL',
  logsUrl: 'OBSERVABILITY_LOGS_URL',
  metricsUrl: 'OBSERVABILITY_METRICS_URL',
  collectorUser: 'OBSERVABILITY_COLLECTOR_USER',
  collectorToken: 'OBSERVABILITY_COLLECTOR_TOKEN',
  tempoUrl: 'OBS_TEMPO_URL',
  tempoUser: 'OBS_TEMPO_USER',
  tempoToken: 'OBS_TEMPO_TOKEN',
  lokiUrl: 'OBS_LOKI_URL',
  lokiUser: 'OBS_LOKI_USER',
  prometheusUrl: 'OBS_PROMETHEUS_URL',
  prometheusUser: 'OBS_PROMETHEUS_USER',
  readonlyDatabaseUrl: 'OBS_READONLY_DATABASE_URL',
} as const;

export type ObservabilitySecretKey =
  (typeof ObservabilitySecretName)[keyof typeof ObservabilitySecretName];
