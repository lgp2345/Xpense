import { NodeAdapter } from "@nestjs/platform-node";

export function createHttpAdapter(address?: string) {
  return new NodeAdapter({ trustProxy: address ?? false });
}
