import { z } from "zod";
export const schema = z.object({
  diet: z.enum(["veg","jain","eggetarian","nonveg"]),
  allergens: z.array(z.string().trim().min(1).max(60)).max(30),
  city: z.string().trim().min(2).max(80),
  budget: z.number().int().min(0).max(100000)
});
export type InputType = z.infer<typeof schema>;
export type OutputType = { token: string };
