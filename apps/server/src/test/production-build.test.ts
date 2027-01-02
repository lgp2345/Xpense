import { dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";

it("keeps colocated tests and test helpers out of the production build", () => {
  const configPath = fileURLToPath(new URL("../../tsconfig.build.json", import.meta.url));
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  expect(config.error).toBeUndefined();
  const root = dirname(configPath);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  expect(parsed.errors).toEqual([]);

  const files = parsed.fileNames.map((file) => relative(root, file).replaceAll("\\", "/"));
  expect(files).toContain("src/main.ts");
  expect(files).toContain("src/modules/ai-billing/subscription.service.ts");
  expect(
    files.filter(
      (file) =>
        file.startsWith("src/test/") || /(?:\.test(?:-fixture)?|-test-helpers)\.ts$/.test(file),
    ),
  ).toEqual([]);
});
