import {
  type ColumnBinding,
  type FieldBindings,
  type FieldDef,
  previewColumn,
  type SceneCode,
} from "@xpense/shared";
import { CircleHelp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FormulaEditor } from "./formula-editor";

type Formula = Extract<ColumnBinding, { type: "formula" }>;
type Props = {
  reasons: string[];
  formula: Formula;
  label: string;
  index: number;
  binding: FieldBindings["tables"][string];
  scene: SceneCode;
  fields: FieldDef[];
  locked: boolean;
  change: (value: Formula) => void;
};
function Sample({
  binding,
  scene,
  index,
  reasons,
}: Pick<Props, "binding" | "scene" | "index" | "reasons">) {
  try {
    const rows = previewColumn(scene, binding, index);
    return (
      <div role="status" className="space-y-1 rounded-md bg-muted/60 px-3 py-2 text-xs">
        <p className="text-muted-foreground">样例试算{rows.length > 4 ? "（前 4 行）" : ""}</p>
        {rows.length === 0
          ? "当前场景暂无样例"
          : rows.slice(0, 4).map(({ label, value }) => (
              <div key={label} className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate">{label}</span>
                <span className="max-w-2/3 break-all text-right font-medium tabular-nums">
                  {value || "（留空）"}
                </span>
              </div>
            ))}
      </div>
    );
  } catch (e) {
    if (e instanceof Error && reasons.includes(e.message)) return null;
    return (
      <p role="alert" className="text-xs text-destructive">
        {e instanceof Error ? e.message : "无法试算，请检查公式"}
      </p>
    );
  }
}
export function FormulaColumn({
  formula,
  label,
  index,
  binding,
  scene,
  fields,
  locked,
  change,
  reasons,
}: Props) {
  const source = fields.find((f) => f.code === binding.dataSource);
  const local = source?.type === "table" ? source.columns : [];
  const other = binding.columns.flatMap((col, i) =>
    typeof col !== "string" && col.type === "formula" && col.code && i !== index
      ? [{ code: col.code, name: `第 ${i + 1} 列` }]
      : [],
  );
  const groups = [
    { title: "本行", items: local },
    { title: "计算列", items: other },
    {
      title: "单据",
      items: fields.filter(
        (f) => f.type !== "table" && !local.some((item) => item.code === f.code),
      ),
    },
  ];
  return (
    <div className="space-y-2 rounded-md border bg-background p-3">
      <Field className="gap-1">
        <div className="flex items-center gap-1">
          <FieldLabel className="text-xs">计算编码</FieldLabel>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground"
                  aria-label={`${label}计算编码说明`}
                >
                  <CircleHelp aria-hidden="true" />
                </Button>
              }
            />
            <TooltipContent sideOffset={4} className="max-w-64 leading-relaxed">
              计算编码在同一张表内必须唯一。其他列可用它引用本行的计算结果。例如，差值列的编码为
              difference 时，金额列可填写
              <code className="ml-1">{"{difference * unitPrice}"}</code>。
            </TooltipContent>
          </Tooltip>
        </div>
        <Input
          aria-label={`${label}计算编码`}
          value={formula.code}
          disabled={locked}
          maxLength={64}
          onChange={(e) => change({ ...formula, code: e.target.value })}
        />
      </Field>
      <FormulaEditor
        label={label}
        value={formula.expression}
        groups={groups}
        locked={locked}
        change={(expression) => change({ ...formula, expression })}
      />
      <p className="text-xs leading-5 text-muted-foreground">
        用一对大括号包住公式。其他列可引用本列的计算编码。
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Field className="gap-1">
          <FieldLabel className="text-xs">小数位</FieldLabel>
          <Select
            disabled={locked}
            value={String(formula.precision ?? "auto")}
            onValueChange={(v) =>
              change({ ...formula, precision: v === "auto" ? null : Number(v) })
            }
          >
            <SelectTrigger aria-label={`${label}小数位`} className="w-full" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">自动</SelectItem>
              {Array.from({ length: 13 }, (_, i) => (
                <SelectItem key={String(i)} value={String(i)}>
                  {i} 位
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field className="gap-1">
          <FieldLabel className="text-xs">缺少数值时</FieldLabel>
          <Select
            disabled={locked}
            value={formula.emptyValue}
            onValueChange={(v) => {
              if (v === "dash" || v === "blank" || v === "zero")
                change({ ...formula, emptyValue: v });
            }}
          >
            <SelectTrigger aria-label={`${label}空值处理`} className="w-full" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="dash">显示 —</SelectItem>
              <SelectItem value="blank">留空</SelectItem>
              <SelectItem value="zero">显示 0</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Sample reasons={reasons} binding={binding} scene={scene} index={index} />
    </div>
  );
}
