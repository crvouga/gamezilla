terraform {
  required_providers {
    github = { source = "integrations/github" }
  }
}

variable "name" {
  type = string
}

variable "owner_is_organization" {
  type        = bool
  description = "True when GitHub will accept a change to allow_forking. A user-owned private repository returns HTTP 422 for that field."
}

variable "settings" {
  type = object({
    visibility      = string
    homepage_url    = string
    has_issues      = bool
    has_projects    = bool
    has_wiki        = bool
    has_discussions = bool
    allow_forking   = bool
  })
}

variable "variables" {
  type = map(string)
}

variable "environments" {
  type        = set(string)
  description = "Existing deployment environments, adopted without new approval gates."
}

variable "main_only_environments" {
  type        = set(string)
  description = "Environments (a subset of environments) that only the main branch may deploy to."
}

resource "github_repository" "this" {
  name                        = var.name
  visibility                  = var.settings.visibility
  homepage_url                = var.settings.homepage_url
  has_issues                  = var.settings.has_issues
  has_projects                = var.settings.has_projects
  has_wiki                    = var.settings.has_wiki
  has_discussions             = var.settings.has_discussions
  allow_forking               = var.owner_is_organization ? var.settings.allow_forking : null
  archive_on_destroy          = true
  archived                    = false
  is_template                 = false
  allow_auto_merge            = true
  allow_update_branch         = true
  delete_branch_on_merge      = true
  allow_merge_commit          = false
  allow_squash_merge          = true
  allow_rebase_merge          = false
  merge_commit_title          = "PR_TITLE"
  merge_commit_message        = "PR_BODY"
  squash_merge_commit_title   = "PR_TITLE"
  squash_merge_commit_message = "PR_BODY"
  web_commit_signoff_required = false

  security_and_analysis {
    secret_scanning {
      status = var.settings.visibility == "public" ? "enabled" : "disabled"
    }
    secret_scanning_push_protection {
      status = var.settings.visibility == "public" ? "enabled" : "disabled"
    }
  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [description, topics]
  }
}

resource "github_branch_default" "main" {
  repository = github_repository.this.name
  branch     = "main"
}

locals {
  required_checks = [for check_file in fileset("${path.module}/required-checks", "*.json") : jsondecode(file("${path.module}/required-checks/${check_file}"))]
}

resource "github_repository_ruleset" "main" {
  name        = "main"
  repository  = github_repository.this.name
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["refs/heads/main"]
      exclude = []
    }
  }

  rules {
    creation                = true
    deletion                = true
    non_fast_forward        = true
    required_linear_history = true

    pull_request {
      required_approving_review_count   = 0
      dismiss_stale_reviews_on_push     = true
      require_last_push_approval        = false
      required_review_thread_resolution = true
      require_code_owner_review         = false
      allowed_merge_methods             = ["squash"]
    }

    required_status_checks {
      strict_required_status_checks_policy = true
      dynamic "required_check" {
        for_each = { for check in local.required_checks : check.context => check }
        content {
          context        = required_check.value.context
          integration_id = required_check.value.integration_id
        }
      }
    }

    dynamic "merge_queue" {
      for_each = var.owner_is_organization ? [1] : []
      content {
        check_response_timeout_minutes    = 45
        grouping_strategy                 = "ALLGREEN"
        max_entries_to_build              = 4
        max_entries_to_merge              = 4
        merge_method                      = "SQUASH"
        min_entries_to_merge              = 1
        min_entries_to_merge_wait_minutes = 1
      }
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "github_repository_ruleset" "release_tags" {
  name        = "release-tags"
  repository  = github_repository.this.name
  target      = "tag"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["refs/tags/release-*"]
      exclude = []
    }
  }

  bypass_actors {
    actor_id    = 5
    actor_type  = "RepositoryRole"
    bypass_mode = "always"
  }

  rules {
    deletion = true
    update   = true
  }
}

resource "github_repository_ruleset" "archive" {
  name        = "recovery-tags"
  repository  = github_repository.this.name
  target      = "tag"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["refs/tags/recovery/*"]
      exclude = []
    }
  }

  rules {
    deletion = true
    update   = true
  }
}

locals {
  labels = { for label_file in fileset("${path.module}/labels", "*.json") : jsondecode(file("${path.module}/labels/${label_file}")).name => jsondecode(file("${path.module}/labels/${label_file}")) }
}

resource "github_issue_label" "this" {
  for_each = local.labels

  repository  = github_repository.this.name
  name        = each.key
  color       = each.value.color
  description = each.value.description
}

resource "github_actions_variable" "this" {
  for_each = var.variables

  repository    = github_repository.this.name
  variable_name = each.key
  value         = each.value
}
