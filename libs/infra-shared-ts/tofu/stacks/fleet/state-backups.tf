resource "cloudflare_r2_bucket_lifecycle" "state" {
  account_id  = var.state.account_id
  bucket_name = var.state.bucket

  rules = [
    {
      id      = "expire-state-backups"
      enabled = true
      conditions = {
        prefix = "backups/"
      }
      delete_objects_transition = {
        condition = {
          type    = "Age"
          max_age = 14 * 86400
        }
      }
    },
    {
      id      = "abort-incomplete-multipart-uploads"
      enabled = true
      conditions = {
        prefix = ""
      }
      abort_multipart_uploads_transition = {
        condition = {
          type    = "Age"
          max_age = 7 * 86400
        }
      }
    },
  ]
}
