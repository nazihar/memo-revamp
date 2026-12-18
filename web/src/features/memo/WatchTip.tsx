import { useId, type ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * The Watch bell's tooltip (2026-12-15: the owner asked for a tooltip, not the browser's title). Base UI's tooltip is
 * visual only (ADR-0071), so the same words also describe the bell to screen readers: [children] gets them through
 * `describedBy`, an id it joins to its own `aria-describedby`.
 */
export function WatchTip({ tip, children }: { tip: string; children: (describedBy: string) => ReactElement }) {
  const id = useId()
  return (
    <>
      <Tooltip>
        <TooltipTrigger render={children(id)} />
        <TooltipContent>{tip}</TooltipContent>
      </Tooltip>
      <span id={id} className="sr-only">
        {tip}
      </span>
    </>
  )
}
