terraform {
  required_providers {
    grafana = { source = "grafana/grafana" }
  }
}

variable "slug" {
  type        = string
  description = "Globally unique stack slug → https://<slug>.grafana.net."
}

variable "region" {
  type = string
}

resource "grafana_cloud_stack" "this" {
  name              = var.slug
  slug              = var.slug
  region_slug       = var.region
  delete_protection = true

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [name, description, labels]
  }
}

output "id" {
  value = grafana_cloud_stack.this.id
}

output "url" {
  value = grafana_cloud_stack.this.url
}
