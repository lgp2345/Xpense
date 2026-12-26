import { listSchema } from "@xpense/shared";
export function validateTemplateSearch(input: unknown) {
  const result = listSchema.strip().safeParse(input);
  return result.success ? result.data : { page: 1, pageSize: 20 };
}
