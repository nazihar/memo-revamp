import { ChevronDown } from 'lucide-react'
import { Initials } from '@/components/ui/initials'

/**
 * What the account menu's trigger shows: the avatar, and from 1024 px the name, the email and a chevron. The trigger is
 * named "Account menu, {name}", so the email is only seen.
 */
export function AccountMenuFace({ name, email }: { name: string; email: string }) {
  return (
    <>
      <Initials name={name} />
      <span className="hidden min-w-0 flex-col items-start text-start lg:flex">
        <span className="max-w-full truncate text-meta leading-4 font-medium">{name}</span>
        <span className="max-w-full truncate text-xs leading-3.5 font-normal text-muted-foreground">{email}</span>
      </span>
      <ChevronDown aria-hidden="true" className="hidden text-muted-foreground lg:block" />
    </>
  )
}
