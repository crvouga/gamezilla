# Adoption of resources that existed before OpenTofu managed them. Each block
# is inert unless `var.imports` names an id for it (envs/<env>.tfvars.json);
# once a resource is in state its entry is deleted from the env file.

import {
  for_each = var.imports.foundation.r2_bucket == null ? toset([]) : toset([var.imports.foundation.r2_bucket])
  to       = module.object_store.cloudflare_r2_bucket.objects
  id       = each.value
}

import {
  for_each = var.imports.foundation.broker_dns == null ? toset([]) : toset([var.imports.foundation.broker_dns])
  to       = module.pubsub.cloudflare_dns_record.broker
  id       = each.value
}

import {
  for_each = toset(var.imports.foundation.secrets)
  to       = module.secrets.infisical_secret.managed[each.value]
  id       = "write-only:${var.infisical.project_id}:${var.env}:/:${each.value}"
}

# The previous Neki branch and roles stay at PlanetScale. Forget them so an
# apply does not drop a role the branch still references, and does not delete
# the branch. OpenTofu refuses a `from` address that contains an instance
# key, so the counted branches are forgotten as the whole resource. Postgres
# is a new database (`<project>-<suffix>-pg`), not a replacement of these.
removed {
  from = module.database.planetscale_neki_branch.production
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.database.planetscale_neki_branch.standard
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.database.planetscale_neki_role.migrate
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.database.planetscale_neki_role.app
  lifecycle {
    destroy = false
  }
}

removed {
  from = module.database.planetscale_neki_role.obs_read
  lifecycle {
    destroy = false
  }
}
