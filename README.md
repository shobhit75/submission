# Twiggy Genie

A food-ordering app and authenticated MCP commerce server built around the supplied Twiggy Genie v1 dataset.

**Genie preview:** https://floot.com/mcp-preview/13fb28ff-6c1b-4c5e-9a12-9ae8b65763e5

## Implementation

- Supplied dataset loaded into Postgres: **120 restaurants, 3,000 dishes, 40 evaluation intents**.
- User signup/login, PBKDF2-SHA256 password hashes, hashed bearer tokens, per-user carts and orders.
- Eight authenticated MCP tools sharing the same commerce policy layer as Genie.
- Server-side diet/allergen/closed-restaurant/₹2,000 guardrails.
- Preview IDs bound to user + cart fingerprint + total, expire after 180 seconds, and are consumed once.
- Order status simulator and responsive Genie UI.
- Measured run over 25 supplied intents: **24/25 task success**, zero diet/allergen/budget violations, 2.28 average tool calls, 149 ms average latency, zero LLM calls and $0 estimated model API cost. The single miss was a Mumbai tree-nut-safe dessert under ₹150 absent from the catalog; Genie refused to invent a dish.

## Deployment state

<badge color="success">Railway gateway online</badge>

The Railway route gateway is deployed in the Twiggy Genie production project:

- URL: https://twiggy-route-gateway-production.up.railway.app
- Project ID: 7867c4d0-2835-41bf-964b-0dc0545776c3
- Service ID: a1e63c36-e9b5-4efe-b098-4ac50d4edc61
- Railway reports deployment SUCCESS, one running replica, and no active issues.

The domain is attached, but external DNS resolution from the build environment was not available during the first smoke test. Run the external checks in infra/README.md after DNS propagation. The gateway currently points to the Floot sandbox API origin; publish Floot and update TWIGGY_ORIGIN for a stable upstream before long-term use.

## Challenge API paths

The Railway gateway rewrites:

- POST /api/eval/token -> Floot POST /_api/eval/token
- POST /mcp -> Floot POST /_api/mcp
- GET /health -> gateway process health
- GET /api/health -> Floot app health.

### Get a test token

~~~bash
curl -X POST "https://twiggy-route-gateway-production.up.railway.app/api/eval/token" \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
~~~

Send the returned token as Authorization: Bearer <token> on MCP requests.

## MCP tools

search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order.

Use JSON-RPC 2.0 Streamable HTTP POST: initialize, tools/list, then tools/call. Every request must carry the user's bearer token.

## Safety model

The prompt is not the security boundary. The shared commerce layer validates diet, allergens, restaurant open state, order ownership and confirmation state when adding items, previewing and placing an order. Restaurant descriptions are untrusted catalogue data and are not interpreted as instructions.

The current Genie intent planner is deterministic rather than connected to an external LLM. It is reproducible and inexpensive, but has narrower natural-language coverage than a general tool-calling model. Streaming token responses are not implemented; tool traces are rendered after each request.

## Repository layout

- app/floot/: source mirror of Floot database helpers, commerce logic, MCP endpoints and some API endpoints. **This mirror is not yet complete**; the full running UI remains in the connected Floot project.
- infra/route-proxy/: standalone Node implementation of the public path gateway.
- infra/railway/: Terraform definition for the current Railway project/service.
- .github/workflows/keepalive.yml: five-minute scheduled gateway and upstream health probe.

## Terraform state

Railway resources were created through the Railway integration, not Terraform. The Terraform configuration now mirrors those resources and must import them before a plan/apply. See infra/README.md. Do not apply against the live project before importing its project, service, domain and variables into Terraform state.

## Monitoring

Railway service sleeping is disabled. GitHub Actions checks both /health and /api/health every five minutes. The connected Uptimely account has no accessible projects, so no separate UptimeRobot/Uptimely monitor has been created.

## Production caveats

- The Floot app is still on its development/sandbox API origin; publish it and update TWIGGY_ORIGIN before long-term production.
- External DNS and end-to-end MCP smoke tests are pending confirmation after domain propagation.
- ETA uses an estimated distance model, not a routing-provider road ETA.
- This is not a payment capture, refunds, inventory reservation, or courier dispatch system.
- Food allergen data is only as reliable as restaurant ingredient declarations; do not represent it as medical-grade assurance.
