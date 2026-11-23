import type { NestNodeApplication, NodeRequest, NodeResponse } from "@nestjs/platform-node";

import { createRequestLogger } from "./common/logging/request-logger.js";
import { requestIdMiddleware } from "./common/middleware/request-id.middleware.js";
import { ServerConfigService } from "./config/config.service.js";

export function configureHttpApplication(app: NestNodeApplication): void {
  const config = app.get(ServerConfigService);
  const logger = createRequestLogger("HttpRequest");

  app.use(requestIdMiddleware);
  app.use((request: NodeRequest, reply: NodeResponse, next: () => void) => {
    const start = performance.now();
    reply.once("finish", () => {
      logger.log({
        event: "request.completed",
        requestId: reply.getHeader("x-request-id"),
        method: request.method,
        route: request.route?.path ?? "[unmatched]",
        statusCode: reply.statusCode,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      });
    });
    next();
  });
  app.enableCors({
    credentials: true,
    methods: "GET,HEAD,POST",
    exposedHeaders: ["X-Request-Id"],
    origin: config.env.WEB_ORIGIN,
  });
  app.useBodyParser("json", { limit: "1mb" });
  app.useBodyParser("urlencoded", { limit: "1mb", extended: false });
}
