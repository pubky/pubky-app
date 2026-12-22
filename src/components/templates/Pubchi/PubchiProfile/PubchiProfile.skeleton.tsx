import { Skeleton } from '@/atoms/Skeleton/Skeleton';

export function PubchiProfileSkeleton() {
  return (
    <div className="flex flex-col gap-6" data-testid="pubchi-profile-loading">
      <Skeleton className="h-48 w-full" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
