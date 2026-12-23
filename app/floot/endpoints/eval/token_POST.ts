import { schema, type OutputType } from "./token_POST.schema";
import { createEvalUser } from "../../helpers/twiggyCommerce";
export const flootPublic = true;
export const flootPreviewPublic = true;
export async function handle(request: Request) {
  try {
    const input=schema.parse(await request.json());
    const result=await createEvalUser(input);
    return Response.json({token:result.token} satisfies OutputType, {headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    const message=error instanceof Error?error.message:"Invalid profile.";
    return Response.json({error:message},{status:400,headers:{"Cache-Control":"no-store"}});
  }
}
