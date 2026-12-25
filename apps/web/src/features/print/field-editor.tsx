import {
  type PrintLayout,
  type ReceiptColumn,
  receiptColumns,
  receiptFields,
} from "@xpense/shared";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Field = PrintLayout["fields"][number];
export function FieldEditor({
  layout,
  onChange,
}: {
  layout: PrintLayout;
  onChange: (next: PrintLayout) => void;
}) {
  const [index, setIndex] = useState(0);
  const { fields, columns } = layout;
  const current = fields[index];
  const update = (patch: Partial<Field>) =>
    onChange({ ...layout, fields: fields.map((f, i) => (i === index ? { ...f, ...patch } : f)) });
  const keys = [...Object.keys(receiptFields), "fixed"] as Field["key"][];
  const label = (key: Field["key"]) => (key === "fixed" ? "固定文字" : receiptFields[key].label);
  function add(key: Field["key"], row?: number) {
    const free = Array.from({ length: 51 }, (_, i) => i).find(
      (i) => !fields.some((f) => f.row === i),
    );
    if (free === undefined) return;
    const next =
      row === undefined ? fields : fields.map((f) => (f.row >= row ? { ...f, row: f.row + 1 } : f));
    onChange({
      ...layout,
      fields: [
        ...next,
        {
          key,
          label: label(key),
          prefix: "",
          suffix: "",
          x: 0,
          width: 100,
          size: 10,
          row: row ?? free,
          hideIfMissing: false,
        },
      ],
    });
    setIndex(fields.length);
  }
  return (
    <section className="space-y-4 text-sm">
      <h3 className="font-medium">字段库</h3>
      <div className="flex gap-1 flex-wrap">
        {keys.map((key) => (
          <Button
            size="sm"
            variant="outline"
            key={key}
            draggable
            aria-label={`添加${label(key)}`}
            onDragStart={(e) => e.dataTransfer.setData("text/plain", key)}
            onClick={() => add(key)}
          >
            {label(key)}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        点击添加，或拖到目标字段前。第 30 行起排在明细之后。
      </p>
      <div className="flex flex-col gap-1">
        {fields
          .map((f, i) => ({ f, i }))
          .sort((a, b) => a.f.row - b.f.row)
          .map(({ f, i }) => (
            <Button
              key={i}
              variant={index === i ? "secondary" : "ghost"}
              className="justify-start"
              onClick={() => setIndex(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const key = keys.find((k) => k === e.dataTransfer.getData("text/plain"));
                if (key) add(key, f.row);
              }}
            >
              <span className="text-muted-foreground tabular-nums">{f.row}</span>
              <span className="truncate">{f.label || label(f.key)}</span>
            </Button>
          ))}
      </div>
      {current && (
        <div className="grid grid-cols-2 gap-3">
          <Label className="col-span-2 flex-col items-start">
            标签或固定文字
            <Input
              aria-label="标签或固定文字"
              value={current.label}
              onChange={(e) => update({ label: e.target.value })}
            />
          </Label>
          {(["prefix", "suffix"] as const).map((key) => (
            <Label key={key} className="flex-col items-start">
              {key === "prefix" ? "前缀" : "后缀"}
              <Input value={current[key]} onChange={(e) => update({ [key]: e.target.value })} />
            </Label>
          ))}
          {(
            [
              ["row", "行号"],
              ["x", "左侧 %"],
              ["width", "宽度 %"],
              ["size", "字号 pt"],
            ] as const
          ).map(([key, title]) => (
            <Label key={key} className="flex-col items-start">
              {title}
              <Input
                type="number"
                value={current[key]}
                onChange={(e) => update({ [key]: Number(e.target.value) })}
              />
            </Label>
          ))}
          {!["receiptNumber", "paidMinor", "fixed"].includes(current.key) && (
            <Label>
              <Checkbox
                checked={current.hideIfMissing}
                onCheckedChange={(v) => update({ hideIfMissing: v })}
              />
              缺值隐藏
            </Label>
          )}
          <Button
            variant="outline"
            onClick={() => {
              onChange({ ...layout, fields: fields.filter((_, i) => index !== i) });
              setIndex(0);
            }}
          >
            移除字段
          </Button>
        </div>
      )}
      <h3 className="font-medium">明细列</h3>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(receiptColumns) as ReceiptColumn[]).map((k) => (
          <Label key={k}>
            <Checkbox
              checked={columns.includes(k)}
              onCheckedChange={(v) =>
                onChange({
                  ...layout,
                  columns: v ? [...columns, k] : columns.filter((c) => c !== k),
                })
              }
            />
            {receiptColumns[k].label}
          </Label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["margin", "页边距 mm"],
            ["fontSize", "明细字号 pt"],
          ] as const
        ).map(([key, title]) => (
          <Label key={key} className="flex-col items-start">
            {title}
            <Input
              type="number"
              value={layout[key]}
              onChange={(e) => onChange({ ...layout, [key]: Number(e.target.value) })}
            />
          </Label>
        ))}
      </div>
    </section>
  );
}
export function PaperPicker({
  layout,
  onChange,
}: {
  layout: PrintLayout;
  onChange: (v: PrintLayout) => void;
}) {
  const sizes = [
    ["联单", 241, 140],
    ["A4", 210, 297],
    ["A5", 148, 210],
    ["58 mm", 58, null],
    ["80 mm", 80, null],
  ] as const;
  const [custom, setCustom] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <Select
        value={
          custom
            ? "custom"
            : (sizes.find(([_, w, h]) => w === layout.width && h === layout.height)?.[0] ??
              "custom")
        }
        onValueChange={(key) => {
          const size = sizes.find((s) => s[0] === key);
          setCustom(!size);
          if (size) onChange({ ...layout, width: size[1], height: size[2] });
        }}
      >
        <SelectTrigger aria-label="纸型">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {sizes.map(([key]) => (
            <SelectItem key={key} value={key}>
              {key}
            </SelectItem>
          ))}
          <SelectItem value="custom">自定义</SelectItem>
        </SelectContent>
      </Select>
      {custom && (
        <>
          <Label>
            宽度 mm
            <Input
              type="number"
              value={layout.width}
              onChange={(e) => onChange({ ...layout, width: Number(e.target.value) })}
            />
          </Label>
          <Label>
            高度 mm，留空为卷纸
            <Input
              type="number"
              value={layout.height ?? ""}
              onChange={(e) => onChange({ ...layout, height: Number(e.target.value) || null })}
            />
          </Label>
        </>
      )}
    </div>
  );
}
