locals {
  alert_rules  = jsondecode(file("${path.module}/alert-rules.generated.json"))
  rule_groups  = { for group in local.alert_rules.groups : group.key => group }
  group_suffix = " — ${var.environment}"
  folder_url   = "${var.grafana_url}/dashboards/f/${grafana_folder.this.uid}"
}

moved {
  from = grafana_rule_group.this
  to   = grafana_rule_group.groups["fast"]
}

resource "grafana_rule_group" "groups" {
  lifecycle {
    destroy = false
  }

  for_each = local.rule_groups

  name             = "${each.value.name}${local.group_suffix}"
  folder_uid       = grafana_folder.this.uid
  interval_seconds = each.value.interval_seconds

  dynamic "rule" {
    for_each = [for r in each.value.rules : r if var.production || !try(r.production_only, false)]
    content {
      name           = rule.value.name
      uid            = "${rule.value.key}-${var.environment}"
      condition      = "B"
      for            = rule.value.for
      no_data_state  = "OK"
      exec_err_state = "Error"
      labels = merge(
        {
          environment = var.environment
          owner       = rule.value.owner
          severity    = rule.value.severity
          route       = rule.value.route
          capability  = rule.value.capability
        },
        rule.value.slo == "" ? tomap({}) : tomap({ slo = rule.value.slo }),
        rule.value.tier == "" ? tomap({}) : tomap({ tier = rule.value.tier })
      )
      annotations = merge(
        {
          summary             = rule.value.summary
          runbook_url         = rule.value.runbook_url
          investigate_command = "${rule.value.investigate_command} --env ${var.environment}"
          logs_url            = "${var.grafana_url}${replace(rule.value.logs_path, "__ENVIRONMENT__", var.environment)}"
          traces_url          = "${var.grafana_url}${replace(rule.value.traces_path, "__ENVIRONMENT__", var.environment)}"
          dashboard_url       = local.folder_url
        },
        rule.value.covers == "" ? tomap({}) : tomap({ covers = rule.value.covers }),
        rule.value.slice_label == "" ? tomap({}) : tomap({
          slice = "{{ index $labels \"${rule.value.slice_label}\" }}"
        }),
        rule.value.slo == "" ? tomap({}) : tomap({
          burn_threshold   = "${rule.value.burn_threshold}x"
          budget_spent     = rule.value.budget_spent
          burn_rate        = "{{ with $values.A }}{{ printf \"%.1f\" .Value }}x{{ else }}n/a{{ end }}"
          budget_remaining = "{{ with $values.C }}{{ humanizePercentage .Value }}{{ else }}n/a{{ end }}"
        })
      )
      data {
        ref_id         = "A"
        datasource_uid = local.metrics_uid
        relative_time_range {
          from = 3600
          to   = 0
        }
        model = jsonencode({
          refId      = "A", expr = replace(rule.value.expr, "__ENVIRONMENT__", var.environment), instant = true, range = false,
          datasource = { type = "prometheus", uid = local.metrics_uid }
        })
      }
      dynamic "data" {
        for_each = rule.value.budget_expr == "" ? [] : [rule.value.budget_expr]
        content {
          ref_id         = "C"
          datasource_uid = local.metrics_uid
          relative_time_range {
            from = 3600
            to   = 0
          }
          model = jsonencode({
            refId      = "C", expr = replace(data.value, "__ENVIRONMENT__", var.environment), instant = true, range = false,
            datasource = { type = "prometheus", uid = local.metrics_uid }
          })
        }
      }
      data {
        ref_id         = "B"
        datasource_uid = "__expr__"
        relative_time_range {
          from = 0
          to   = 0
        }
        model = jsonencode({
          refId      = "B", type = "threshold", expression = "A",
          datasource = { type = "__expr__", uid = "__expr__" },
          conditions = [{ evaluator = { type = "gt", params = [0] } }]
        })
      }
    }
  }
}
