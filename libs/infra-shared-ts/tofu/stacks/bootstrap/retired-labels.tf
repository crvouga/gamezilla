moved {
  from = module.repository.github_issue_label.this["needs-human"]
  to   = github_issue_label.retired["needs-human"]
}

removed {
  from = github_issue_label.retired
  lifecycle {
    destroy = false
  }
}
