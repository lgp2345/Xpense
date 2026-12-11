import { Injectable, NotFoundException } from "@nestjs/common";
import type { LogQuery, OperationQuery } from "@xpense/shared";
import { LogsRepository } from "./logs.repository.js";
@Injectable()
export class LogsService {
  constructor(private readonly repository: LogsRepository) {}
  list(query: LogQuery) {
    return this.repository.list(query);
  }
  async detail(id: string) {
    const row = await this.repository.detail(id);
    if (!row) throw new NotFoundException("日志不存在或已过期");
    return row;
  }
  async trace(traceId: string) {
    const items = await this.repository.trace(traceId);
    if (!items.length) throw new NotFoundException("链路已过期或未采集");
    return { items: items.slice(0, 200), truncated: items.length > 200 };
  }

  operations(query: OperationQuery) {
    return this.repository.operations(query);
  }
  async operation(id: string) {
    const row = await this.repository.operation(id);
    if (!row) throw new NotFoundException("操作记录不存在或已过期");
    return row;
  }
}
