import type { PaginationSettings } from "@xpense/shared";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldLabel } from "@/components/ui/field";
import type { PanelProps } from "./field-reference";
export function Toggle({
  label,
  value,
  set,
  disabled,
}: {
  label: string;
  value: boolean;
  set: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <FieldLabel className="flex items-center gap-2">
      <Checkbox aria-label={label} checked={value} onCheckedChange={set} disabled={disabled} />
      {label}
    </FieldLabel>
  );
}
export function FooterSettings({ session: { draft, change, mode } }: PanelProps) {
  const settings = draft.paginationSettings;
  const update = (patch: Partial<PaginationSettings>) =>
    change({ ...draft, paginationSettings: { ...settings, ...patch } });
  const components = draft.template.schemas.flat().map((c) => c.name);
  return (
    <fieldset disabled={mode === "view"} className="space-y-3 border-t pt-4">
      <h3 className="font-medium">分页和页尾</h3>
      {draft.template.backgroundPdf ? (
        <p className="text-sm text-muted-foreground">PDF 底图不自动增页，内容溢出时请调整版式。</p>
      ) : (
        <Toggle
          label="内容溢出时自动分页（关闭后限制打印）"
          value={settings.overflow === "auto"}
          set={(v) => update({ overflow: v ? "auto" : "limit" })}
        />
      )}
      <Toggle
        label="续页重复表头"
        value={settings.repeatHead}
        set={(repeatHead) => update({ repeatHead })}
      />
      <Toggle
        label="显示页码"
        value={settings.showPageNumber}
        set={(showPageNumber) => update({ showPageNumber })}
      />
      {(["totals", "signatures"] as const).map((key) => {
        const group = settings[key];
        const other = settings[key === "totals" ? "signatures" : "totals"];
        const label = key === "totals" ? "应收合计及大写" : "签字栏";
        return (
          <section key={key} className="space-y-2 border-t pt-3">
            <Toggle
              label={`${label}每页显示（默认仅末页）`}
              value={group.mode === "every"}
              set={(v) => update({ [key]: { ...group, mode: v ? "every" : "last" } })}
            />
            <div className="grid grid-cols-2 gap-2">
              {[...new Set([...components, ...group.names])].map((name) => (
                <Toggle
                  key={name}
                  label={name + (!components.includes(name) ? "（失效）" : "")}
                  value={group.names.includes(name)}
                  disabled={
                    mode === "view" || (!group.names.includes(name) && other.names.includes(name))
                  }
                  set={(v) =>
                    update({
                      [key]: {
                        ...group,
                        names: v ? [...group.names, name] : group.names.filter((n) => n !== name),
                      },
                    })
                  }
                />
              ))}
            </div>
          </section>
        );
      })}
    </fieldset>
  );
}
