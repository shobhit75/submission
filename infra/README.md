# Infrastructure / deployment notes

The app itself currently runs on Floot. This repository contains a small Railway Node gateway that maps the challenge paths onto Floot's `/_api` routes.

## Required secrets

- `RAILWAY_TOKEN`: Railway account/workspace token, supplied through the shell or CI secret store.
- `TF_VAR_twiggy_origin`: published Floot origin such as `https://your-app.floot.app`.

Never write either secret to Terraform files or commit them.

## Apply Terraform

```bash
cd infra/railway
export RAILWAY_TOKEN="..."
export TF_VAR_twiggy_origin="https://<published-floot-origin>"
terraform init
terraform fmt -check
terraform validate
terraform plan
# Inspect changes before apply.
terraform apply
```

Provider: `terraform-community-providers/railway` version `0.6.3`. It creates a Railway project, service, public domain and `TWIGGY_ORIGIN` variable. Railway healthcheck path is `/health`; serverless mode is disabled to keep the Node process continuously running.

## Gateway paths

- `POST /api/eval/token` → upstream `POST /_api/eval/token`.
- `POST /mcp` → upstream `POST /_api/mcp`.
- `/api/*` → upstream `/_api/*`.
- `GET /health` → gateway process health.
- `GET /api/health` → upstream app health.

## External monitoring

Once deployed, create an UptimeRobot HTTP(S) or API monitor at `https://<gateway-domain>/health` every five minutes. For a body assertion, watch `/api/health` and assert `$.status == "ok"`. Uptime checks detect failure; they don't guarantee serverless instances stay warm. Railway continuous healthchecks do not keep serverless-enabled services awake.

## Deployment state

The connected Railway MCP account rejected project creation because its trial has expired and requires a plan selection. Therefore Terraform has not been applied and no public Railway domain exists yet. The Uptimely connection also has no accessible projects, so no monitor has been created.
