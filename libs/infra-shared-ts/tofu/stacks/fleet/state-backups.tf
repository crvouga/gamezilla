# Expiry for the state bucket (created by bootstrap). Every apply that changes
# a stack first copies its state to `backups/<stack>/<env>/<timestamp>.tfstate`
# (libs/infra-server-ts/scripts/state-backup.ts), and nothing deleted them, so
# they piled up for ever. A backup is a rollback point for a bad apply, needed
# within days, so it expires after 14 days. The live state objects
# (`<stack>/<env>.tfstate`) and their locks are outside the prefix and never
# expire. A lifecycle configuration replaces R2's default rule, so the default
# abort of incomplete multipart uploads is restated here.
#
# Fleet owns it, not bootstrap, so Release applies it: bootstrap is applied
# only by a person.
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
