/** A validator for the kit's forms (redesign E02 T6c): [message] when the trimmed text is longer than [max]. */
export function atMost(max: number, message: string) {
  return ({ value }: { value: string }) => (value.trim().length > max ? message : undefined)
}
