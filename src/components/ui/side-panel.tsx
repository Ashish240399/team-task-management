"use client"

import * as React from "react"
import { Dialog as PanelPrimitive } from "radix-ui"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { usePanelPush } from "@/components/motion/push-drawer"

/**
 * A full-height panel that slides in from the right, for forms too big for a dialog: creating and
 * editing projects, tasks, sprints and people. On a wide screen the app swings aside behind it,
 * like the "More" menu does from the left, blurred out of reach; on a phone it takes the whole screen.
 */
function SidePanel({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  usePanelPush(open)
  return (
    <PanelPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <PanelPrimitive.Portal>
        <PanelPrimitive.Overlay
          data-slot="side-panel-overlay"
          className="fixed inset-0 z-50 bg-black/30 duration-300 supports-backdrop-filter:bg-black/10 supports-backdrop-filter:backdrop-blur-[3px] data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
        />
        <PanelPrimitive.Content
          data-slot="side-panel"
          {...(description ? {} : { "aria-describedby": undefined })}
          // A press on the blurred page behind does nothing: the panel closes only from its own
          // close button, Escape, or by submitting, so a half-filled form is never lost by a stray click.
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          className={cn(
            "tt-glass-panel fixed inset-0 z-50 flex flex-col text-sm text-popover-foreground outline-none duration-300 ease-out data-open:animate-in data-open:fade-in-0 motion-safe:data-open:slide-in-from-right data-closed:animate-out data-closed:fade-out-0 motion-safe:data-closed:slide-out-to-right md:inset-y-3 md:right-3 md:left-auto md:w-[min(46rem,calc(100vw-1.5rem))] md:rounded-3xl",
            className
          )}
        >
          <header className="flex items-start gap-3 border-b border-(--glass-edge) px-5 pt-[calc(1rem+env(safe-area-inset-top))] pb-4 md:px-8 md:pt-7 md:pb-6">
            <div className="min-w-0 flex-1 space-y-1.5">
              <PanelPrimitive.Title className="font-display text-3xl leading-tight font-normal [overflow-wrap:anywhere] text-foreground md:text-4xl">
                {title}
              </PanelPrimitive.Title>
              {description && (
                <PanelPrimitive.Description className="max-w-prose text-sm text-muted-foreground">
                  {description}
                </PanelPrimitive.Description>
              )}
            </div>
            <PanelPrimitive.Close asChild>
              <Button variant="ghost" size="icon" className="-mr-2 shrink-0 rounded-full">
                <XIcon />
                <span className="sr-only">Close</span>
              </Button>
            </PanelPrimitive.Close>
          </header>
          <div
            data-slot="side-panel-body"
            className="flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:px-8 md:pt-7 md:pb-8"
          >
            {children}
          </div>
        </PanelPrimitive.Content>
      </PanelPrimitive.Portal>
    </PanelPrimitive.Root>
  )
}

export { SidePanel }
