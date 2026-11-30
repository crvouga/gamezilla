# Plan gate for every `tofu apply` (../infra-server-ts/scripts/tofu.ts runs it on
# `tofu show -json <plan>` and refuses to apply on any `deny`).
#
# Deletion is ALLOW-LISTED: only the resource types in `deletable` may ever be
# deleted or replaced. Everything else — buckets, Postgres branches and roles,
# the Grafana stack, generated secrets, and any type added in the future —
# is protected by default, so forgetting to classify a new stateful resource
# cannot lose data. Retire such a resource with a
# `removed { lifecycle { destroy = false } }` block (a "forget", not a delete),
# or, for one instance of a `for_each`, by naming it in `retired`.
package main

import rego.v1

# Stateless resource types: credentials, DNS, routing, connection config and
# derived secret copies. Replacing any of them loses no data.
deletable := {
	"cloudflare_account_token",
	"cloudflare_dns_record",
	"cloudflare_hyperdrive_config",
	"cloudflare_r2_bucket_lifecycle",
	"cloudflare_r2_custom_domain",
	"cloudflare_workers_custom_domain",
	"github_actions_variable",
	# Delivery configuration only; workflow runs and IRM incidents remain.
	"github_repository_webhook",
	"grafana_cloud_access_policy",
	"grafana_cloud_access_policy_token",
	# Only managed definitions/credentials; telemetry storage is not deleted.
	"grafana_cloud_stack_service_account",
	"grafana_cloud_stack_service_account_token",
	# Alerting definitions: history stays in Grafana and IRM, results and
	# source metrics in the metrics backend. Not the IRM integration (its
	# address is in every alert sent so far) nor the Synthetic Monitoring
	# installation (the stack's tenant).
	"grafana_contact_point",
	"grafana_notification_policy",
	"grafana_oncall_escalation",
	"grafana_oncall_escalation_chain",
	"grafana_oncall_route",
	# Personal delivery definitions contain no alert history or product data.
	"grafana_oncall_user_notification_rule",
	"grafana_slo",
	"grafana_synthetic_monitoring_check",
	"infisical_secret",
	"infisical_secret_import",
	"terraform_data",
	"aws_acm_certificate",
	"aws_acm_certificate_validation",
	"aws_cloudwatch_log_group",
	"aws_iam_access_key",
	"aws_iam_role",
	"aws_iam_role_policy",
	"aws_iam_role_policy_attachment",
	"aws_iam_user",
	"aws_iam_user_policy",
	"aws_iot_authorizer",
	"aws_iot_domain_configuration",
	"aws_lambda_function",
	"aws_lambda_permission",
}

# Addresses an ordinary apply may delete even though their type is protected.
# A `removed` block cannot forget one `for_each` instance (OpenTofu refuses
# an address with a key), so that instance is named here. Drop an entry once
# every environment has applied without it.
retired := {
	# The reports bucket was deleted; retire its read/write credentials. They
	# account for most Cloudflare tokens, so exclude this intended removal
	# from the production mass-delete brake. The app's S3 token stays managed.
	"module.report_access.cloudflare_account_token.read",
	"module.report_access.cloudflare_account_token.write",
	# The retired live-update broker's token secret: tokens are no longer
	# minted. Live updates run on the Worker's pub/sub hub, which uses the
	# session itself. Deleting it loses no data.
	"module.secrets.random_password.generated_value[\"EMQX_JWT_SECRET\"]",
	# Sealed the Synthetic Users' sign-in secrets. They sign in with emailed
	# links now, and nothing is sealed for them. Deleting it loses no data.
	"module.secrets.random_password.generated_value[\"POPULATION_CREDENTIAL_SECRET\"]",
	# The Neki databases stay at PlanetScale. Foundation forgets these addresses
	# (`destroy = false`): a role drop returns 422 while the branch still
	# references the role, and Postgres cannot be created on the Neki database.
	# The indexed form stays here so a plan that still deletes one instance is
	# allowed. Drop the entries once both environments have applied without them.
	"module.database.planetscale_neki_branch.production[0]",
	"module.database.planetscale_neki_branch.standard[0]",
	"module.database.planetscale_neki_role.migrate",
	"module.database.planetscale_neki_role.app",
	"module.database.planetscale_neki_role.obs_read",
}

# Modules retired whole: every address under one may be deleted, and the
# deletion is not read as a truncated plan. The AWS IoT broker (authorizer,
# certificate, domain configuration, publisher key and its DNS records) held
# no data; live updates run on the Worker's pub/sub hub. Drop the entry once
# every environment has applied without it.
retired_modules := {"module.pubsub"}

retired_address(rc) if rc.address in retired

retired_address(rc) if {
	some module in retired_modules
	startswith(rc.address, concat("", [module, "."]))
}

# The restore drill's branch is a disposable copy: it is restored from a
# production backup, read once to prove the backup holds what production
# holds, and destroyed by the same Infra job. Deleting it loses nothing the
# backup and production do not still hold. Only these root addresses, and
# only in a plan tofu.ts marks as the drill's; production's branch lives at
# `module.database.…` in the foundation stack and stays protected.
disposable_copy := {
	"planetscale_postgres_branch.drill[0]",
	"planetscale_postgres_branch_role.drill_read[0]",
}

drill_copy(rc) if {
	input.restore_drill == true
	rc.address in disposable_copy
}

# An array, not a set: two identical change objects are still two changes.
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

protection := input.variables.protection.value

# Types retired on purpose, every instance at once, by a `removed` block with
# `destroy = true`. Each is in `deletable`, so deleting it loses no data; the
# brake below would otherwise read the intended removal as a truncated plan.
# Hosted Grafana SLOs: dashboards only, retired so the generated alert rules
# fit Grafana's rule cap. Drop the entry once production has applied it.
retired_types := {"grafana_slo"}

# A delete with no matching create: the configuration no longer declares it.
drops(rc) if {
	deletes(rc)
	not "create" in rc.change.actions
}

# Production brake: a plan that drops most of a resource type is almost
# certainly a broken or truncated configuration, not an intended change. A
# replace still declares the resource, so it is no evidence of truncation —
# and a replace of anything that may hold data is already denied above.
deny contains msg if {
	protection == "production"
	some type in {rc.type | some rc in managed_changes}
	not type in retired_types

	# Retired addresses are an intentional one-off delete, not a truncated plan.
	instances := [rc | some rc in managed_changes; rc.type == type; not retired_address(rc)]
	removed := [rc | some rc in instances; drops(rc)]
	count(removed) >= 2
	count(removed) * 2 > count(instances)
	msg := sprintf(
		"%s: plan deletes %d of %d instances in a production environment; refusing a mass delete.",
		[type, count(removed), count(instances)],
	)
}
