locals {
  github_repository = "${var.github_owner}/${var.github_repo}"
  required_apis = toset([
    "androidpublisher.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
  ])
  environment_condition = join(
    " || ",
    [for env in sort(tolist(var.github_environments)) : "assertion.environment == '${env}'"]
  )
  target_github_environments = var.manage_github_variables ? var.github_environments : toset([])
}

data "google_project" "this" {
  project_id = var.gcp_project_id
}

resource "google_project_service" "required" {
  for_each = local.required_apis

  project            = var.gcp_project_id
  service            = each.value
  disable_on_destroy = false
}

resource "google_service_account" "play_publisher" {
  project      = var.gcp_project_id
  account_id   = var.service_account_id
  display_name = "Mobile Play Publisher (${var.github_repo})"
  description  = "Least-privilege GitHub Actions OIDC service account for Google Play internal testing and promotion."

  depends_on = [google_project_service.required]
}

resource "google_iam_workload_identity_pool" "github" {
  project                   = var.gcp_project_id
  workload_identity_pool_id = var.workload_identity_pool_id
  display_name              = "GitHub Actions"
  description               = "OIDC identity pool for ${local.github_repository} mobile releases."

  depends_on = [google_project_service.required]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  project                            = var.gcp_project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = var.workload_identity_provider_id
  display_name                       = "GitHub Actions (${var.github_repo})"
  description                        = "Trusts only ${local.github_repository} refs/heads/main mobile deployment environments."

  attribute_mapping = {
    "google.subject"        = "assertion.sub"
    "attribute.repository"  = "assertion.repository"
    "attribute.environment" = "assertion.environment"
    "attribute.ref"         = "assertion.ref"
  }

  attribute_condition = "assertion.repository == '${local.github_repository}' && assertion.ref == 'refs/heads/main' && (${local.environment_condition})"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account_iam_member" "github_wif" {
  service_account_id = google_service_account.play_publisher.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${local.github_repository}"
}

resource "github_actions_environment_variable" "play_workload_identity_provider" {
  for_each = local.target_github_environments

  repository    = var.github_repo
  environment   = each.value
  variable_name = "PLAY_WORKLOAD_IDENTITY_PROVIDER"
  value         = google_iam_workload_identity_pool_provider.github.name
}

resource "github_actions_environment_variable" "play_publisher_service_account" {
  for_each = local.target_github_environments

  repository    = var.github_repo
  environment   = each.value
  variable_name = "PLAY_PUBLISHER_SERVICE_ACCOUNT"
  value         = google_service_account.play_publisher.email
}
