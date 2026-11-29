# The retired CI artifacts bucket. CI hands files between jobs as GitHub
# Actions artifacts again: the repository is public, so their storage is free,
# while the bucket's storage and writes were billed. Its token and the
# `CI_ARTIFACTS_*` secrets are destroyed.
#
# A bucket is stateful, so it leaves state without being deleted, and so does
# its expiry rule (every key; the uploads were single PUTs, so no multipart
# parts linger). Nothing has written to it since the token was destroyed on
# 2026-11-23. Its rule was shortened to one day by hand to drain it, and a
# person deletes the empty bucket in the Cloudflare dashboard; neither is in
# state, so neither drifts. These blocks are then inert.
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
