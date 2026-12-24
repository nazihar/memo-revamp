/** Whether [text] holds what was [typed], whatever the case; everything does while nothing is. */
export function matches(text: string, typed: string): boolean {
  return text.toLocaleLowerCase().includes(typed.trim().toLocaleLowerCase())
}
