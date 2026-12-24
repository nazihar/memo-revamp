// The kit's Button (redesign E02 T1): shadcn's Base UI Button (shadcn@4.23.1 add button, style base-nova) merged with
// ours. Compact density (ADR-0072, Rules §4): 32 px by default, 28 px small (tables, footers, row menus), 36 px for
// decisions and dialogs, 44 px in the room (meeting, minutes and attendance pages, Rules §11). On phones and touch
// screens (the `touch:` variant, index.css) every size is at least 44 × 44 px. Icons are 14 px in 28–32 px buttons,
// 16 px in larger ones, 18 px on touch screens.
import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { useRender } from '@base-ui/react/use-render'
import { cva, type VariantProps } from 'class-variance-authority'
import { useContext } from 'react'
import { cn } from '@/lib/utils'
import { ButtonSizeContext, type ButtonSize } from './button-size'

/** The icon-only sizes: their name shows in a tooltip (`icon-tips`). */
const ICON_SIZES: ReadonlySet<string> = new Set(['icon', 'icon-sm', 'icon-lg'])

const buttonVariants = cva(
  [
    'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-medium transition-colors select-none',
    // The global focus outline (2 px in --ring, 3:1 on every surface; index.css), not the Rules' 50 % ring: --ring at
    // half strength falls below 3:1 (WCAG 1.4.11), and an outline stays visible in forced colours where a shadow does not.
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    'disabled:pointer-events-none disabled:opacity-60 [&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0',
    'touch:min-w-11 touch:[&_svg]:size-4.5',
  ],
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        outline:
          'border border-button-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground aria-expanded:bg-accent',
        // Icon-only buttons (close, move up, remove, the bell), menu triggers and the dark bars: a button with words is
        // filled or outlined, never borderless (feature updates, item 9; `e2e/kit-guards.test.ts`).
        ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground aria-expanded:bg-accent',
        // A fill, only for the action that ends something, inside its confirm dialog (Rules §6).
        // Its hover is a darker red (--destructive-hover, 6.5:1 under white); a lighter one fell below 4.5:1.
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive-hover',
        // Outcome buttons (2026-12-13): the colour of the status the action leads to, as its badge shows it.
        // Approve and Recommend: green. Submit and Resubmit: the blue of In review. Return: the amber tint of Returned.
        // Reject: red text and border, solid red only in its confirm dialog (destructive).
        approve: 'bg-approve text-on-fill hover:bg-approve-hover',
        submit: 'bg-submit text-on-fill hover:bg-submit-hover',
        return:
          'border border-status-warn-border bg-status-warn-bg text-status-warn-fg hover:border-status-warn-fg/50 aria-expanded:border-status-warn-fg/50',
        reject:
          'border border-status-danger-border bg-card text-status-danger-fg hover:bg-status-danger-bg aria-expanded:bg-status-danger-bg',
        link: 'h-auto px-0 text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'min-h-8 px-3 touch:min-h-11 touch:px-4',
        sm: 'min-h-7 px-2.5 touch:min-h-11 touch:px-3',
        lg: 'min-h-9 px-4 [&_svg]:size-4 touch:min-h-11',
        icon: 'size-8 touch:size-11',
        'icon-sm': 'size-7 touch:size-11',
        // Beside `lg` buttons (a memo's decisions), so the row has one height.
        'icon-lg': 'size-9 touch:size-11',
        // A room's label is long and large ("Ask someone else for comments…" is 298 px): at 320 px it wraps inside the
        // button rather than push the page sideways (WCAG 1.4.10; E10 T2, the circulated minutes on dev).
        room: 'max-w-full min-h-11 px-5 py-2 text-base text-center whitespace-normal [&_svg]:size-5 touch:[&_svg]:size-5',
      } satisfies Record<ButtonSize, string>,
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

export interface ButtonProps extends Omit<ButtonPrimitive.Props, 'className'>, VariantProps<typeof buttonVariants> {
  className?: string
}

/** The button's look on another element, through Base UI's `useRender`: the element keeps its own role (a link). */
function ButtonLook({ render, ...props }: { render: ButtonPrimitive.Props['render'] } & Record<string, unknown>) {
  // A render function gets no button state here: the element is not a Base UI button.
  return useRender({ render: render as useRender.RenderProp, props })
}

/**
 * With no `size`, a Button takes its surface's size (a dialog footer gives `lg`), else `default`.
 *
 * `render` draws the button's look on another element: `render={<Link to="…" />}` is a link that looks like a button,
 * with no `role="button"` added (Base UI advises against button semantics on a link). To make a real button out of a
 * non-button element, pass `nativeButton={false}` as well; Base UI then adds the role and the keyboard handling.
 *
 * An icon-only button (`size` `icon`, `icon-sm` or `icon-lg`) shows its `aria-label` in a tooltip when pointed at or reached with
 * the keyboard (`ui/icon-tips`, one for the page). A button with a tooltip of its own passes `data-icon-tip={undefined}`.
 */
export function Button({ className, variant, size, type, render, nativeButton, children, ...rest }: ButtonProps) {
  const inherited = useContext(ButtonSizeContext)
  const classes = cn(buttonVariants({ variant, size: size ?? inherited, className }))
  const props = ICON_SIZES.has(size ?? '') ? { 'data-icon-tip': '', ...rest } : rest
  if (render !== undefined && nativeButton === undefined) {
    // With no children of its own, the element given keeps its content (`render={<Link …>Open</Link>}`).
    return (
      <ButtonLook
        render={render}
        data-slot="button"
        className={classes}
        {...props}
        {...(children === undefined ? {} : { children })}
      />
    )
  }
  return (
    <ButtonPrimitive
      data-slot="button"
      // Buttons never submit forms by accident; submit buttons say so explicitly.
      type={type ?? 'button'}
      className={classes}
      {...(render === undefined ? {} : { render })}
      {...(nativeButton === undefined ? {} : { nativeButton })}
      {...props}
    >
      {children}
    </ButtonPrimitive>
  )
}

export { buttonVariants }
