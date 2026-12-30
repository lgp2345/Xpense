import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import type { Pool } from "@/services/ai-billing-types";
import { tokens } from "./usage-format";

export function UsageTrend({ daily }: { daily: Pool["daily"] }) {
  return (
    <section className="min-w-0 space-y-2">
      <h3 className="font-medium">每日用量 · Token</h3>
      {daily.length ? (
        <>
          <ResponsiveContainer width="100%" height={152}>
            <BarChart data={daily.map((d) => ({ ...d, value: Number(d.tokens) }))}>
              <XAxis
                dataKey="date"
                tickFormatter={(value) => value.slice(5)}
                tick={{ fontSize: 11 }}
              />
              <Tooltip
                contentStyle={{ backgroundColor: "var(--popover)", borderColor: "var(--border)" }}
                formatter={(_, __, entry) => [tokens(entry.payload.tokens), "Token"]}
              />
              <Bar dataKey="value" fill="var(--chart-1)" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
          <ul className="sr-only">
            {daily.map((d) => (
              <li key={d.date}>
                {d.date} · {tokens(d.tokens)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted-foreground">暂无每日用量</p>
      )}
    </section>
  );
}
