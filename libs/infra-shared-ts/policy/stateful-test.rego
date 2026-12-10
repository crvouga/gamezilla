package main

import rego.v1

change(type, actions) := {
	"address": sprintf("module.x.%s.this", [type]),
	"mode": "managed",
	"type": type,
	"change": {"actions": actions},
}

plan(changes, protection) := {
	"resource_changes": changes,
	"variables": {"protection": {"value": protection}},
}

test_bucket_delete_denied if {
	count(deny) == 1 with input as plan([change("cloudflare_r2_bucket", ["delete"])], "standard")
}

test_bucket_replace_denied if {
	count(deny) == 1 with input as plan([change("cloudflare_r2_bucket", ["delete", "create"])], "standard")
}

test_unknown_type_delete_denied if {
	count(deny) == 1 with input as plan([change("neon_project", ["delete"])], "standard")
}

test_token_replace_allowed if {
	count(deny) == 0 with input as plan([change("cloudflare_account_token", ["create", "delete"])], "standard")
}

test_bucket_update_allowed if {
	count(deny) == 0 with input as plan([change("cloudflare_r2_bucket", ["update"])], "production")
}

test_forget_allowed if {
	count(deny) == 0 with input as plan([change("cloudflare_r2_bucket", ["forget"])], "production")
}

test_data_source_ignored if {
	count(deny) == 0 with input as plan(
		[object.union(change("neon_project", ["delete"]), {"mode": "data"})],
		"production",
	)
}

test_production_mass_delete_denied if {
	changes := [
		change("cloudflare_dns_record", ["delete"]),
		change("cloudflare_dns_record", ["delete"]),
		change("cloudflare_dns_record", ["no-op"]),
	]
	count(deny) == 1 with input as plan(changes, "production")
}

test_production_active_slo_mass_delete_denied if {
	changes := [
		change("grafana_slo", ["delete"]),
		change("grafana_slo", ["delete"]),
		change("grafana_slo", ["delete"]),
	]
	count(deny) == 1 with input as plan(changes, "production")
}

test_production_mass_replace_allowed if {
	changes := [
		change("cloudflare_workers_custom_domain", ["delete", "create"]),
		change("cloudflare_workers_custom_domain", ["delete", "create"]),
		change("cloudflare_workers_custom_domain", ["create", "delete"]),
	]
	count(deny) == 0 with input as plan(changes, "production")
}

test_production_mass_replace_of_stateful_denied if {
	changes := [
		change("cloudflare_r2_bucket", ["delete", "create"]),
		change("cloudflare_r2_bucket", ["delete", "create"]),
	]
	count(deny) == 1 with input as plan(changes, "production")
}

test_standard_mass_delete_allowed if {
	changes := [
		change("cloudflare_dns_record", ["delete"]),
		change("cloudflare_dns_record", ["delete"]),
		change("cloudflare_dns_record", ["no-op"]),
	]
	count(deny) == 0 with input as plan(changes, "standard")
}

at(address, type, actions) := {
	"address": address,
	"mode": "managed",
	"type": type,
	"change": {"actions": actions},
}

drill_plan(changes) := object.union(plan(changes, "production"), {"restore_drill": true})

drill_copy_destroyed := [
	at("planetscale_postgres_branch.drill[0]", "planetscale_postgres_branch", ["delete"]),
	at("planetscale_postgres_branch_role.drill_read[0]", "planetscale_postgres_branch_role", ["delete"]),
]

test_restore_drill_deletes_its_copy if {
	count(deny) == 0 with input as drill_plan(drill_copy_destroyed)
}

test_restore_drill_replaces_its_copy if {
	count(deny) == 0 with input as drill_plan([at(
		"planetscale_postgres_branch.drill[0]",
		"planetscale_postgres_branch",
		["delete", "create"],
	)])
}

test_drill_addresses_outside_the_drill_denied if {
	count(deny) == 2 with input as plan(drill_copy_destroyed, "production")
}

test_restore_drill_never_deletes_production_branch if {
	production := [
		at("module.database.planetscale_postgres_branch.production[0]", "planetscale_postgres_branch", ["delete"]),
		at("module.database.planetscale_postgres_branch_role.app", "planetscale_postgres_branch_role", ["delete"]),
	]
	count(deny) == 2 with input as drill_plan(production)
}

test_production_branch_delete_denied if {
	count(deny) == 1 with input as plan(
		[at("module.database.planetscale_postgres_branch.production[0]", "planetscale_postgres_branch", ["delete"])],
		"production",
	)
}

importing(type, actions) := object.union(change(type, actions), {"change": {"actions": actions, "importing": {"id": "prod-us-west-0:kept"}}})

test_import_in_place_allowed if {
	changes := [
		importing("grafana_cloud_access_policy", ["no-op"]),
		importing("grafana_cloud_access_policy", ["update"]),
	]
	count(deny) == 0 with input as plan(changes, "production")
}

test_import_replace_denied_even_for_deletable_type if {
	count(deny) == 1 with input as plan([importing("grafana_cloud_access_policy", ["delete", "create"])], "standard")
}

test_missing_protection_defaults_to_production_mass_delete_denied if {
	changes := [
		change("cloudflare_dns_record", ["delete"]),
		change("cloudflare_dns_record", ["delete"]),
		change("cloudflare_dns_record", ["no-op"]),
	]
	count(deny) == 1 with input as {"resource_changes": changes}
}

test_fleet_legacy_state_can_be_forgotten if {
	addresses := [
		["infisical_secret.shared_data[\"SHARED_DATA_BUCKET\"]", "infisical_secret"],
		["terraform_data.shared_data_version[\"SHARED_DATA_BUCKET\"]", "terraform_data"],
		["terraform_data.shared_data_version[\"SHARED_DATA_ENDPOINT\"]", "terraform_data"],
	]
	changes := [at(entry[0], entry[1], ["forget"]) | some entry in addresses]
	count(deny) == 0 with input as plan(changes, "production")
}

test_fleet_version_marker_mass_delete_denied if {
	changes := [
		at("terraform_data.shared_data_version[\"SHARED_DATA_BUCKET\"]", "terraform_data", ["delete"]),
		at("terraform_data.shared_data_version[\"SHARED_DATA_ENDPOINT\"]", "terraform_data", ["delete"]),
	]
	count(deny) == 1 with input as plan(changes, "production")
}

retired_probe(key) := {
	"address": sprintf("module.synthetic_monitoring.grafana_synthetic_monitoring_check.http[%q]", [key]),
	"mode": "managed",
	"type": "grafana_synthetic_monitoring_check",
	"change": {"actions": ["delete"]},
}

test_retired_dev_probes_delete_allowed if {
	changes := [retired_probe("dev-api-ready"), retired_probe("dev-app-shell"), retired_probe("dev-broker")]
	count(deny) == 0 with input as plan(changes, "production")
}

test_production_probe_mass_delete_denied if {
	changes := [retired_probe("prd-api-ready"), retired_probe("prd-app-shell"), retired_probe("prd-broker")]
	count(deny) == 1 with input as plan(changes, "production")
}
