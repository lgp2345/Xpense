import { type ArgumentsHost, Catch } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { AllExceptionsFilter } from "../../common/filters/all-exceptions.filter.js";
import { OperationWriter } from "./operation-writer.js";

@Catch()
export class OperationExceptionFilter extends AllExceptionsFilter {
  constructor(
    adapter: HttpAdapterHost,
    private readonly writer: OperationWriter,
  ) {
    super(adapter);
  }
  override catch(error: unknown, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<{
      method: string;
      route?: { path: string };
      sessionContext?: SessionAuthContext;
    }>();
    const path = req.route?.path ?? "";
    const match = path.match(
      /\/(auth|members|roles|menus|organizations\/settings|organizations\/menus|organizations|rental-contracts|rental-bills|rental-period-bills|rental-receipts|rental-refunds|rental-settlements)\/(login|logout|add|edit-order|reset|create|create-confirmed|update|edit|permissions\/edit|delete|confirm|confirm-deposit|cancel|change-parties|terminate|revoke-termination|renew|generate|void|revoke|settle|close)$/,
    );
    if (req.method === "POST" && match?.[1] && match[2]) {
      const auth = req.sessionContext;
      this.writer.enqueueOutcome({
        action: `${match[1]}.${match[2]}.failed`,
        targetType: match[1],
        result: "failed",
        actorUserId: auth?.userId,
        organizationId: auth?.organizationId,
        space: auth?.accessScope,
      });
    }
    super.catch(error, host);
  }
}
