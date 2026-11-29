// The kit's InputOTP (redesign E02 T3): the six-box code field of sign-in, step-up and setting up the authenticator
// (Rules §1, §6), in two groups of three, with the look of shadcn's Input OTP. Built on Base UI's OTP field (ADR-0071):
// shadcn's own Input OTP uses the `input-otp` package, which appends a <style> element that our CSP blocks (E01 T1).
//
// How Base UI's field differs from `input-otp`: each box is an <input>, not a drawing over one hidden input. They act
// as one field: one Tab stop (the box to type in next), the first box takes the whole code (`maxLength` 6 and
// `autocomplete="one-time-code"`, so the phone's code autofill and a password manager fill all six), a paste into any
// box fills them all, and Backspace and the arrows move between boxes. The first box is the field the label names
// (a `Field`'s <label for>); the others say "Character 2 of 6" and so on.
//
// Codes are digits, read left to right in every language, so the boxes stay left to right on right-to-left pages.
import { DirectionProvider } from '@base-ui/react/direction-provider'
import { OTPField } from '@base-ui/react/otp-field'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'

const LENGTH = 6

/**
 * A 6-digit code. Pass a `Field`'s props (`id`, `aria-describedby`, `aria-invalid`, `aria-required`): they go on the
 * first box, which the label names. `value` holds the digits typed so far ("" to "123456").
 */
export function InputOTP({
  id,
  value,
  onValueChange,
  onComplete,
  disabled,
  autoFocus,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  'aria-required': required,
}: {
  id?: string
  value: string
  onValueChange: (value: string) => void
  /** Called once all six digits are in. */
  onComplete?: (value: string) => void
  disabled?: boolean
  autoFocus?: boolean
  className?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean | 'true' | 'false'
  'aria-required'?: boolean | 'true' | 'false'
}) {
  const intl = useIntl()
  const box = (index: number) => (
    <OTPField.Input
      key={index}
      data-slot="input-otp-slot"
      autoFocus={autoFocus && index === 0 ? true : undefined}
      aria-label={
        index === 0
          ? undefined
          : intl.formatMessage(
              { id: 'otpField.character', defaultMessage: 'Character {n} of {count}' },
              { n: index + 1, count: LENGTH },
            )
      }
      aria-describedby={index === 0 ? describedBy : undefined}
      aria-invalid={invalid === true || invalid === 'true' ? true : undefined}
      aria-required={index === 0 ? required : undefined}
      className={cn(
        // 36 × 40 px boxes with 16 px digits (44 px high on phones and touch screens). The border is --ring, 3:1 on every
        // surface (WCAG 1.4.11): an empty box's edge is all that shows it.
        'relative h-10 w-9 border-y border-e border-ring bg-transparent text-center font-mono text-base text-foreground tabular-nums transition-colors first:rounded-s-md first:border-s last:rounded-e-md focus-visible:z-10 aria-invalid:border-destructive disabled:cursor-not-allowed dark:bg-input/30 touch:h-11 touch:w-10',
      )}
    />
  )
  return (
    <DirectionProvider direction="ltr">
      <OTPField.Root
        id={id}
        length={LENGTH}
        value={value}
        onValueChange={(next) => {
          onValueChange(next)
        }}
        onValueComplete={
          onComplete
            ? (next) => {
                onComplete(next)
              }
            : undefined
        }
        disabled={disabled}
        dir="ltr"
        data-slot="input-otp"
        // No name for the group: the first box is the field the label names, so `getByLabelText` finds one control.
        render={(props) => <div {...props} aria-labelledby={undefined} />}
        className={cn('flex w-fit items-center gap-2 has-disabled:opacity-60', className)}
      >
        <div data-slot="input-otp-group" className="flex items-center">
          {[0, 1, 2].map(box)}
        </div>
        <span data-slot="input-otp-separator" aria-hidden="true" className="h-px w-2.5 bg-ring" />
        <div data-slot="input-otp-group" className="flex items-center">
          {[3, 4, 5].map(box)}
        </div>
      </OTPField.Root>
    </DirectionProvider>
  )
}
