import { useForm } from "@tanstack/react-form";
import { printScenes, type SceneCode } from "@xpense/shared";
import { useState } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { IssueList, type PanelProps } from "./field-reference";
import { FooterSettings, Toggle } from "./footer-settings";
import { SceneChangeDialog } from "./scene-change-dialog";
export function TemplateSettings(props: PanelProps) {
  const {
    session: { draft, change, rights, mode },
    issues,
  } = props;
  const [target, setTarget] = useState<SceneCode>();
  const form = useForm({
    defaultValues: { name: draft.name, remark: draft.remark ?? "", sortOrder: draft.sortOrder },
  });
  const { basePdf } = draft.template;
  const fixed = mode === "view" || !rights.update;
  const paper = draft.template.backgroundPdf
    ? "PDF 底图（尺寸和边距固定）"
    : basePdf.width === 241 && basePdf.height === 140
      ? "横向联单纸"
      : "自定义纸张";
  return (
    <fieldset disabled={mode === "view"} className="space-y-4">
      <Field>
        <FieldLabel htmlFor="template-name">模板名称</FieldLabel>
        <form.Field name="name">
          {(field) => (
            <Input
              id="template-name"
              value={field.state.value}
              onChange={(e) => {
                field.handleChange(e.target.value);
                change({ ...draft, name: e.target.value });
              }}
            />
          )}
        </form.Field>
      </Field>
      <Field>
        <FieldLabel htmlFor="template-scene">租赁账单 · 打印场景</FieldLabel>
        <Select
          value={draft.sceneCode}
          disabled={mode === "view"}
          onValueChange={(v) => {
            const scene = printScenes().find((s) => s.sceneCode === v);
            if (scene && v !== draft.sceneCode) setTarget(scene.sceneCode);
          }}
        >
          <SelectTrigger id="template-scene" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {printScenes().map((s) => (
              <SelectItem key={s.sceneCode} value={s.sceneCode}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {target && (
        <SceneChangeDialog {...props} sceneCode={target} close={() => setTarget(undefined)} />
      )}
      <p className="text-sm font-medium">{paper} · 毫米</p>
      <div className="grid grid-cols-2 gap-3">
        {["宽度", "高度", "上边距", "右边距", "下边距", "左边距"].map((label, i) => (
          <Field key={label}>
            <FieldLabel htmlFor={`edge${i}`}>{label}</FieldLabel>
            <Input
              id={`edge${i}`}
              type="number"
              readOnly={!!draft.template.backgroundPdf}
              min={0}
              step="any"
              value={[basePdf.width, basePdf.height, ...basePdf.padding][i] ?? ""}
              onChange={(e) => {
                const v = Number(e.target.value);
                const page = structuredClone(basePdf);
                if (i === 0) page.width = v;
                else if (i === 1) page.height = v;
                else page.padding[i - 2] = v;
                change({ ...draft, template: { ...draft.template, basePdf: page } });
              }}
            />
          </Field>
        ))}
      </div>
      <FooterSettings {...props} />
      <div className="flex flex-wrap gap-4 border-t pt-4">
        <Toggle
          label="启用"
          disabled={fixed || (!draft.enabled && issues.length > 0)}
          value={draft.enabled}
          set={(enabled) => change({ ...draft, enabled, isDefault: enabled && draft.isDefault })}
        />
        <Toggle
          label="设为默认"
          disabled={fixed || !draft.enabled || (!draft.isDefault && issues.length > 0)}
          value={draft.isDefault}
          set={(isDefault) => change({ ...draft, isDefault })}
        />
      </div>
      <Field>
        <FieldLabel htmlFor="template-order">排序</FieldLabel>
        <form.Field name="sortOrder">
          {(field) => (
            <Input
              disabled={fixed}
              id="template-order"
              type="number"
              value={field.state.value}
              onChange={(e) => {
                const sortOrder = Number(e.target.value);
                field.handleChange(sortOrder);
                change({ ...draft, sortOrder });
              }}
            />
          )}
        </form.Field>
      </Field>
      <Field>
        <FieldLabel htmlFor="template-remark">备注</FieldLabel>
        <form.Field name="remark">
          {(field) => (
            <Textarea
              id="template-remark"
              value={field.state.value}
              onChange={(e) => {
                field.handleChange(e.target.value);
                change({ ...draft, remark: e.target.value || null });
              }}
            />
          )}
        </form.Field>
      </Field>
      <IssueList issues={issues} />
    </fieldset>
  );
}
