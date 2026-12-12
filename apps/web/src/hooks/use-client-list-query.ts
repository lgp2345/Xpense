import { type QueryKey, useQuery } from "@tanstack/react-query";
import { useListSearch } from "./use-list-search";

/** 接口返回完整列表，本地筛选和分页不参与缓存键，只有主动提交时才重新取数。 */
export function useClientListQuery<T>({
  queryKey,
  queryFn,
  initialData,
  onSearch,
}: {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  initialData?: T;
  onSearch: () => void;
}) {
  const query = useQuery({
    queryKey,
    queryFn,
    initialData,
    refetchOnMount: initialData === undefined,
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 0,
  });
  const search = useListSearch<void>(onSearch, () => queryKey);
  return {
    data: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    search,
    refresh: () => query.refetch({ throwOnError: true }),
  };
}
