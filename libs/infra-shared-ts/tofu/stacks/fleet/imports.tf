# These variables were already published to GitHub before this stack managed them.
import {
  for_each = toset([
    "SHARED_DATA_BUCKET",
    "SHARED_DATA_ENDPOINT",
    "SHARED_DATA_REGION",
  ])
  to = github_actions_environment_variable.shared_data[each.key]
  id = "${var.github.repo}:production:${each.key}"
}
