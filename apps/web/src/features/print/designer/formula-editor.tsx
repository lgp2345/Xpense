import { useRef, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { appendFormulaField, formulaLimit, formulaTokens } from "./formula-edit";

type Props = {
  label: string;
  value: string;
  locked: boolean;
  groups: { title: string; items: { name: string; code: string }[] }[];
  change: (text: string) => void;
};

function highlight(word: string) {
  if (/^\d/.test(word)) return "text-warning";
  if (/^['"]/.test(word)) return "text-success";
  if (word.startsWith("Math.")) return "text-chart-3";
  if (/^[\p{L}_$]/u.test(word)) return "text-chart-3 dark:text-chart-2";
  return "text-foreground";
}

export function FormulaEditor({ label, value, locked, groups, change }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const [tooLong, setTooLong] = useState(false);
  const [composing, setComposing] = useState(false);
  const layout =
    "w-full whitespace-pre-wrap break-all rounded-md border px-3 py-2 font-mono text-base leading-6 md:text-sm md:leading-6";
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium">计算公式</span>
        <Select
          value=""
          disabled={locked}
          onValueChange={(code) => {
            if (!code) return;
            const next = appendFormulaField(value, code);
            setTooLong(next === null);
            if (next !== null) change(next);
          }}
        >
          <SelectTrigger aria-label={`${label}插入字段`} size="sm" className="max-w-36 text-xs">
            <SelectValue placeholder="插入字段" />
          </SelectTrigger>
          <SelectContent>
            {groups.flatMap((group) =>
              group.items.map(({ code, name }) => (
                <SelectItem key={group.title + code + name} value={code}>
                  {group.title} · {name} · {code}
                </SelectItem>
              )),
            )}
          </SelectContent>
        </Select>
      </div>
      <div className="relative">
        <div
          aria-hidden="true"
          ref={layer}
          className={`${layout} pointer-events-none absolute inset-0 overflow-hidden forced-colors:invisible border-transparent ${composing ? "invisible" : ""}`}
        >
          {Array.from(formulaTokens(value), (token) => (
            <span key={token.index} className={highlight(token[0])}>
              {token[0]}
            </span>
          ))}
          {"\u200b"}
        </div>
        <Textarea
          aria-label={`${label}计算公式`}
          value={value}
          disabled={locked}
          maxLength={formulaLimit}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className={`${layout} relative block h-24 resize-y caret-foreground [scrollbar-width:none] transition-shadow dark:bg-transparent ${composing ? "" : "text-transparent selection:bg-muted-foreground/25 forced-colors:text-foreground"}`}
          placeholder="{currentReading - previousReading}"
          onScroll={(e) => {
            if (layer.current) layer.current.scrollTop = e.currentTarget.scrollTop;
          }}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onChange={(e) => {
            setTooLong(false);
            change(e.target.value);
          }}
        />
      </div>
      {tooLong && (
        <div role="status" className="text-xs leading-5 text-warning">
          公式过长，请缩短后再插入。
        </div>
      )}
    </>
  );
}
