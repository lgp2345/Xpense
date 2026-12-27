import { printScenes, type TemplateSummary } from "@xpense/shared";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type RowProps, SortOrder, TemplateActions } from "./template-actions";
export function TemplateTable({
  items,
  ...props
}: Omit<RowProps, "row"> & { items: TemplateSummary[] }) {
  const scenes = printScenes();
  return (
    <div
      className={
        props.space === "platform" ? "min-w-0" : "min-w-0 overflow-hidden rounded-lg border"
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            {[
              "模板名称",
              "来源",
              "模块",
              "场景",
              "规格",
              "默认",
              "状态",
              "排序",
              "修改人",
              "修改时间",
              "操作",
            ].map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((row) => (
            <TableRow key={`${row.id}:${row.version}`}>
              <TableCell className="font-medium">{row.name}</TableCell>
              <TableCell>{row.source === "system" ? "系统" : "组织"}</TableCell>
              <TableCell>租赁账单</TableCell>
              <TableCell>{scenes.find((s) => s.sceneCode === row.sceneCode)?.name}</TableCell>
              <TableCell className="tabular-nums">
                {row.width} × {row.height} mm
              </TableCell>
              <TableCell>{row.isDefault ? "默认" : "—"}</TableCell>
              <TableCell>
                <Badge variant={row.enabled ? "secondary" : "outline"}>
                  {row.enabled ? "启用" : "停用"}
                </Badge>
              </TableCell>
              <TableCell>
                <SortOrder {...props} row={row} />
              </TableCell>
              <TableCell>{row.updatedBy}</TableCell>
              <TableCell className="tabular-nums">
                {new Date(row.updatedAt).toLocaleString("zh-CN")}
              </TableCell>
              <TableCell>
                <TemplateActions {...props} row={row} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
