export const organizationField = { key: "keyword", label: "组织名称/编号" };
export const reportFields = [
  { key: "scope", label: "统计范围", options: { platform: "平台自用", organization: "组织" } },
  organizationField,
];
export const statuses = {
  pending: "待核算",
  calculated: "已核算",
  estimated: "估算",
  unavailable: "无法核算",
};
export const reasons: Record<string, string> = {
  "missing-price": "缺少价格",
  "missing-cache": "缺少缓存命中量",
  closed: "人工结案",
  invalid: "凭据异常",
  missing: "缺少用量",
  "total-only": "仅有总量",
};
