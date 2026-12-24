/** Takes the author to the first problem on the page, once it shows. */
export function focusProblem(): void {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>('[data-submit-problem]')
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el?.focus({ preventScroll: true })
  })
}
