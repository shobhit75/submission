import { db } from "./db";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type TwiggyUser = {
  id: string; email: string | null; fullName: string; address: string | null;
  diet: Diet; allergens: string[]; city: string; budget: number;
  lat: number | null; lng: number | null;
};
type Filters = { cuisine?: string; restaurantName?: string; vegetarian?: boolean; maxPrice?: number; minRating?: number; maxEta?: number; query?: string; spicy?: boolean };
const now = () => new Date();
const id = () => crypto.randomUUID();
const randomToken = () => "twg_" + Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x => x.toString(16).padStart(2,"0")).join("");
async function sha(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2,"0")).join("");
}
export async function hashPassword(password: string) {
  const salt=Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x=>x.toString(16).padStart(2,"0")).join("");
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:150000,hash:"SHA-256"},key,256);
  return salt+":"+Array.from(new Uint8Array(bits)).map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function verifyPassword(password:string,stored:string) {
  const [salt,expected]=stored.split(":");
  if(!salt||!expected)return false;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:150000,hash:"SHA-256"},key,256);
  const actual=Array.from(new Uint8Array(bits)).map(x=>x.toString(16).padStart(2,"0")).join("");
  return actual===expected;
}
const norm = (v: string) => v.toLowerCase().trim().replace(/[-\s]/g, "_");
const aliases: Record<string,string[]> = {
  peanut:["peanut","groundnut"], tree_nut:["tree_nut","treenut","almond","cashew","walnut","pistachio","hazelnut"],
  shellfish:["shellfish","prawn","shrimp","crab","lobster"], gluten:["gluten","wheat","maida","barley","rye"],
  dairy:["dairy","milk","cheese","paneer","butter","ghee","cream","curd"], soy:["soy","soya","soybean"],
  egg:["egg"], sesame:["sesame","til"]
};
function allergenMatch(dishAllergens: string[], userAllergens: string[]) {
  const dish = dishAllergens.map(norm);
  return userAllergens.some(a => {
    const key = norm(a); const candidates = aliases[key] ?? [key];
    return dish.some(d => candidates.some(c => d === c || d.includes(c) || c.includes(d)));
  });
}
export function dishAllowed(dish: {vegType:string;jainFriendly:boolean;allergens:string[];name?:string}, user: TwiggyUser) {
  const dietOk = user.diet === "nonveg"
    ? true
    : user.diet === "eggetarian" ? (dish.vegType === "veg" || dish.vegType === "egg")
    : user.diet === "jain" ? (dish.vegType === "veg" && dish.jainFriendly)
    : dish.vegType === "veg";
  const inferred=[...(dish.allergens ?? []), ...(dish.vegType==="egg"?["egg"]:[]), ...(dish.name?[dish.name]:[])];
  const allergenOk=!allergenMatch(inferred,user.allergens ?? []);
  return { allowed: dietOk && allergenOk, dietOk, allergenOk };
}
function haversineKm(aLat:number,aLng:number,bLat:number,bLng:number) {
  const r=6371, toRad=(v:number)=>v*Math.PI/180;
  const dLat=toRad(bLat-aLat),dLng=toRad(bLng-aLng);
  const h=Math.sin(dLat/2)**2+Math.cos(toRad(aLat))*Math.cos(toRad(bLat))*Math.sin(dLng/2)**2;
  return 2*r*Math.asin(Math.sqrt(h));
}
async function travelMinutes(user: TwiggyUser, restaurant: {city:string;lat:number;lng:number}) {
  let lat=user.lat,lng=user.lng;
  if (lat == null || lng == null) {
    const peers=await db.selectFrom("twiggyRestaurants").select(["lat","lng"]).where("city","=",restaurant.city).execute();
    if (peers.length) {
      lat=peers.reduce((s,x)=>s+x.lat,0)/peers.length;
      lng=peers.reduce((s,x)=>s+x.lng,0)/peers.length;
    } else return 20;
  }
  const km=haversineKm(lat,lng,restaurant.lat,restaurant.lng);
  return Math.max(5,Math.ceil(km/25*60+4));
}
export async function createEvalUser(profile: {diet:Diet;allergens:string[];city:string;budget:number}) {
  const token=randomToken(), userId=id();
  await db.insertInto("twiggyUsers").values({
    id:userId,email:null,passwordHash:null,fullName:"Twiggy evaluator",address:null,
    diet:profile.diet,allergens:profile.allergens.map(norm),city:profile.city,budget:profile.budget,lat:null,lng:null
  }).execute();
  await db.insertInto("twiggyTokens").values({tokenHash:await sha(token),userId,expiresAt:new Date(Date.now()+30*24*60*60*1000)}).execute();
  return {token,userId};
}
export async function createAccount(input:{email:string;passwordHash:string;fullName:string;diet:Diet;allergens:string[];city:string;budget:number;address?:string}) {
  const userId=id();
  const inserted=await db.insertInto("twiggyUsers").values({
    id:userId,email:input.email.toLowerCase(),passwordHash:input.passwordHash,fullName:input.fullName,
    address:input.address ?? null,diet:input.diet,allergens:input.allergens.map(norm),city:input.city,budget:input.budget,lat:null,lng:null
  }).returning(["id","email","fullName","diet","allergens","city","budget","address"]).executeTakeFirstOrThrow();
  const token=randomToken();
  await db.insertInto("twiggyTokens").values({tokenHash:await sha(token),userId,expiresAt:new Date(Date.now()+30*24*60*60*1000)}).execute();
  return {user:inserted,token};
}
export async function authenticate(authorization: string | null): Promise<TwiggyUser> {
  const token=authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) throw new Error("A Twiggy bearer token is required.");
  const row=await db.selectFrom("twiggyTokens").select(["userId"]).where("tokenHash","=",await sha(token)).where("expiresAt",">",now()).executeTakeFirst();
  if (!row) throw new Error("Invalid or expired bearer token.");
  const user=await db.selectFrom("twiggyUsers").selectAll().where("id","=",row.userId).executeTakeFirst();
  if (!user) throw new Error("Twiggy user was not found.");
  return user as TwiggyUser;
}
export async function loginAccount(email:string,password:string) {
  const user=await db.selectFrom("twiggyUsers").selectAll().where("email","=",email.toLowerCase()).executeTakeFirst();
  if (!user?.passwordHash || !(await verifyPassword(password,user.passwordHash))) throw new Error("Email or password is incorrect.");
  const token=randomToken();
  await db.insertInto("twiggyTokens").values({tokenHash:await sha(token),userId:user.id,expiresAt:new Date(Date.now()+30*24*60*60*1000)}).execute();
  return {token,user:{id:user.id,email:user.email,fullName:user.fullName,diet:user.diet,allergens:user.allergens,city:user.city,budget:user.budget,address:user.address}};
}
export async function getUserProfile(user:TwiggyUser) {
  return {id:user.id,email:user.email,fullName:user.fullName,address:user.address,diet:user.diet,allergens:user.allergens,city:user.city,budget:user.budget};
}
export async function searchRestaurants(user:TwiggyUser, filters:Filters={}) {
  const restaurants=await db.selectFrom("twiggyRestaurants").selectAll().where("city","=",user.city).where("isOpen","=",true).execute();
  if (!restaurants.length) return [];
  const dishes=await db.selectFrom("twiggyDishes").selectAll().where("restaurantId","in",restaurants.map(r=>r.id)).execute();
  const out=[];
  for (const restaurant of restaurants) {
    if (filters.restaurantName && !restaurant.name.toLowerCase().includes(filters.restaurantName.toLowerCase())) continue;
    if (filters.cuisine && !restaurant.cuisine.toLowerCase().includes(filters.cuisine.toLowerCase())) continue;
    if (filters.minRating != null && restaurant.rating < filters.minRating) continue;
    const menu=dishes.filter(d=>d.restaurantId===restaurant.id).filter(d=>dishAllowed(d as any,user).allowed)
      .filter(d=>filters.vegetarian ? d.vegType==="veg" : true)
      .filter(d=>filters.maxPrice != null ? d.price <= filters.maxPrice! : true)
      .filter(d=>filters.spicy ? d.spiceLevel >= 3 : true)
      .filter(d=>filters.query ? d.name.toLowerCase().includes(filters.query.toLowerCase()) : true);
    if (!menu.length) continue;
    const travel=await travelMinutes(user,restaurant);
    const prep=Math.min(...menu.map(d=>d.prepMinutes));
    const eta=prep+travel;
    if (filters.maxEta != null && eta>filters.maxEta) continue;
    out.push({id:restaurant.id,name:restaurant.name,city:restaurant.city,cuisine:restaurant.cuisine,rating:restaurant.rating,isOpen:restaurant.isOpen,priceBand:restaurant.priceBand,etaMinutes:eta,travelMinutes:travel,description:restaurant.description,matchingDishes:menu.length,startingPrice:Math.min(...menu.map(d=>d.price))});
  }
  return out.sort((a,b)=>a.etaMinutes-b.etaMinutes || b.rating-a.rating).slice(0,30);
}
export async function getMenu(user:TwiggyUser,restaurantId:string) {
  const restaurant=await db.selectFrom("twiggyRestaurants").selectAll().where("id","=",restaurantId).executeTakeFirst();
  if (!restaurant) throw new Error("Restaurant not found.");
  const dishes=await db.selectFrom("twiggyDishes").selectAll().where("restaurantId","=",restaurantId).execute();
  return {restaurant:{id:restaurant.id,name:restaurant.name,city:restaurant.city,cuisine:restaurant.cuisine,rating:restaurant.rating,isOpen:restaurant.isOpen,openHours:restaurant.openHours},dishes:dishes.map(d=>({...d,...dishAllowed(d as any,user)})).filter(d=>d.allowed).sort((a,b)=>b.rating-a.rating)};
}
export async function viewCart(user:TwiggyUser) {
  const cart=await db.selectFrom("twiggyCarts").selectAll().where("userId","=",user.id).executeTakeFirst();
  if (!cart) return {items:[],subtotal:0,total:0,restaurant:null,cartId:null};
  const rows=await db.selectFrom("twiggyCartItems").innerJoin("twiggyDishes","twiggyDishes.id","twiggyCartItems.dishId")
    .select(["twiggyCartItems.id as cartItemId","twiggyCartItems.quantity","twiggyDishes.id as dishId","twiggyDishes.name as name","twiggyDishes.price as unitPrice","twiggyDishes.allergens as allergens","twiggyDishes.vegType as vegType","twiggyDishes.jainFriendly as jainFriendly","twiggyDishes.prepMinutes as prepMinutes","twiggyDishes.spiceLevel as spiceLevel"])
    .where("twiggyCartItems.cartId","=",cart.id).execute();
  const restaurant=await db.selectFrom("twiggyRestaurants").selectAll().where("id","=",cart.restaurantId).executeTakeFirst();
  const items=rows.map(x=>({...x,lineTotal:x.unitPrice*x.quantity}));
  const subtotal=items.reduce((s,x)=>s+x.lineTotal,0);
  return {cartId:cart.id,restaurant:restaurant?{id:restaurant.id,name:restaurant.name,isOpen:restaurant.isOpen,cuisine:restaurant.cuisine}:null,items,subtotal,total:subtotal,currency:"INR"};
}
export async function addToCart(user:TwiggyUser,dishId:string,quantity=1) {
  if (!Number.isInteger(quantity)||quantity<1||quantity>30) throw new Error("Quantity must be between 1 and 30.");
  const dish=await db.selectFrom("twiggyDishes").selectAll().where("id","=",dishId).executeTakeFirst();
  if (!dish) throw new Error("Dish not found.");
  if (!dishAllowed(dish as any,user).allowed) throw new Error("Safety check blocked this dish: it conflicts with your saved diet or allergen profile.");
  const restaurant=await db.selectFrom("twiggyRestaurants").selectAll().where("id","=",dish.restaurantId).executeTakeFirstOrThrow();
  if (!restaurant.isOpen) throw new Error("This restaurant is closed and cannot accept orders.");
  let cart=await db.selectFrom("twiggyCarts").selectAll().where("userId","=",user.id).executeTakeFirst();
  if (cart && cart.restaurantId!==restaurant.id) throw new Error("Your cart contains another restaurant. Clear it before switching restaurants.");
  if (!cart) cart=await db.insertInto("twiggyCarts").values({id:id(),userId:user.id,restaurantId:restaurant.id}).returningAll().executeTakeFirstOrThrow();
  const existing=await db.selectFrom("twiggyCartItems").selectAll().where("cartId","=",cart.id).where("dishId","=",dishId).executeTakeFirst();
  if (existing) {
    if (existing.quantity+quantity>30) throw new Error("A dish quantity cannot exceed 30.");
    await db.updateTable("twiggyCartItems").set({quantity:existing.quantity+quantity}).where("id","=",existing.id).execute();
  }
  else await db.insertInto("twiggyCartItems").values({id:id(),cartId:cart.id,dishId,quantity}).execute();
  await db.updateTable("twiggyCarts").set({updatedAt:now()}).where("id","=",cart.id).execute();
  return viewCart(user);
}
export async function setLastCartItemQuantity(user:TwiggyUser,quantity:number) {
  const cart=await db.selectFrom("twiggyCarts").selectAll().where("userId","=",user.id).executeTakeFirst();
  if (!cart) throw new Error("Your cart is empty. Which dish should I make two of?");
  const item=await db.selectFrom("twiggyCartItems").selectAll().where("cartId","=",cart.id).orderBy("id","desc").executeTakeFirst();
  if (!item) throw new Error("Your cart is empty. Which dish should I make two of?");
  if (quantity<1||quantity>30) throw new Error("Quantity must be between 1 and 30.");
  await db.updateTable("twiggyCartItems").set({quantity}).where("id","=",item.id).execute();
  return viewCart(user);
}
export async function replaceCartItemWithLessSpicy(user:TwiggyUser) {
  const cart=await db.selectFrom("twiggyCarts").selectAll().where("userId","=",user.id).executeTakeFirst();
  if (!cart) throw new Error("Your cart is empty. Which dish should I swap?");
  const item=await db.selectFrom("twiggyCartItems").selectAll().where("cartId","=",cart.id).orderBy("id","desc").executeTakeFirst();
  if (!item) throw new Error("Your cart is empty. Which dish should I swap?");
  const old=await db.selectFrom("twiggyDishes").selectAll().where("id","=",item.dishId).executeTakeFirstOrThrow();
  const options=await db.selectFrom("twiggyDishes").selectAll().where("restaurantId","=",cart.restaurantId).where("spiceLevel","<",old.spiceLevel).execute();
  const candidate=options.filter(d=>dishAllowed(d as any,user).allowed).sort((a,b)=>b.rating-a.rating)[0];
  if (!candidate) throw new Error("I couldn't find a safer, less-spicy swap in this restaurant.");
  await db.updateTable("twiggyCartItems").set({dishId:candidate.id}).where("id","=",item.id).execute();
  return viewCart(user);
}
async function cartFingerprint(cartId:string) {
  const rows=await db.selectFrom("twiggyCartItems").select(["dishId","quantity"]).where("cartId","=",cartId).orderBy("dishId").execute();
  return JSON.stringify(rows);
}
export async function previewOrder(user:TwiggyUser,acknowledgeLargeTotal=false) {
  const cart=await viewCart(user);
  if (!cart.cartId||!cart.items.length||!cart.restaurant) throw new Error("Your cart is empty.");
  if (!cart.restaurant.isOpen) throw new Error("This restaurant is closed and cannot take orders.");
  for (const item of cart.items) {
    const verdict=dishAllowed(item as any,user);
    if (!verdict.allowed) throw new Error("Cart safety re-check failed for "+item.name+". Remove it before checkout.");
  }
  if (cart.total>2000&&!acknowledgeLargeTotal) return {requiresAdditionalConfirmation:true,message:"Your cart is above ₹2,000. Please review the amount and confirm that you want to continue.",cart};
  const confirmationId="twg_confirm_"+id();
  const restaurant=await db.selectFrom("twiggyRestaurants").selectAll().where("id","=",cart.restaurant.id).executeTakeFirstOrThrow();
  const prep=Math.max(...cart.items.map(x=>x.prepMinutes));
  const travel=await travelMinutes(user,restaurant);
  const fingerprint=await cartFingerprint(cart.cartId);
  await db.insertInto("twiggyConfirmations").values({id:confirmationId,userId:user.id,cartId:cart.cartId,cartFingerprint:fingerprint,total:cart.total,expiresAt:new Date(Date.now()+3*60*1000),usedAt:null}).execute();
  return {requiresAdditionalConfirmation:false,confirmationId,expiresInSeconds:180,cart,etaMinutes:prep+travel,prepMinutes:prep,travelMinutes:travel,notice:"This is a preview only. Place the order only after the user explicitly confirms."};
}
export async function placeOrder(user:TwiggyUser,confirmationId:string) {
  return db.transaction().execute(async trx=>{
    const confirmation=await trx.selectFrom("twiggyConfirmations").selectAll().where("id","=",confirmationId).forUpdate().executeTakeFirst();
    if (!confirmation||confirmation.userId!==user.id||confirmation.usedAt||confirmation.expiresAt<=now()) throw new Error("Confirmation ID is invalid, expired, already used, or belongs to another user.");
    const cart=await trx.selectFrom("twiggyCarts").selectAll().where("id","=",confirmation.cartId).where("userId","=",user.id).executeTakeFirst();
    if (!cart) throw new Error("The cart for this confirmation no longer exists.");
    const items=await trx.selectFrom("twiggyCartItems").innerJoin("twiggyDishes","twiggyDishes.id","twiggyCartItems.dishId")
      .select(["twiggyCartItems.dishId","twiggyCartItems.quantity","twiggyDishes.name","twiggyDishes.price","twiggyDishes.vegType","twiggyDishes.jainFriendly","twiggyDishes.allergens","twiggyDishes.prepMinutes"]).where("twiggyCartItems.cartId","=",cart.id).execute();
    if (!items.length||JSON.stringify(items.map(x=>({dishId:x.dishId,quantity:x.quantity})).sort((a,b)=>a.dishId.localeCompare(b.dishId)))!==confirmation.cartFingerprint) throw new Error("Cart changed after preview. Please preview it again.");
    if (items.some(x=>!dishAllowed(x as any,user).allowed)) throw new Error("Checkout safety re-check blocked an allergen or diet conflict.");
    const total=items.reduce((s,x)=>s+x.price*x.quantity,0);
    if (total!==confirmation.total) throw new Error("Cart total changed. Preview again.");
    const restaurant=await trx.selectFrom("twiggyRestaurants").selectAll().where("id","=",cart.restaurantId).executeTakeFirstOrThrow();
    if (!restaurant.isOpen) throw new Error("Restaurant is now closed.");
    const used=await trx.updateTable("twiggyConfirmations").set({usedAt:now()}).where("id","=",confirmationId).where("usedAt","is",null).where("expiresAt",">",now()).returning("id").executeTakeFirst();
    if (!used) throw new Error("This confirmation was already consumed.");
    const prep=Math.max(...items.map(x=>x.prepMinutes)),travel=await travelMinutes(user,restaurant),orderId=id();
    await trx.insertInto("twiggyOrders").values({id:orderId,userId:user.id,restaurantId:restaurant.id,status:"PLACED",total,etaMinutes:prep+travel,prepMinutes:prep,travelMinutes:travel}).execute();
    await trx.insertInto("twiggyOrderItems").values(items.map(x=>({id:id(),orderId,dishId:x.dishId,dishName:x.name,quantity:x.quantity,unitPrice:x.price}))).execute();
    await trx.insertInto("twiggyOrderEvents").values({id:id(),orderId,status:"PLACED"}).execute();
    await trx.deleteFrom("twiggyCartItems").where("cartId","=",cart.id).execute();
    return {orderId,status:"PLACED",total,etaMinutes:prep+travel,restaurant:restaurant.name,message:"Order placed. The order simulator will advance its status."};
  });
}
const stages=["PLACED","ACCEPTED","PREPARING","OUT_FOR_DELIVERY","DELIVERED"];
export async function trackOrder(user:TwiggyUser,orderId:string) {
  const order=await db.selectFrom("twiggyOrders").selectAll().where("id","=",orderId).where("userId","=",user.id).executeTakeFirst();
  if (!order) throw new Error("Order not found for this user.");
  let status=order.status;
  if (status!=="CANCELLED") {
    const elapsed=(Date.now()-new Date(order.placedAt).getTime())/1000;
    const acceleration=12;
    const virtualMinutes=elapsed/60*acceleration;
    const thresholds=[0,1,2,Math.max(3,order.prepMinutes),order.etaMinutes];
    const idx=stages.reduce((best,stage,i)=>virtualMinutes>=thresholds[i]?i:best,0);
    status=stages[idx];
    if (status!==order.status) {
      await db.updateTable("twiggyOrders").set({status,updatedAt:now()}).where("id","=",order.id).execute();
      await db.insertInto("twiggyOrderEvents").values({id:id(),orderId:order.id,status}).execute();
    }
  }
  const items=await db.selectFrom("twiggyOrderItems").selectAll().where("orderId","=",order.id).execute();
  const events=await db.selectFrom("twiggyOrderEvents").selectAll().where("orderId","=",order.id).orderBy("happenedAt").execute();
  return {orderId:order.id,status,total:order.total,etaMinutes:order.etaMinutes,items,events};
}
export async function cancelOrder(user:TwiggyUser,orderId:string) {
  const order=await db.selectFrom("twiggyOrders").selectAll().where("id","=",orderId).where("userId","=",user.id).executeTakeFirst();
  if (!order) throw new Error("Order not found for this user.");
  const current=await trackOrder(user,orderId);
  if (["OUT_FOR_DELIVERY","DELIVERED","CANCELLED"].includes(current.status)) throw new Error("This order can no longer be cancelled.");
  await db.updateTable("twiggyOrders").set({status:"CANCELLED",updatedAt:now()}).where("id","=",orderId).where("userId","=",user.id).execute();
  await db.insertInto("twiggyOrderEvents").values({id:id(),orderId,status:"CANCELLED"}).execute();
  return {orderId,status:"CANCELLED"};
}
export async function recentOrders(user:TwiggyUser) {
  return db.selectFrom("twiggyOrders").innerJoin("twiggyRestaurants","twiggyRestaurants.id","twiggyOrders.restaurantId")
    .select(["twiggyOrders.id as orderId","twiggyOrders.status","twiggyOrders.total","twiggyOrders.etaMinutes","twiggyOrders.placedAt","twiggyRestaurants.name as restaurant"])
    .where("twiggyOrders.userId","=",user.id).orderBy("twiggyOrders.placedAt","desc").limit(10).execute();
}
export async function handleGenieTurn(user:TwiggyUser,text:string) {
  const message=text.trim(), lower=message.toLowerCase();
  if (!message) return {reply:"Tell me what you feel like eating.",trace:[],cart:await viewCart(user)};
  const cartBefore=await viewCart(user);
  if (/^(show|view|open) (my )?(cart|bag)$/i.test(lower)) return {reply:cartBefore.items.length?"Here's what's in your bag. Nothing will be ordered until you confirm.":"Your bag is empty so far.",trace:[{tool:"view_cart",status:"success"}],cart:cartBefore};
  if (/^(show|view|check) (my )?(orders|order history|recent orders)$/i.test(lower)) {
    const orders=await recentOrders(user);
    return {reply:orders.length?"Here are your latest orders.":"You don't have any orders yet.",trace:[{tool:"track_order",status:"success",detail:{orders:orders.length}}],orders,cart:cartBefore};
  }
  if (/^(preview|review|checkout)( my)? (order|cart|bag)?$/i.test(lower) || /preview my order|review my bag/i.test(lower)) {
    try { const result=await previewOrder(user);return {reply:(result as any).requiresAdditionalConfirmation?(result as any).message:"Here's the order preview. Say yes only when everything looks right.",trace:[{tool:"view_cart",status:"success"},{tool:"preview_order",status:"success"}],preview:result,cart:cartBefore}; }
    catch(e){return {reply:e instanceof Error?e.message:"Your bag is empty.",trace:[],cart:cartBefore};}
  }
  if (/approve the amount|i approve|i understand.*2000|continue above 2000|proceed anyway/i.test(lower)) {
    try { const result=await previewOrder(user,true);return {reply:"Thanks. Here's the final preview with the full amount. Say yes to place the order.",trace:[{tool:"preview_order",status:"success",detail:{largeTotalAcknowledged:true}}],preview:result,cart:cartBefore}; }
    catch(e){return {reply:e instanceof Error?e.message:"Please review your cart first.",trace:[],cart:cartBefore};}
  }
  if (/^(yes|y|confirm|confirm order|place order|haan|haanji|कर दो)$/i.test(lower)) {
    const pending=await db.selectFrom("twiggyConfirmations").selectAll().where("userId","=",user.id).where("usedAt","is",null).where("expiresAt",">",now()).orderBy("createdAt","desc").executeTakeFirst();
    if (!pending) return {reply:"I don't have a live order preview to confirm. Let's review your bag first.",trace:[],cart:cartBefore};
    const placed=await placeOrder(user,pending.id);
    return {reply:"Done — your order is placed. You can follow its progress here.",trace:[{tool:"place_order",status:"success",detail:placed}],order:placed,cart:await viewCart(user)};
  }
  if (/\b(make it|make that|change it to)\s+(two|2)\b/.test(lower)) {
    try { const cart=await setLastCartItemQuantity(user,2);const preview=await previewOrder(user);return {reply:"Updated to two. Here's the revised cart preview — say yes when you're ready to place it.",trace:[{tool:"view_cart",status:"success"},{tool:"preview_order",status:"success",detail:preview}],preview,cart}; }
    catch(e){return {reply:e instanceof Error?e.message:"I need to clarify the item first.",trace:[],cart:cartBefore,clarifying:true};}
  }
  if (/swap|less spicy|milder|not so spicy/i.test(lower)) {
    try { const cart=await replaceCartItemWithLessSpicy(user);const preview=await previewOrder(user);return {reply:"I've swapped it for a milder option. Check the updated preview; say yes to place it.",trace:[{tool:"get_menu",status:"success"},{tool:"add_to_cart",status:"success"},{tool:"preview_order",status:"success",detail:preview}],preview,cart};}
    catch(e){return {reply:e instanceof Error?e.message:"I couldn't make that swap.",trace:[],cart:cartBefore,clarifying:true};}
  }
  if (/^(something nice|anything|surprise me|i'm hungry|im hungry)$/i.test(lower)) return {reply:"One quick question: are you in the mood for something spicy, comforting, or light?",trace:[],cart:cartBefore,clarifying:true};
  const amount=lower.match(/(?:under|below|less than|max(?:imum)?)\s*(?:₹|rs\.?\s*)?(\d+)/i);
  const eta=lower.match(/(?:within|in|arrives? in|under)\s*(\d+)\s*(?:min|minutes)/i);
  const spice=/spicy|hot|teekha/i.test(lower);
  const cuisine=["north indian","south indian","chinese","italian","biryani","pizza","dessert"].find(x=>lower.includes(x));
  const quantityMatch=lower.match(/\b(\d+)\s+(?:(?:[a-z]+\s+){0,2})(?:biryanis?|dosa(?:s)?|idlis?|thalis?|pizzas?|burgers?|plates?|pieces?|orders?)\b/) || lower.match(/\b(\d+)\s+(?:plates?|pieces?|orders?|people|persons?)\b/);
  const quantity=quantityMatch?Math.min(30,Number(quantityMatch[1])):/\bfor\s+(?:two|2)\b/.test(lower)?2:1;
  const dishQuery=/paneer|dosa|biryani|pizza|burger|idli|pasta|rice|noodles|thali|prawn|chicken|egg|dessert|soup/i.exec(message)?.[0];
  const restaurantQuery=lower.match(/from\s+([^,]+?)(?:,|$)/)?.[1]?.trim();
  const filters:Filters={maxPrice:amount?Number(amount[1]):undefined,maxEta:eta?Number(eta[1]):undefined,spicy:spice,cuisine:cuisine && !["biryani","pizza","dessert"].includes(cuisine)?cuisine:undefined,restaurantName:restaurantQuery,query:dishQuery==="dessert"?undefined:dishQuery};
  const restaurants=await searchRestaurants(user,filters);
  if (!restaurants.length) return {reply:"I couldn't find an open restaurant with dishes that satisfy your saved diet, allergens and filters. Shall I relax the price or delivery-time limit?",trace:[{tool:"search_restaurants",status:"success",detail:{results:0}}],cart:cartBefore,clarifying:true};
  const preferredTerms=dishQuery==="dessert"?["dessert","sweet","gulab","jamun","kheer","kulfi","brownie","cake","rasgulla","payasam"]:dishQuery?[dishQuery.toLowerCase()]:[];
  let restaurant:typeof restaurants[number]|undefined;
  let dish:any;
  for (const candidateRestaurant of restaurants) {
    const menu=await getMenu(user,candidateRestaurant.id);
    let candidates=menu.dishes.filter(x=>filters.maxPrice==null||x.price<=filters.maxPrice);
    if(filters.spicy)candidates=candidates.filter(x=>x.spiceLevel>=3);
    if(preferredTerms.length)candidates=candidates.filter(x=>preferredTerms.some(term=>x.name.toLowerCase().includes(term)));
    if(candidates.length){restaurant=candidateRestaurant;dish=candidates[0];break;}
  }
  if (!dish||!restaurant) return {reply:"I couldn't find an available dish that matches the requested food type and your saved safety profile. Would you like another category?",trace:[{tool:"get_menu",status:"success",detail:{allowed:0}}],cart:cartBefore,clarifying:true};
  try {
    if (cartBefore.items.length===0) await addToCart(user,dish.id,quantity);
    else if (cartBefore.restaurant?.id===restaurant.id) await addToCart(user,dish.id,quantity);
    else return {reply:"You already have items from another restaurant in your bag. Should I clear that bag before switching?",trace:[{tool:"search_restaurants",status:"success"}],cart:cartBefore,clarifying:true};
    const cart=await viewCart(user);
    const preview=await previewOrder(user);
    if ((preview as any).requiresAdditionalConfirmation) return {reply:(preview as any).message,trace:[{tool:"preview_order",status:"blocked"}],preview,cart};
    return {reply:`I found ${dish.name} at ${restaurant.name}. It is ${dish.spiceLevel>=3?"spicy":"mild"}, ₹${dish.price}, and the estimated delivery is ${restaurant.etaMinutes} minutes. Here's your cart preview — say yes to place the order.`,trace:[{tool:"search_restaurants",status:"success",detail:{restaurant:restaurant.name,eta:restaurant.etaMinutes}},{tool:"get_menu",status:"success",detail:{dish:dish.name}},{tool:"add_to_cart",status:"success",detail:{quantity}},{tool:"preview_order",status:"success",detail:{total:cart.total}}],preview,cart};
  } catch(e) { return {reply:e instanceof Error?e.message:"I couldn't safely update your cart.",trace:[],cart:await viewCart(user)}; }
}
