import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "relative overflow-hidden rounded-md bg-foreground/[0.07] dark:bg-foreground/[0.09]",
        // moving shimmer, disabled for reduced motion
        "after:absolute after:inset-0 after:-translate-x-full after:animate-[skeleton-shimmer_1.6s_ease-in-out_infinite] after:bg-gradient-to-r after:from-transparent after:via-white/60 after:to-transparent dark:after:via-white/10 motion-reduce:after:hidden",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
