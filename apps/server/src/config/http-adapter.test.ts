import type { NestNodeApplication, NodeRequest, NodeResponse } from "@nestjs/platform-node";
import { Test } from "@nestjs/testing";
import { expect, it } from "vitest";
import { createHttpAdapter } from "./http-adapter.js";

it("仅接受来自指定 Web 容器的客户端 IP，区分不同登录来源", async () => {
  const module = await Test.createTestingModule({}).compile();
  const app = module.createNestApplication<NestNodeApplication>(createHttpAdapter("172.29.81.2"));
  app.use((req: NodeRequest, res: NodeResponse) => res.end(req.ip));
  await app.init();
  try {
    const ip = async (remoteAddress: string, client: string) =>
      (
        await app.inject({
          url: "/",
          method: "GET",
          remoteAddress,
          headers: { "x-forwarded-for": client },
        })
      ).body;
    expect(await ip("172.29.81.2", "192.0.2.1")).toBe("192.0.2.1");
    expect(await ip("172.29.81.2", "192.0.2.2")).toBe("192.0.2.2");
    expect(await ip("172.29.81.3", "192.0.2.1")).toBe("172.29.81.3");
  } finally {
    await app.close();
  }
});
