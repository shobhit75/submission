import { z } from "zod";
export const schema=z.object({message:z.string().trim().min(1).max(2000)});
export type InputType=z.infer<typeof schema>;
