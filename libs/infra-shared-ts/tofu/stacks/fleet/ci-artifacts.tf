removed {
  from = cloudflare_r2_bucket.ci_artifacts
  lifecycle {
    destroy = false
  }
}

removed {
  from = cloudflare_r2_bucket_lifecycle.ci_artifacts
  lifecycle {
    destroy = false
  }
}
