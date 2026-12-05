removed {
  from = module.auth_relay_edge
  lifecycle {
    destroy = false
  }
}
