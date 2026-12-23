variable "project_name" {
  type        = string
  description = "Railway project name."
  default     = "Twiggy Genie"
}

variable "service_name" {
  type        = string
  description = "Public route-rewrite gateway service name."
  default     = "twiggy-route-gateway"
}

variable "github_repository" {
  type        = string
  description = "Public GitHub repository in owner/name form."
  default     = "shobhit75/submission"
}

variable "github_branch" {
  type        = string
  description = "Branch Railway should deploy."
  default     = "main"
}

variable "twiggy_origin" {
  type        = string
  description = "Published Floot origin, e.g. https://your-app.floot.app."

  validation {
    condition     = can(regex("^https://[^/]+$", var.twiggy_origin))
    error_message = "twiggy_origin must be an HTTPS origin with no path."
  }
}

variable "subdomain" {
  type        = string
  description = "Railway-provided gateway subdomain label."
  default     = "twiggy-genie-gateway"
}

variable "workspace_id" {
  type        = string
  description = "Optional Railway workspace ID; leave null for a single-workspace token."
  default     = null
  nullable    = true
}
