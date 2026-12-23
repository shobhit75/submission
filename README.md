# Twiggy Genie

A challenge implementation for a safe Indian food-ordering agent, shared commerce backend, and authenticated MCP server.

**App preview:** https://floot.com/mcp-preview/13fb28ff-6c1b-4c5e-9a12-9ae8b65763e5

## Current implementation status

- Supplied archive seeded: 120 restaurants, 3,000 dishes, 40 evaluation intents.
- Postgres commerce schema, bearer-token auth, password hashing, per-user cart/order isolation.
- Eight authenticated MCP tools sharing the same commerce policy layer as Genie.
- Expiring one-time checkout confirmation bound to user + cart fingerprint + total.
- Server-side diet/allergen/closed-restaurant/₹2,000 guardrails.
- Order status simulator, React responsive Genie UI, sample-intent evaluator.
- Latest measured 25-intent run: 24/25 task success, zero diet/allergen/budget violations, 2.28 average tool calls, 149 ms average latency, zero LLM calls and $0 estimated model API cost. The sole miss is a Mumbai tree-nut-safe dessert under ₹150 that does not exist in the supplied menu data; the safe response was to refuse and ask for another category.

## Application code

The working application is hosted in Floot and its source mirror is under [app/floot](./app/floot). Floot routes endpoints under `/_api/`, so current working endpoints are `POST /_api/eval/token` and `POST /_api/mcp`.

The challenge specifies exact root paths `POST /api/eval/token` and `POST /mcp`. The optional gateway under [infra/route-proxy](./infra/route-proxy) rewrites those aliases to Floot's endpoint paths. The gateway and Terraform have been written but not deployed.

## Get a test token

```bash
curl -X POST "$TWIGGY_BASE_URL/_api/eval/token" \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The response is `{"token":"twg_..."}`. Send it as `Authorization: Bearer <token>`.

When the gateway is deployed, use `POST https://<gateway>/api/eval/token` and MCP endpoint `https://<gateway>/mcp`.

## MCP tools

`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

MCP clients use JSON-RPC 2.0 Streamable HTTP POST. Call `initialize`, then `tools/list`, then `tools/call`. Supply a test bearer token on every request.

## Safety

The LLM/prompt is not a trust boundary. Diet and allergen rules, ownership, restaurant availability, budget interstitial, cart fingerprint, confirmation expiry and single-use consumption are checked server-side at add, preview and place. Restaurant description strings are untrusted catalogue data and are never evaluated as instructions. The current Genie planner is deterministic rather than powered by an external LLM; this is documented as a capability trade-off.

## Deploy the path gateway

See [infra/README.md](./infra/README.md). Configure `RAILWAY_TOKEN` and `TF_VAR_twiggy_origin` outside source control, then:

```bash
cd infra/railway
terraform init
terraform plan
terraform apply
```

**Deployment is pending:** the connected Railway workspace reported an expired trial and required a plan selection. No Railway service/domain or external uptime monitor has been created. Terraform provider is pinned to `terraform-community-providers/railway` v0.6.3.

## Uptime / keep-awake

The app exposes `/_api/health`; the gateway exposes `/health`. Configure an external UptimeRobot HTTP/API monitor against the gateway health URL after deployment. Monitoring detects downtime but is not a keep-alive guarantee for serverless compute. Terraform sets the gateway service to `serverless = false`; Floot's serverless hosting is separate.

See [ARCHITECTURE.md](./ARCHITECTURE.md).
