import { TableSkeleton } from "@/components/ui/States";

export default function Loading() {
  return (
    <div className="pt-1">
      <div className="skeleton mb-6 h-10 w-72" />
      <TableSkeleton />
    </div>
  );
}
