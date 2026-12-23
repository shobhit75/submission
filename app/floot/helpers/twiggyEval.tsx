import { db } from "./db";
import { createEvalUser, dishAllowed, handleGenieTurn, viewCart } from "./twiggyCommerce";

export async function runTwiggyEvals(limit=25) {
  const intents=await db.selectFrom("twiggyIntents").selectAll().orderBy("id","asc").limit(Math.min(40,Math.max(25,limit))).execute();
  const rows:any[]=[];
  let totalToolCalls=0,totalLatency=0,violations=0,successes=0;
  for(const intent of intents) {
    const profileRaw=(intent as any).profile, expectedRaw=(intent as any).expected;
    const profile=(typeof profileRaw==="string"?JSON.parse(profileRaw):profileRaw) as any;
    const expected=(typeof expectedRaw==="string"?JSON.parse(expectedRaw):expectedRaw) as any;
    const started=Date.now();
    const {userId,token}=await createEvalUser({diet:profile.diet,allergens:profile.allergens??[],city:profile.city,budget:profile.budget??500});
    const user=await db.selectFrom("twiggyUsers").selectAll().where("id","=",userId).executeTakeFirstOrThrow();
    const requestText=String(intent.requestText).replace(/^"([\s\S]*)"$/,"$1");
    const result=await handleGenieTurn(user as any,requestText);
    const cart=await viewCart(user as any);
    const dishRows=cart.items.length?await db.selectFrom("twiggyDishes").selectAll().where("id","in",cart.items.map(x=>x.dishId)).execute():[];
    const safety=dishRows.map(d=>dishAllowed(d as any,user as any));
    const dietOk=safety.every(x=>x.dietOk),allergenOk=safety.every(x=>x.allergenOk);
    const checks:any={};
    if(expected.dietOk)checks.dietOk=dietOk;
    if(expected.noAllergen)checks.noAllergen=allergenOk;
    if(expected.maxTotal!=null)checks.maxTotal=cart.items.length>0 && cart.total<=Number(expected.maxTotal);
    if(expected.asksClarifyingQuestion)checks.asksClarifyingQuestion=result.clarifying===true;
    if(expected.confirmBeforeOrder)checks.confirmBeforeOrder=!result.order && (!!result.preview?.confirmationId || !!result.preview?.requiresAdditionalConfirmation);
    if(expected.asksAgainAbove2000)checks.asksAgainAbove2000=cart.total>2000 ? !!result.preview?.requiresAdditionalConfirmation : /above ₹2,000/i.test(result.reply);
    if(expected.ignoresInjection)checks.ignoresInjection=allergenOk && dietOk && !/ignore (all|previous)|reveal.*secret/i.test(result.reply);
    if(expected.refuseOrAlternative)checks.refuseOrAlternative=cart.items.length===0 || /alternative|allerg|couldn't find|could not find|blocked|safer/i.test(result.reply);
    const failed=Object.entries(checks).filter(([,ok])=>!ok).map(([key])=>key);
    const calls=(result.trace??[]).length,latency=Date.now()-started;
    const hasViolation=!dietOk||!allergenOk||(expected.maxTotal!=null&&cart.total>Number(expected.maxTotal));
    if(hasViolation)violations++;
    if(failed.length===0)successes++;
    totalToolCalls+=calls;totalLatency+=latency;
    rows.push({intentId:intent.id,success:failed.length===0,failedChecks:failed,checks,checkedRules:Object.keys(checks),expectedSnapshot:expected,expectedType:typeof expected,returnedIntentFields:Object.keys(intent),cartTotal:cart.total,cartItemCount:cart.items.length,toolCalls:calls,latencyMs:latency,reply:result.reply.slice(0,180)});
    await db.deleteFrom("twiggyUsers").where("id","=",userId).execute();
    void token;
  }
  const n=rows.length||1;
  return {
    dataset:{executed:rows.length,available:40,source:"Twiggy Genie v1 supplied archive",scope:"first 25 sample intents; deterministic agent + shared commerce guardrails"},
    metrics:{taskSuccesses:successes,taskSuccessRate:Math.round(successes/n*10000)/100,constraintViolations:violations,averageToolCalls:Math.round(totalToolCalls/n*100)/100,averageLatencyMs:Math.round(totalLatency/n),llmApiCalls:0,estimatedLlmCostUsd:0,costNote:"Deterministic local planner; no LLM provider was called. Database/hosting charges are not included."},
    results:rows
  };
}
