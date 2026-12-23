variable "project_name" {
  type        = string
  description = "Railway project name."
  default     = "Twiggy Genie"
}

variable "service_name" {
  type        = string
  description = "Railway gateway service name."
  default     = "twiggy-route-gateway"
}

variable "twiggy_origin" {
  type        = string
  description = "Floot application API origin, without a path."

  validation {
    condition     = can(regex("^https://[^/]+$", var.twiggy_origin))
    error_message = "twiggy_origin must be an HTTPS origin with no path."
  }
}

variable "subdomain" {
  type        = string
  description = "Railway-generated service subdomain label."
  default     = "twiggy-route-gateway-production"
}

variable "workspace_id" {
  type        = string
  description = "Railway workspace that owns the project."
  default     = "4be79b13-d0d2-40a6-8628-4d5a4468cb27"
}
