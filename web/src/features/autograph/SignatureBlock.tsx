import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'
import { agv } from './messages'

/**
 * A signature as documents print it (ADR-0084): the picture on its line, or the printed name in italics without one, then
 * the name, the position, whom they acted for and the time. The paper is white on every theme, as the document is.
 */
export function SignatureBlock({
  name,
  position,
  actingFor,
  picture,
  time,
  className,
}: {
  name: string
  position?: string | null | undefined
  actingFor?: string | null | undefined
  /** The picture's address; none: the printed name. */
  picture?: string | undefined
  /** When it was signed, or that the time is added. */
  time: string
  className?: string
}) {
  const intl = useIntl()
  return (
    <div className={cn('flex w-56 max-w-full flex-col text-start text-neutral-950', className)}>
      <div className="flex h-14 items-end border-b border-neutral-800 pb-0.5">
        {picture ? (
          <img
            src={picture}
            alt={intl.formatMessage(agv.pictureOf, { name })}
            className="max-h-13 max-w-[82%] object-contain object-left-bottom"
          />
        ) : (
          <span aria-hidden="true" className="truncate ps-1 font-serif text-lg text-blue-900 italic">
            {name}
          </span>
        )}
      </div>
      <strong className="mt-1 text-sm font-semibold">{name}</strong>
      {position ? <span className="text-xs">{position}</span> : null}
      {actingFor ? <span className="text-xs">{intl.formatMessage(agv.actingFor, { whom: actingFor })}</span> : null}
      <span className="text-xs text-neutral-600">{time}</span>
    </div>
  )
}
