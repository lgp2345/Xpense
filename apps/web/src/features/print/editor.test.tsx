import { fireEvent, render, screen } from "@testing-library/react";
import { basicLayout } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { FieldEditor } from "./field-editor";

it("修改标签保持字段键，点击添加固定文字", () => {
  const change = vi.fn();
  render(<FieldEditor layout={basicLayout} onChange={change} />);
  fireEvent.change(screen.getByLabelText("标签或固定文字"), { target: { value: "房产" } });
  expect(change.mock.calls[0]?.[0].fields[0]).toMatchObject({ key: "propertyName", label: "房产" });
  fireEvent.click(screen.getByRole("button", { name: "添加固定文字" }));
  expect(change.mock.calls[1]?.[0].fields.at(-1)).toMatchObject({ key: "fixed" });
});
