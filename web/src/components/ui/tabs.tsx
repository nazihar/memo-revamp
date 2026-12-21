// The kit's Tabs (redesign E02 T1): shadcn's Base UI Tabs (shadcn@4.23.1 add tabs, style base-nova) with the Rules'
// three looks (§6, §9), chosen on the list:
// - `underline`: page sections (committee and meeting pages); 36 px tabs over a hairline.
// - `segmented`: memo sections (as every memo board draws them, 2026-12-13) and the main filter of admin and list
//   pages; a 36 px muted track with the chosen tab raised.
// - `pills`: phones; one row that scrolls sideways instead of wrapping.
// Every look is 44 px on phones and touch screens. Arrow keys move between tabs and choose (`activateOnFocus`, as the
// Radix tabs before them did); Home and End go to the ends; the direction follows the page (right-to-left).
import { Tabs as TabsPrimitive } from '@base-ui/react/tabs'
import { cva } from 'class-variance-authority'
import { createContext, useContext, useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

export type TabsLook = 'underline' | 'segmented' | 'pills'

const LookContext = createContext<TabsLook>('underline')

export function Tabs({
  className,
  orientation = 'horizontal',
  ...props
}: Omit<TabsPrimitive.Root.Props, 'className'> & { className?: string }) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      orientation={orientation}
      className={cn('group/tabs flex gap-3 data-horizontal:flex-col', className)}
      {...props}
    />
  )
}

const listLooks = cva('text-muted-foreground', {
  variants: {
    look: {
      // Wraps onto a second line rather than widen the page at 320 px (400 % zoom, WCAG 1.4.10).
      underline: 'flex flex-wrap gap-1 border-b',
      segmented: 'inline-flex w-fit max-w-full flex-wrap items-center gap-0.5 rounded-lg bg-muted p-[3px]',
      pills: 'no-scrollbar flex max-w-full gap-1.5 overflow-x-auto',
    },
  },
})

const tabLooks = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap text-sm font-medium transition-colors',
    'hover:text-foreground data-disabled:pointer-events-none data-disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0',
    'touch:min-h-11 touch:min-w-11',
  ],
  {
    variants: {
      look: {
        underline:
          '-mb-px min-h-9 border-b-2 border-transparent px-3 data-active:border-primary data-active:font-semibold data-active:text-foreground',
        segmented:
          'min-h-[30px] rounded-[7px] border border-transparent px-2.5 data-active:border-border data-active:bg-background data-active:text-foreground data-active:shadow-xs',
        pills:
          'min-h-8 rounded-full bg-muted px-3 text-foreground data-active:bg-primary data-active:text-primary-foreground',
      },
    },
  },
)

/**
 * Brings the chosen pill into view again once the page's fonts are in (pills only). Base UI scrolls the row to the chosen
 * tab when the tabs mount; if Geist was still loading then, the row was measured in the fallback font and ends at another
 * offset once the font swaps in, so the row's position depended on the font's timing (the phone shots' flake). From the
 * row's start, the chosen tab's far edge is lined up with the row's, as Base UI's own scroll does.
 */
function useChosenPillInView(look: TabsLook) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (look !== 'pills' || typeof document === 'undefined' || !('fonts' in document)) return
    let live = true
    void document.fonts.ready.then(() => {
      const row = ref.current
      const chosen = row?.querySelector<HTMLElement>('[data-active]')
      if (!live || !row || !chosen || row.scrollWidth <= row.clientWidth) return
      row.scrollLeft = 0
      const box = row.getBoundingClientRect()
      const tab = chosen.getBoundingClientRect()
      if (getComputedStyle(row).direction === 'rtl') {
        if (tab.left < box.left) row.scrollLeft = tab.left - box.left
      } else if (tab.right > box.right) {
        row.scrollLeft = tab.right - box.right
      }
    })
    return () => {
      live = false
    }
  }, [look])
  return ref
}

export function TabsList({
  className,
  look = 'underline',
  activateOnFocus = true,
  ...props
}: Omit<TabsPrimitive.List.Props, 'className'> & { className?: string; look?: TabsLook }) {
  const ref = useChosenPillInView(look)
  return (
    <LookContext.Provider value={look}>
      <TabsPrimitive.List
        ref={ref}
        data-slot="tabs-list"
        data-look={look}
        activateOnFocus={activateOnFocus}
        className={cn(listLooks({ look }), className)}
        {...props}
      />
    </LookContext.Provider>
  )
}

export function TabsTrigger({
  className,
  ...props
}: Omit<TabsPrimitive.Tab.Props, 'className'> & { className?: string }) {
  const look = useContext(LookContext)
  return <TabsPrimitive.Tab data-slot="tabs-trigger" className={cn(tabLooks({ look }), className)} {...props} />
}

export function TabsContent({
  className,
  ...props
}: Omit<TabsPrimitive.Panel.Props, 'className'> & { className?: string }) {
  return <TabsPrimitive.Panel data-slot="tabs-content" className={cn('flex-1 text-sm', className)} {...props} />
}
