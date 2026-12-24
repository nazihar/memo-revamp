// The tooltip `icon-tips` shows, a chunk of its own: Base UI's tooltip and its positioning.
import { Tooltip, TooltipContent } from './tooltip'

export default function IconTip({ anchor, label }: { anchor: Element; label: string }) {
  return (
    <Tooltip open>
      {/* Hidden from assistive technology: it only repeats the button's own name. */}
      <TooltipContent anchor={anchor} aria-hidden="true" data-icon-tip-popup="">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
