package main

import rego.v1

deletable := {
	"cloudflare_account_token",
	"cloudflare_dns_record",
	"cloudflare_hyperdrive_config",
	"cloudflare_r2_bucket_lifecycle",
	"cloudflare_r2_custom_domain",
	"cloudflare_workers_custom_domain",
	"github_actions_environment_secret",
	"github_actions_environment_variable",
	"github_actions_secret",
	"github_actions_variable",
	"github_repository_webhook",
	"grafana_cloud_access_policy",
	"grafana_cloud_access_policy_token",
	"grafana_cloud_stack_service_account",
	"grafana_cloud_stack_service_account_token",
	"grafana_contact_point",
	"grafana_notification_policy",
	"grafana_oncall_escalation",
	"grafana_oncall_escalation_chain",
	"grafana_oncall_route",
	"grafana_oncall_user_notification_rule",
	"grafana_slo",
	"grafana_synthetic_monitoring_check",
	"terraform_data",
}

retired := {
	"module.report_access.cloudflare_account_token.read",
	"module.report_access.cloudflare_account_token.write",
	"module.secrets.random_password.generated_value[\"EMQX_JWT_SECRET\"]",
	"module.secrets.random_password.generated_value[\"POPULATION_CREDENTIAL_SECRET\"]",
	"module.database.planetscale_neki_branch.production[0]",
	"module.database.planetscale_neki_branch.standard[0]",
	"module.database.planetscale_neki_role.migrate",
	"module.database.planetscale_neki_role.app",
	"module.database.planetscale_neki_role.obs_read",
	"module.synthetic_monitoring.grafana_synthetic_monitoring_check.http[\"dev-api-ready\"]",
	"module.synthetic_monitoring.grafana_synthetic_monitoring_check.http[\"dev-app-shell\"]",
	"module.synthetic_monitoring.grafana_synthetic_monitoring_check.http[\"dev-broker\"]",
}

retired_address(rc) if rc.address in retired

disposable_copy := {
	"planetscale_postgres_branch.drill[0]",
	"planetscale_postgres_branch_role.drill_read[0]",
}

drill_copy(rc) if {
	input.restore_drill == true
	rc.address in disposable_copy
}

managed_changes := [rc | some rc in input.resource_changes; rc.mode == "managed"]

deletes(rc) if "delete" in rc.change.actions

verb(rc) := "replace" if {
	"create" in rc.change.actions
	deletes(rc)
} else := "delete"

deny contains msg if {
	some rc in managed_changes
	deletes(rc)
	not rc.type in deletable
	not retired_address(rc)
	not drill_copy(rc)
	msg := sprintf(
		"%s: refusing to %s a %s — it may hold data. Use a `removed { lifecycle { destroy = false } }` block to stop managing it.",
		[rc.address, verb(rc), rc.type],
	)
}

deny contains msg if {
	some rc in managed_changes
	rc.change.importing
	deletes(rc)
	msg := sprintf(
		"%s: refusing to %s an object this plan imports — adopt it unchanged or in place.",
		[rc.address, verb(rc)],
	)
}

protection := object.get(object.get(object.get(input, "variables", {}), "protection", {}), "value", "production")

retired_types := set()

drops(rc) if {
	deletes(rc)
	not "create" in rc.change.actions
}

deny contains msg if {
	protection == "production"
	some type in {rc.type | some rc in managed_changes}
	not type in retired_types

	instances := [rc | some rc in managed_changes; rc.type == type; not retired_address(rc)]
	removed := [rc | some rc in instances; drops(rc)]
	count(removed) >= 2
	count(removed) * 2 > count(instances)
	msg := sprintf(
		"%s: plan deletes %d of %d instances in a production environment; refusing a mass delete.",
		[type, count(removed), count(instances)],
	)
}
