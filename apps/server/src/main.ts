import "reflect-metadata";

import { ConsoleLogger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { type NestNodeApplication, NodeAdapter } from "@nestjs/platform-node";

import { AppModule } from "./app.module.js";
import { ServerConfigService } from "./config/config.service.js";
import { configureHttpApplication } from "./configure-http-application.js";

async function bootstrap() {
  const app = await NestFactory.create<NestNodeApplication>(AppModule, new NodeAdapter(), {
    logger: new ConsoleLogger({
      json: process.env.NODE_ENV === "production",
      depth: Number.POSITIVE_INFINITY,
      maxArrayLength: Number.POSITIVE_INFINITY,
      maxStringLength: Number.POSITIVE_INFINITY,
    }),
  });
  const config = app.get(ServerConfigService);
  app.setGlobalPrefix(config.apiPrefix);
  configureHttpApplication(app);

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, "0.0.0.0");
}

void bootstrap();
