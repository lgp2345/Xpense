import { expect, it } from "vitest";
import { sqlTemplate } from "./sql-template.js";

it("仅保留语法与占位符，隐藏行内字符串、数字及标识符", () => {
  expect(
    sqlTemplate(`select "secret", $1 from private where id=123 and note='it''s private'`),
  ).toBe("SELECT ? , $1 FROM ? WHERE ? = ? AND ? = ?");
});
it.each([
  "select $$private$$",
  "select /*private*/ 1",
  "select 1; delete from private",
  "select 'private",
  "select $tag$private$tag$",
])("复杂语句仅保留操作名 %s", (statement) => {
  expect(sqlTemplate(statement)).toBe("SELECT");
});
