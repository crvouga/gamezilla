import {
  for_each = var.global_imports.shared_data ? toset([var.shared_data.bucket]) : toset([])
  to       = cloudflare_r2_bucket.shared_data
  id       = "${var.shared_data.account_id}/${each.value}/default"
}
