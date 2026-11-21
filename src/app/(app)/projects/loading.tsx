import { LoadingPage, HeaderSkeleton, CardGridSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <LoadingPage label="Loading projects">
      <HeaderSkeleton />
      <CardGridSkeleton n={6} cols={3} />
    </LoadingPage>
  );
}
