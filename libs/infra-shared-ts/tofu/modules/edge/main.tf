terraform {
  required_providers {
    cloudflare = { source = "cloudflare/cloudflare" }
  }
}

variable "account_id" {
  type = string
}

variable "zone_id" {
  type = string
}

variable "domains" {
  type        = map(object({ hostname = string, service = string }))
  description = "Logical name → { hostname, Worker script name }. The script is set when the domain is created; after that the release moves a hostname to a renamed Worker (apps/product-ts/scripts/deploy.ts), because replacing the domain here would take the hostname offline."
}

resource "cloudflare_workers_custom_domain" "this" {
  for_each = var.domains

  account_id = var.account_id
  zone_id    = var.zone_id
  hostname   = each.value.hostname
  service    = each.value.service

  lifecycle {
    ignore_changes = [service]
  }
}
