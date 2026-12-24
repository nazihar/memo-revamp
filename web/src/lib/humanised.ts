/** "valid_from", "validFrom" or "IN_REVIEW" as people read it: "Valid from", "In review". */
export function humanised(code: string): string {
  const words = code
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replaceAll(/[_.\s]+/g, ' ')
    .trim()
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
