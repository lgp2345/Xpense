import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import { type SceneCode, sceneFor } from "@xpense/shared";
import type { AuthContext } from "../../../common/auth/auth-context.js";
import { BillsReadService } from "../../rental/bills-read.service.js";
@Injectable()
export class BillSourceService {
  constructor(private readonly bills: BillsReadService) {}
  async read(auth: AuthContext, q: { businessId: string; sceneCode: SceneCode }) {
    const bill = await this.bills.detail(auth, { id: q.businessId });
    if (sceneFor(bill.type) !== q.sceneCode)
      throw new BadRequestException("账单类型与打印场景不匹配");
    if (bill.status === "voided") throw new ConflictException("作废账单无法打印");
    return bill;
  }
}
