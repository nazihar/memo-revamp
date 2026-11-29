// Base UI's OTP field with the look of shadcn's Input OTP (E01 T1, ADR-0071). shadcn's own Input OTP is built on the
// `input-otp` package, which appends a <style> element that our CSP blocks, so the redesign uses Base UI's field.
import { OTPField as OTPFieldPrimitive } from '@base-ui/react/otp-field'
import { useIntl } from 'react-intl'
import { cn } from '@/lib/utils'

/** The field: label it with `aria-labelledby` or a wrapping Base UI `Field.Label`; it renders `length` inputs. */
function OTPField({ className, ...props }: OTPFieldPrimitive.Root.Props) {
  return (
    <OTPFieldPrimitive.Root
      data-slot="otp-field"
      className={cn('flex items-center has-disabled:opacity-50', className)}
      {...props}
    />
  )
}

/** One character. Give the first the field's `aria-labelledby` (Base UI does not pass it on); the others are "Character n of m". */
function OTPFieldInput({
  className,
  index,
  length,
  ...props
}: OTPFieldPrimitive.Input.Props & { index: number; length: number }) {
  const intl = useIntl()
  return (
    <OTPFieldPrimitive.Input
      data-slot="otp-field-input"
      aria-label={
        index === 0
          ? undefined
          : intl.formatMessage(
              { id: 'otpField.character', defaultMessage: 'Character {n} of {count}' },
              { n: index + 1, count: length },
            )
      }
      className={cn(
        'relative size-8 border-y border-e border-input bg-transparent text-center text-sm transition-all outline-none first:rounded-s-lg first:border-s last:rounded-e-lg focus-visible:z-10 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:cursor-not-allowed dark:bg-input/30',
        className,
      )}
      {...props}
    />
  )
}

export { OTPField, OTPFieldInput }
