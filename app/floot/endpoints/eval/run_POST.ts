import { authenticate } from "../../helpers/twiggyCommerce";
import { runTwiggyEvals } from "../../helpers/twiggyEval";
export const flootPublic=true;
export const flootPreviewPublic=true;
export async function handle(request:Request) {
 try {
  await authenticate(request.headers.get("authorization"));
  const url=new URL(request.url);
  const raw=Number(url.searchParams.get("limit")||"25");
  const result=await runTwiggyEvals(Number.isFinite(raw)?raw:25);
  return Response.json(result,{headers:{"Cache-Control":"no-store"}});
 } catch(error) {
  return Response.json({error:error instanceof Error?error.message:"Eval run failed."},{status:400});
 }
}
