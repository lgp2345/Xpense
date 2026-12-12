import { BadRequestException } from "@nestjs/common";
import { z } from "zod";
import { apiErrorCodes } from "../../common/errors/api-error.js";

/** 保持模型可读取的字符串 schema，执行时将空白关键词视为未指定。 */
export const rentalListKeyword = z.string().trim().max(200).optional();

export function normalizeRentalListInput<T extends { keyword?: string }>(input: T) {
  if (input.keyword !== "") return input;
  const { keyword: _keyword, ...rest } = input;
  return rest;
}

const hints: Record<string, string> = {
  keyword: "关键词须为不超过 200 个字符的文本，查询全部时省略该字段。",
  page: "页码须为从 1 开始的整数。",
  pageSize: "每页数量须为 1 到 20 的整数。",
  leaseStatus: "请使用 vacant、upcoming、active 或 expiring_soon。",
  propertyId: "请使用房产查询返回的房产 UUID。",
  spaceId: "请使用空间查询返回的空间 UUID。",
  isEffectivelyActive: "请使用布尔值 true 或 false。",
};

/** 仅向模型反馈可修正的字段和规则，不回显原值、额外字段名或 Zod 内部信息。 */
export class RentalToolInputError extends BadRequestException {
  readonly errors: { field: string; message: string }[];

  constructor(error: z.ZodError) {
    super({ code: apiErrorCodes.validationFailed, message: "参数校验失败" });
    this.errors = error.issues.slice(0, 5).map((issue) => {
      const field = String(issue.path[0] ?? "input");
      if (issue.code === "unrecognized_keys")
        return { field, message: "请移除工具声明以外的参数。" };
      const message =
        hints[field] ??
        (issue.code === "invalid_format" && issue.format === "uuid"
          ? "请先查询并使用返回的有效 UUID。"
          : "请按工具声明补齐参数或修正格式。");
      return { field, message };
    });
  }
}
