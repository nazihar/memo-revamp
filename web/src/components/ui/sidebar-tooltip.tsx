// The collapsed sidebar's tooltips (E03 T1), a chunk of their own: only a collapsed sidebar loads Base UI's tooltip and
// its positioning, so the first page's script does not grow for people who keep the sidebar open (NFR P5).
import type { ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'

/** Repeats the entry's own name beside it (ADR-0071: a tooltip never says more than the trigger's name). */
export default function SidebarTooltip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side="inline-end" align="center">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
