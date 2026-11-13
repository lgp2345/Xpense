import { HttpException, InternalServerErrorException } from "@nestjs/common";
/** 财务 I/O 异常可能包含 SQL 参数，禁止携带原始 message/cause 到全局响应与日志。 */
export async function withPersonalBookkeepingErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof HttpException && error.getStatus() < 500) throw error;
    throw new InternalServerErrorException("个人记账操作失败，请稍后重试");
  }
}
