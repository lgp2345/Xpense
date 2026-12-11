import type { NestNodeApplication, NodeRequest, NodeResponse } from "@nestjs/platform-node";
import { observeHttp } from "./common/logging/http-log.js";
import { requestIdMiddleware } from "./common/middleware/request-id.middleware.js";
import { withoutSqlLogging } from "./common/request-context/request-context.js";
import { ServerConfigService } from "./config/config.service.js";
import { parseLoggingConfig } from "./config/logging-config.js";

export function configureHttpApplication(app: NestNodeApplication): void {
  const config = app.get(ServerConfigService);
  const policy = config.env.logging ?? parseLoggingConfig({}, "api");

  app.use(requestIdMiddleware);
  app.use((request: NodeRequest, reply: NodeResponse, next: () => void) => {
    observeHttp(request, reply, policy);
    const path = request.url?.split("?")[0];
    const logs = `/${config.env.VITE_API_PREFIX ?? "api"}/platform/logs`;
    if (path === logs || path?.startsWith(logs + "/")) return withoutSqlLogging(next);
    next();
  });
  app.enableCors({
    credentials: true,
    methods: "GET,HEAD,POST",
    exposedHeaders: ["X-Request-Id", "X-Trace-Id"],
    origin: config.env.WEB_ORIGIN,
  });
  app.useBodyParser("json", { limit: "1mb" });
  app.useBodyParser("urlencoded", { limit: "1mb", extended: false });
}
