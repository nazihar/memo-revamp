// shadcn/ui Button (copied source, owned by us). Compact density (ADR-0072, Rules §4): 32 px by default, 28 px small
// (tables, footers, row menus), 36 px for decisions and dialogs, 44 px in the room (meeting, minutes and attendance
// pages, Rules §11). On phones and touch screens (the `touch:` variant, index.css) every size is at least 44 × 44 px.
// Icons are 14 px in 28–32 px buttons, 16 px in larger ones, 18 px on touch screens.
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import { useContext } from 'react'
import type * as React from 'react'
import { cn } from '@/lib/utils'
import { ButtonSizeContext, type ButtonSize } from './button-size'

const buttonVariants = cva(
  [
    'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-medium transition-colors',
    // The global focus outline (2 px in --ring, 3:1 on every surface; index.css), not the Rules' 50 % ring: --ring at
    // half strength falls below 3:1 (WCAG 1.4.11), and an outline stays visible in forced colours where a shadow does not.
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    'disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-3.5 [&_svg]:shrink-0',
    'touch:min-w-11 touch:[&_svg]:size-4.5',
  ],
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        outline: 'border border-input bg-card text-foreground hover:bg-accent hover:text-accent-foreground',
        ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        link: 'h-auto px-0 text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'min-h-8 px-3 touch:min-h-11 touch:px-4',
        sm: 'min-h-7 px-2.5 touch:min-h-11 touch:px-3',
        lg: 'min-h-9 px-4 [&_svg]:size-4 touch:min-h-11',
        icon: 'size-8 touch:size-11',
        'icon-sm': 'size-7 touch:size-11',
        room: 'min-h-11 px-5 text-base [&_svg]:size-5 touch:[&_svg]:size-5',
      } satisfies Record<ButtonSize, string>,
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

export interface ButtonProps extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

/** With no `size`, a Button takes its surface's size (a dialog footer gives `lg`), else `default`. */
export function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button'
  const inherited = useContext(ButtonSizeContext)
  return (
    <Comp
      data-slot="button"
      // Buttons never submit forms by accident; submit buttons say so explicitly.
      type={asChild ? undefined : (type ?? 'button')}
      className={cn(buttonVariants({ variant, size: size ?? inherited, className }))}
      {...props}
    />
  )
}
