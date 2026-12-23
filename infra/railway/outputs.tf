output "gateway_domain" {
  description = "Public Railway domain for the Twiggy path gateway."
  value       = railway_service_domain.gateway.domain
}

output "challenge_token_endpoint" {
  value = "https://${railway_service_domain.gateway.domain}/api/eval/token"
}

output "challenge_mcp_endpoint" {
  value = "https://${railway_service_domain.gateway.domain}/mcp"
}
