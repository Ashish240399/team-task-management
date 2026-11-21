import { LoadingPage, HeaderSkeleton, ListSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage>
      <HeaderSkeleton actions={0} />
      <ListSkeleton rows={10} />
    </LoadingPage>
  );
}
