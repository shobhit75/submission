terraform {
  required_version = ">= 1.6.0"

  required_providers {
    railway = {
      source  = "terraform-community-providers/railway"
      version = "0.6.3"
    }
  }
}

provider "railway" {
  # Reads RAILWAY_TOKEN from the environment. Never hardcode it here.
}
