output "gcp_project_number" {
  description = "Numeric Google Cloud project number."
  value       = data.google_project.this.number
}

output "play_workload_identity_provider" {
  description = "Full Workload Identity Provider resource name for PLAY_WORKLOAD_IDENTITY_PROVIDER."
  value       = google_iam_workload_identity_pool_provider.github.name
}

output "play_publisher_service_account" {
  description = "Service account email to grant Release to testing tracks permission in Google Play Console."
  value       = google_service_account.play_publisher.email
}
