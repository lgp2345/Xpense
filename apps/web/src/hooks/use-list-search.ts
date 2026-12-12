import { type QueryKey, useQueryClient } from "@tanstack/react-query";

/** 精确刷新提交的列表。已挂载的查询立即重取，其余缓存等路由或状态切换后再请求。 */
export function useListSearch<T>(apply: (next: T) => void, keyFor: (next: T) => QueryKey) {
  const client = useQueryClient();
  return (next: T) => {
    void client.invalidateQueries(
      { queryKey: keyFor(next), exact: true, refetchType: "active" },
      { cancelRefetch: false },
    );
    apply(next);
  };
}
