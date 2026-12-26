import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { rentalTestDatabaseUrl } from "../test/rental-postgres-corpus.js";
import { withRentalPostgres } from "../test/rental-postgres-harness.js";

const url = rentalTestDatabaseUrl(process.env);
const comments = {
  id: "打印模板唯一标识",
  organization_id: "所属组织 ID，空值表示平台统一维护的系统模板",
  name: "用户可见的模板名称",
  scene_code: "单一打印场景编码，决定字段目录及适用业务",
  template: "pdfme 原生模板定义，包含纸张、边距、组件、位置和样式",
  field_bindings: "表格数据源、列映射及确认过的表头顺序",
  pagination_settings: "分页方式、续页表头、页码、合计和签字规则及页尾组件引用",
  is_default: "是否为所属范围及打印场景的默认模板",
  enabled: "是否允许参与业务打印",
  sort_order: "同范围模板顺序，数值小者优先",
  version: "并发修改校验版本，每次有效更新递增",
  remark: "模板使用备注",
  created_by_user_id: "创建模板的用户 ID",
  updated_by_user_id: "最后修改模板的用户 ID",
  created_at: "模板创建时间",
  updated_at: "模板最后修改时间",
  deleted_at: "逻辑删除时间，空值表示未删除",
};
it.skipIf(!url).each([false, true])(
  "隔离迁移与重复执行，验证元数据及默认项约束，先安装旧版 %s",
  async (upgrade) => {
    if (!url) throw Error("缺少测试库");
    await withRentalPostgres(url, async ({ client, applyMigrations }) => {
      if (upgrade) {
        await applyMigrations("20261213045251_chat_trace");
        expect((await client`select to_regclass('print_templates') as name`)[0]?.name).toBeNull();
      }
      await applyMigrations();
      await applyMigrations();
      expect(
        (await client`select obj_description('print_templates'::regclass,'pg_class') as label`)[0]
          ?.label,
      ).toBe("系统及组织的业务单据打印模板，保存场景、版式、绑定和分页规则");
      const columns =
        await client`select attname,col_description(attrelid,attnum) as label from pg_attribute where attrelid='print_templates'::regclass and attnum>0 and not attisdropped`;
      expect(Object.fromEntries(columns.map((c) => [c.attname, c.label]))).toEqual(comments);
      const user = randomUUID();
      await client`insert into users (id,username,email,password_hash) values (${user},'print-test','print@example.invalid','unused-test-hash')`;
      const insert = (org: string | null, enabled = true) =>
        client`insert into print_templates(organization_id,name,scene_code,template,field_bindings,pagination_settings,is_default,enabled,created_by_user_id,updated_by_user_id) values (${org},'测试','rental.bill.collection','{}','{}','{}',true,${enabled},${user},${user}) returning version`;
      await expect(insert(null, false)).rejects.toMatchObject({ code: "23514" });
      expect((await insert(null))[0]?.version).toBe(1);
      await expect(insert(null)).rejects.toMatchObject({ code: "23505" });
      for (const org of [randomUUID(), randomUUID()]) {
        await client`insert into organizations(id,name,created_by_user_id) values (${org},${org},${user})`;
        await insert(org);
        await expect(insert(org)).rejects.toMatchObject({ code: "23505" });
        await expect(client`delete from organizations where id=${org}`).rejects.toMatchObject({
          code: "23001",
          constraint_name: "print_templates_organization_fk",
        });
      }
      expect(
        (
          await client`select count(*)::int as n from print_templates where organization_id is not null and is_default`
        )[0]?.n,
      ).toBe(2);
      await expect(
        client`update print_templates set deleted_at=now() where is_default`,
      ).rejects.toMatchObject({ code: "23514" });
    });
  },
  60000,
);
