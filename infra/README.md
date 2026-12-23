# Railway deployment and monitoring

Twiggy's commerce backend and Genie UI currently run in Floot. Railway hosts a public path gateway that maps the challenge-required /api/* and /mcp routes to Floot's /_api/* endpoints.

## Current Railway deployment

- Project: Twiggy Genie
- Project ID: 7867c4d0-2835-41bf-964b-0dc0545776c3
- Service: twiggy-route-gateway
- Service ID: a1e63c36-e9b5-4efe-b098-4ac50d4edc61
- Environment: production
- Generated domain: https://twiggy-route-gateway-production.up.railway.app
- Deployment: SUCCESS
- Railway service state: Online, 1/1 running replicas, no active warnings or criticals
- Runtime: public node:22-alpine image, serverless=false, ALWAYS restart policy, /health healthcheck.

The gateway was provisioned directly through the Railway integration because Railway's GitHub source attachment did not have access to shobhit75/submission. The deployed image uses a small inline Node route proxy. Equivalent source is in infra/route-proxy/server.mjs, and Terraform expresses the deployed runtime configuration.

**External HTTP verification is still pending.** The Railway domain is attached and Railway reports the replica online, but the first external curl attempt from this execution environment could not resolve the new DNS hostname. Retry the smoke checks below after public DNS propagation before giving the evaluator the URL.

## Public routes

- POST /api/eval/token -> Floot POST /_api/eval/token
- POST /mcp -> Floot POST /_api/mcp
- /api/* -> /_api/*
- GET /health -> gateway process health
- GET /api/health -> Floot app health.

The upstream variable currently points at the Twiggy Floot sandbox API origin. Before long-lived production use, publish the Floot app and update TWIGGY_ORIGIN to its stable published app origin.

## GitHub scheduled health probe

The .github/workflows/keepalive.yml workflow runs every five minutes and on manual dispatch. It checks both the gateway /health and upstream /api/health endpoints. GitHub Actions scheduling is a second availability check, not a keep-alive guarantee. The Railway service is independently configured with serverless=false, so it should not sleep due to inactivity.

The connected Uptimely account currently has no accessible project, so an Uptimely or UptimeRobot monitor has not been created. The scheduled GitHub workflow is the configured monitoring alternative.

## Terraform provider and state adoption

Provider: terraform-community-providers/railway 0.6.3. The current provider schema supports source_image, start_command, healthcheck_path, healthcheck_timeout, serverless, restart_policy_type, and region replicas. It does not use the old repo-source/root-directory pattern in this image-based deployment.

### Required inputs

Keep RAILWAY_TOKEN outside source control. It must be an account/workspace token with permission to manage this Railway project.

The default workspace_id in variables.tf points at the existing personal Railway workspace. Set TF_VAR_twiggy_origin to the current upstream Floot origin (or its stable published origin after Floot publishing).

### Adopt the already-created live resources

These resources were provisioned directly through the Railway integration. Import them before running a plan; otherwise Terraform will try to create duplicates.

~~~bash
cd infra/railway
export RAILWAY_TOKEN="..." # shell/CI secret only
export TF_VAR_twiggy_origin="https://13fb28ff-6c1b-4c5e-9a12-9ae8b65763e5.sandbox.floot.app"

terraform init
terraform import railway_project.twiggy 7867c4d0-2835-41bf-964b-0dc0545776c3
terraform import railway_service.gateway a1e63c36-e9b5-4efe-b098-4ac50d4edc61
terraform import railway_service_domain.gateway 7867c4d0-2835-41bf-964b-0dc0545776c3:production:twiggy-route-gateway-production.up.railway.app
terraform import railway_variable.twiggy_origin 7867c4d0-2835-41bf-964b-0dc0545776c3:production:TWIGGY_ORIGIN
terraform import railway_variable.allow_origin 7867c4d0-2835-41bf-964b-0dc0545776c3:production:ALLOW_ORIGIN

terraform fmt -check
terraform validate
terraform plan
# Review the plan. Do not apply unless it only shows intended config reconciliation.
~~~

The Terraform file mirrors the live node:22-alpine image and inline route server; it does not attempt to connect GitHub as Railway source. The separate infra/route-proxy folder contains the maintained source equivalent.

## External smoke checks

Once DNS resolves publicly:

~~~bash
export BASE_URL="https://twiggy-route-gateway-production.up.railway.app"

curl --fail --show-error "$BASE_URL/health"
curl --fail --show-error "$BASE_URL/api/health"

curl --fail --show-error -X POST "$BASE_URL/api/eval/token" \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
~~~

Use the returned token with Authorization: Bearer <token> for POST $BASE_URL/mcp; test initialize, tools/list and tools/call.

## Monitoring limitations

- Railway /health deployment healthchecks verify that the process starts and responds.
- serverless=false means Railway should not sleep this gateway based on inactivity.
- GitHub Actions calls the health URLs every five minutes, but scheduled workflow execution can be delayed by GitHub.
- No separate UptimeRobot/Uptimely project is configured because the connected Uptimely account returned no accessible projects.
