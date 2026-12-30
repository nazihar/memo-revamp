/** Leaves for the app: the address comes from the server and has the app's own scheme (ADR-0089). */
export function openApp(address: string): void {
  window.location.assign(address)
}
