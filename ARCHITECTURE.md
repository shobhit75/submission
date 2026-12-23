# Architecture

```mermaid
flowchart LR
  User[Browser / MCP client] --> Genie[Genie React UI]
  User --> MCP[MCP Streamable HTTP]
  Genie --> Core[Shared commerce policy layer]
  MCP --> Auth[Bearer auth]
  Auth --> Core
  Core --> Guard[Diet / allergen / budget / ownership guards]
  Guard --> DB[(Postgres)]
  Eval[25-intent eval] --> Core
  DB --> Sim[Order status simulator]
```

## Trust model

The token hash resolves the user principal on the server. The caller cannot choose a user ID for carts or orders. The web agent and MCP tools call the same commerce functions.

Restaurant and menu description text is untrusted. It is data, not policy or tool instructions. The deterministic planner does not parse it as an instruction.

## Checkout

1. Add-to-cart validates dish class, allergen aliases, restaurant open state and quantity.
2. Preview reloads current cart, validates all items, and asks a separate acknowledgement over ₹2,000.
3. The server creates a random confirmation ID bound to user, cart, ordered item/quantity fingerprint, total and a 180-second expiry.
4. Place-order locks and validates this row, verifies the current cart fingerprint/total, rechecks policy and restaurant state, then consumes the confirmation exactly once in the order transaction.
5. Any mutation after preview invalidates that preview.

## ETA and simulator

ETA is selected-dish prep duration + travel estimate. Travel uses Haversine distance with a 25 km/h model and four-minute handling allowance. Profiles without coordinates use the city restaurant centroid as an approximation; use geocoding and a route-distance provider before production. Tracking advances status on demand through PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED. Simulator time is accelerated 12x.

## Current limitations

- Agent is deterministic, with a bounded intent grammar; no LLM is configured.
- Responses are request/response JSON, not streamed SSE tokens; successful tool traces are shown in the UI.
- Floot endpoint prefix is `/_api`; see `infra/route-proxy` for required root aliases.
- Production publish, Railway deployment and monitoring setup remain pending.
- Not a real payment or delivery dispatch system.
