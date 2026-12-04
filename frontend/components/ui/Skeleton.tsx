import React from 'react';

interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export function Skeleton({ className = '', ...props }: SkeletonProps) {
  return (
    <div
      className={`animate-pulse bg-slate-200/80 rounded-xl ${className}`}
      aria-hidden="true"
      {...props}
    />
  );
}

export function StatCardSkeleton() {
  return (
    <div className="bg-white rounded-[30px] md:rounded-2xl px-4 py-3.5 sm:p-5 border border-slate-200/80 shadow-sm flex flex-col justify-between space-y-3 sm:space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-3 w-20 sm:w-28 rounded-full" />
        <Skeleton className="h-7 w-7 sm:h-8 sm:w-8 rounded-full md:rounded-xl shrink-0" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-6 sm:h-7 w-14 sm:w-20 rounded-full" />
        <Skeleton className="h-3 w-24 sm:w-36 rounded-full" />
      </div>
    </div>
  );
}

export function ConversationItemSkeleton() {
  return (
    <div className="p-3 border-b border-slate-100 flex items-center gap-3">
      <Skeleton className="w-10 h-10 rounded-full shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="flex justify-between">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-2.5 w-12" />
        </div>
        <Skeleton className="h-2.5 w-40" />
      </div>
    </div>
  );
}
