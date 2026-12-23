export const flootPublic=true;
export const flootPreviewPublic=true;
export async function handle() {
 return new Response("Twiggy MCP uses Streamable HTTP POST requests at this endpoint. Include Authorization: Bearer <token> and Content-Type: application/json.",{status:405,headers:{"Allow":"POST","Content-Type":"text/plain; charset=utf-8","MCP-Protocol-Version":"2025-03-26"}});
}
