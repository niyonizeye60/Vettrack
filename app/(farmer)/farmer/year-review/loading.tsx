export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3">
      <div className="h-1.5 w-full animate-pulse rounded-full bg-gray-200" />
      <div className="h-[min(640px,calc(100dvh-10rem))] w-full animate-pulse rounded-3xl bg-gradient-to-br from-emerald-900/80 to-teal-700/80" />
    </div>
  )
}
