variable "gcp_project_id" {
  type        = string
  description = "Dedicated Google Cloud project ID for mobile Play Publisher API access."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.gcp_project_id))
    error_message = "gcp_project_id must be a valid Google Cloud project ID (6-30 lowercase letters, digits, or hyphens)."
  }
}

variable "github_owner" {
  type        = string
  description = "GitHub repository owner allowed to assume the Play publisher service account."
}

variable "github_repo" {
  type        = string
  description = "GitHub repository name allowed to assume the Play publisher service account."
}

variable "service_account_id" {
  type        = string
  default     = "mobile-play-publisher"
  description = "Service account ID created for Google Play Android Publisher API uploads."
}

variable "workload_identity_pool_id" {
  type        = string
  default     = "github-actions"
  description = "Workload Identity Pool ID for GitHub Actions OIDC federation."
}

variable "workload_identity_provider_id" {
  type        = string
  default     = "github-mobile-release"
  description = "Workload Identity Pool Provider ID restricted to the repository main branch mobile environments."
}

variable "github_environments" {
  type        = set(string)
  default     = ["mobile-internal", "mobile-production"]
  description = "GitHub Actions environments permitted to authenticate and receive Play publisher variables."
}

variable "manage_github_variables" {
  type        = bool
  default     = true
  description = "When true, writes PLAY_WORKLOAD_IDENTITY_PROVIDER and PLAY_PUBLISHER_SERVICE_ACCOUNT directly to the GitHub environments."
}
