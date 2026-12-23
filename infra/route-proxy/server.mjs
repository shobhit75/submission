import http from "node:http";

const PORT = Number(process.env.PORT || 8080);
const ORIGIN = process.env.TWIGGY_ORIGIN;
if (!ORIGIN) {
  console.error("TWIGGY_ORIGIN is required (published Floot app origin).");
  process.exit(1);
}

const forbiddenHeaders = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade", "host"
]);

function upstreamPath(pathname) {
  if (pathname === "/mcp" || pathname.startsWith("/mcp/")) {
    return pathname.replace(/^\/mcp/, "/_api/mcp");
  }
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return pathname.replace(/^\/api/, "/_api");
  }
  return pathname;
}

function writeJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const incoming = new URL(req.url || "/", "http://gateway.local");
  if (incoming.pathname === "/health" && req.method === "GET") {
    return writeJson(res, 200, { status: "ok", service: "twiggy-route-proxy", upstreamConfigured: true });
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

  const path = upstreamPath(incoming.pathname);
  const target = new URL(path + incoming.search, ORIGIN);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value && !forbiddenHeaders.has(key.toLowerCase())) {
      headers.set(key, Array.isArray(value) ? value.join(", ") : value);
    }
  }

  try {
    const hasBody = !["GET", "HEAD"].includes(req.method || "GET");
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? req : undefined,
      ...(hasBody ? { duplex: "half" } : {})
    });

    const responseHeaders = {};
    upstream.headers.forEach((value, key) => {
      if (!forbiddenHeaders.has(key.toLowerCase())) responseHeaders[key] = value;
    });
    responseHeaders["access-control-allow-origin"] = process.env.ALLOW_ORIGIN || "*";
    res.writeHead(upstream.status, responseHeaders);

    if (!upstream.body) return res.end();
    const reader = upstream.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(Buffer.from(value))) {
        await new Promise(resolve => res.once("drain", resolve));
      }
    }
    res.end();
  } catch (error) {
    console.error("Upstream proxy error:", error);
    if (!res.headersSent) writeJson(res, 502, { error: "Twiggy upstream unavailable" });
    else res.end();
  }
});

server.listen(PORT, "0.0.0.0", () => console.log(`Twiggy path gateway listening on ${PORT}`));
