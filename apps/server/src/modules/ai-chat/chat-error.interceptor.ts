import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  Injectable,
  InternalServerErrorException,
  type NestInterceptor,
} from "@nestjs/common";
import { catchError, throwError } from "rxjs";
/** 驱动错误可能包含绑定的消息正文；仅让可公开的业务异常进入统一响应与日志。 */
@Injectable()
export class ChatErrorInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler) {
    return next
      .handle()
      .pipe(
        catchError((error: unknown) =>
          throwError(() =>
            error instanceof HttpException
              ? error
              : new InternalServerErrorException("聊天服务暂时不可用"),
          ),
        ),
      );
  }
}
