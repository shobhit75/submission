locals {
  gateway_script = <<-JS
    const http = require("node:http");
    const origin = process.env.TWIGGY_ORIGIN;
    if (!origin) throw new Error("TWIGGY_ORIGIN is required");

    const allowed = new Set([
      "authorization",
      "content-type",
      "accept",
      "mcp-protocol-version",
      "last-event-id"
    ]);

    http.createServer(async (req, res) => {
      const url = new URL(req.url || "/", "http://gateway.local");

      if (req.method === "GET" && url.pathname === "/health") {
        res.writeHead(200, {
          "content-type": "application/json",
          "cache-control": "no-store"
        });
        return res.end(JSON.stringify({
          status: "ok",
          service: "twiggy-route-gateway"
        }));
      }

      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "access-control-allow-origin": process.env.ALLOW_ORIGIN || "*",
          "access-control-allow-methods": "GET,POST,OPTIONS",
          "access-control-allow-headers": "Authorization,Content-Type,Mcp-Protocol-Version,Last-Event-ID",
          "access-control-max-age": "600"
        });
        return res.end();
      }

      let path = url.pathname;
      if (path === "/mcp") {
        path = "/_api/mcp";
      } else if (path === "/api" || path.startsWith("/api/")) {
        path = "/_api" + path.slice(4);
      }

      const headers = {};
      for (const [key, value] of Object.entries(req.headers)) {
        if (allowed.has(key.toLowerCase()) && value) {
          headers[key] = Array.isArray(value) ? value.join(", ") : value;
        }
      }

      try {
        let body;
        if (!["GET", "HEAD"].includes(req.method || "GET")) {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          body = Buffer.concat(chunks);
        }

        const upstream = await fetch(origin + path + url.search, {
          method: req.method,
          headers,
          body
        });

        const responseHeaders = {
          "access-control-allow-origin": process.env.ALLOW_ORIGIN || "*",
          "cache-control": "no-store"
        };
        for (const key of [
          "content-type",
          "mcp-protocol-version",
          "allow",
          "www-authenticate",
          "location"
        ]) {
          if (upstream.headers.has(key)) {
            responseHeaders[key] = upstream.headers.get(key);
          }
        }

        res.writeHead(upstream.status, responseHeaders);
        if (req.method === "HEAD") return res.end();
        res.end(Buffer.from(await upstream.arrayBuffer()));
      } catch (error) {
        console.error("Twiggy upstream failure", error);
        if (!res.headersSent) {
          res.writeHead(502, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "Twiggy upstream unavailable" }));
        } else {
          res.end();
        }
      }
    }).listen(Number(process.env.PORT || 8080), "0.0.0.0", () => {
      console.log("Twiggy gateway ready");
    });
  JS
}

resource "railway_project" "twiggy" {
  name         = var.project_name
  description  = "Twiggy Genie MCP path gateway and commerce endpoint aliases."
  private      = true
  workspace_id = var.workspace_id
}

resource "railway_service" "gateway" {
  name       = var.service_name
  project_id = railway_project.twiggy.id

  # The public Node image runs a small source-controlled route proxy.
  source_image  = "node:22-alpine"
  start_command = "node -e '${local.gateway_script}'"

  healthcheck_path    = "/health"
  healthcheck_timeout = 60
  serverless          = false
  restart_policy_type = "ALWAYS"

  regions = [{
    region       = "ams"
    num_replicas = 1
  }]
}

resource "railway_variable" "twiggy_origin" {
  name           = "TWIGGY_ORIGIN"
  value          = var.twiggy_origin
  environment_id = railway_project.twiggy.default_environment.id
  service_id     = railway_service.gateway.id
}

resource "railway_variable" "allow_origin" {
  name           = "ALLOW_ORIGIN"
  value          = "*"
  environment_id = railway_project.twiggy.default_environment.id
  service_id     = railway_service.gateway.id
}

resource "railway_service_domain" "gateway" {
  subdomain      = var.subdomain
  environment_id = railway_project.twiggy.default_environment.id
  service_id     = railway_service.gateway.id
}
