import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import type { NestNodeApplication } from "@nestjs/platform-node";
import { ZodError } from "zod";
import { AppModule } from "./app.module.js";
import { createConsoleLogger } from "./common/logging/console-format.js";
import { ServerConfigService } from "./config/config.service.js";
import { createHttpAdapter } from "./config/http-adapter.js";
import { LoggingConfigError } from "./config/logging-config.js";
import { configureHttpApplication } from "./configure-http-application.js";
import { LogDelivery } from "./modules/system-logs/log-delivery.js";

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(
    AppModule,
    createHttpAdapter(process.env.TRUSTED_PROXY_IP),
    {
      logger: false,
      abortOnError: false,
    },
  );
  const config = app.get(ServerConfigService);
  const delivery = app.get(LogDelivery);
  delivery.start();
  app.useLogger(
    createConsoleLogger(config.env.logging, undefined, (event) => delivery.accept(event)),
  );
  app.enableShutdownHooks();
  app.setGlobalPrefix(config.apiPrefix);
  configureHttpApplication(app);

  const port = Number(process.env.PORT ?? 4000);
  try {
    await app.listen(port, "0.0.0.0");
  } catch (error) {
    await app.close();
    throw error;
  }
}

void bootstrap().catch((error: unknown) => {
  const fields =
    error instanceof LoggingConfigError
      ? error.message
      : error instanceof ZodError
        ? error.issues.map((issue) => issue.path.join("."))
        : undefined;
  process.stderr.write(JSON.stringify({ event: "startup.failed", fields }) + "\n");
  process.exitCode = 1;
});
