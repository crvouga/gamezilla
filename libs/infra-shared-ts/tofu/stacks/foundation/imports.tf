import {
  for_each = var.imports.foundation.r2_bucket == null ? toset([]) : toset([var.imports.foundation.r2_bucket])
  to       = module.object_store.cloudflare_r2_bucket.objects
  id       = each.value
}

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
