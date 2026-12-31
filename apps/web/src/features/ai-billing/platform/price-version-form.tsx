import { z } from "zod";
import type { WebSessionDependency } from "@/services/web-session";
import { type BillingField, BillingForm, type Values } from "../billing-form";
import { today } from "./money";

const rate = z.string().regex(/^\d{1,12}(?:\.\d{1,8})?$/, "单价须为非负数，最多 8 位小数");
const rates = { rateHit: rate, rateMiss: rate, rateOutput: rate };
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "请使用 24 小时制 HH:mm");
const windowInput = z.object({
  ...rates,
  weekday: z.coerce.number().int().min(1).max(7),
  start: time,
  end: time,
});
export const priceInput = z
  .object({
    ...rates,
    provider: z.string().trim().min(1, "请填写厂商").max(255),
    model: z.string().trim().min(1, "请填写模型").max(256),
    timeZone: z.string().refine((value) => {
      try {
        new Intl.DateTimeFormat("zh-CN", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, "请填写有效时区"),
    effectiveAt: z.iso.datetime({ offset: true, error: "请填写含时区偏移的生效时刻" }),
    windows: z.array(windowInput).max(128),
  })
  .refine(({ windows }) => {
    const occupied = new Set<number>();
    const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
    for (const w of windows) {
      const duration = (minutes(w.end) - minutes(w.start) + 1440) % 1440;
      if (!duration) return false;
      const start = (w.weekday - 1) * 1440 + minutes(w.start);
      for (let i = 0; i < duration; i++) {
        const key = (start + i) % 10080;
        if (occupied.has(key)) return false;
        occupied.add(key);
      }
    }
    return true;
  }, "时段不能重叠，起止时间不能相同");
const weekdays = {
  "1": "周一",
  "2": "周二",
  "3": "周三",
  "4": "周四",
  "5": "周五",
  "6": "周六",
  "7": "周日",
};
const rateFields: BillingField[] = [
  { name: "rateHit", label: "缓存命中输入", type: "decimal" },
  { name: "rateMiss", label: "未命中输入", type: "decimal" },
  { name: "rateOutput", label: "输出", type: "decimal" },
];
const windowFields: BillingField[] = [
  { name: "weekday", label: "星期", options: weekdays },
  { name: "start", label: "开始", placeholder: "22:00" },
  { name: "end", label: "结束", placeholder: "06:00" },
  ...rateFields,
];
function count(v: Values) {
  return /^([1-9]\d?|1[01]\d|12[0-8])$/.test(v.count ?? "") ? Number(v.count) : 0;
}
const formSchema = z.record(z.string(), z.string()).transform((v, ctx) => {
  if (!count(v) && v.count !== "0") {
    ctx.addIssue({ code: "custom", path: ["count"], message: "请填写 0 至 128 的整数" });
    return z.NEVER;
  }
  const windows = Array.from({ length: count(v) }, (_, i) =>
    Object.fromEntries(windowFields.map((f) => [f.name, v[i + f.name] ?? ""])),
  );
  const result = priceInput.safeParse({ ...v, windows });
  if (result.success) return result.data;
  for (const issue of result.error.issues) {
    const [key, index, field] = issue.path;
    ctx.addIssue({
      code: "custom",
      path: key === "windows" ? [String(index) + String(field)] : issue.path,
      message: issue.message,
    });
  }
  return z.NEVER;
});
export function PriceVersionForm({
  session,
  onClose,
}: {
  session: WebSessionDependency;
  onClose: () => void;
}) {
  return (
    <BillingForm
      title="新增价格版本"
      description="人民币元 / 百万 Token。默认单价覆盖未指定的时段。跨午夜按开始日填写，结束时刻不含在内。历史核算结果不变。"
      action="price"
      session={session}
      onClose={onClose}
      initial={{
        provider: "",
        model: "",
        timeZone: "Asia/Shanghai",
        effectiveAt: `${today()}T00:00:00+08:00`,
        count: "0",
        rateHit: "",
        rateMiss: "",
        rateOutput: "",
      }}
      fields={(v) => [
        { name: "provider", label: "厂商" },
        { name: "model", label: "模型" },
        { name: "timeZone", label: "分时时区" },
        { name: "effectiveAt", label: "生效时刻（含偏移）" },
        ...rateFields,
        { name: "count", label: "每周时段数（0 为统一价格）", type: "integer" },
        ...Array.from({ length: count(v) }, (_, i) =>
          windowFields.map((f) => ({
            ...f,
            name: i + f.name,
            label: `时段 ${i + 1} · ${f.label}`,
          })),
        ).flat(),
      ]}
      schema={formSchema}
      submit={(data, requestId) => session.aiBillingApi.savePrice({ ...data, requestId })}
    />
  );
}
