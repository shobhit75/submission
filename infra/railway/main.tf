resource "railway_project" "twiggy" {
  name        = var.project_name
  description = "Twiggy Genie MCP path gateway and commerce endpoint aliases."
  private     = true
  workspace_id = var.workspace_id
}

resource "railway_service" "gateway" {
  name               = var.service_name
  project_id         = railway_project.twiggy.id
  source_repo        = "https://github.com/${var.github_repository}"
  source_repo_branch = var.github_branch
  root_directory     = "infra/route-proxy"
  dockerfile_path    = "Dockerfile"
  healthcheck_path   = "/health"
  healthcheck_timeout = 60
  serverless         = false
  restart_policy_type = "ON_FAILURE"
  restart_policy_max_retries = 10
}

resource "railway_variable" "twiggy_origin" {
  name           = "TWIGGY_ORIGIN"
  value          = var.twiggy_origin
  environment_id = railway_project.twiggy.default_environment.id
  service_id     = railway_service.gateway.id
}

resource "railway_service_domain" "gateway" {
  subdomain      = var.subdomain
  environment_id = railway_project.twiggy.default_environment.id
  service_id     = railway_service.gateway.id
}
