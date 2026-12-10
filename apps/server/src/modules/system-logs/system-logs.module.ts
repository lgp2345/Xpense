import { Module } from "@nestjs/common";
import { LogDelivery } from "./log-delivery.js";
import { LogWriterRepository } from "./log-writer.repository.js";
@Module({ providers: [LogDelivery, LogWriterRepository], exports: [LogDelivery] })
export class SystemLogsModule {}
