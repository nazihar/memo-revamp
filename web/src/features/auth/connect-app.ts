import type { AllowAppConnectionRequest, AppServer } from '@/api/generated/types.gen'

/** What the app adds to the connect page's address (phase 6 E01 design §1; RFC 6749, RFC 7636, RFC 9449). */
export const CONNECT_FIELDS = [
  'response_type',
  'client_id',
  'redirect_uri',
  'code_challenge',
  'code_challenge_method',
  'state',
  'dpop_jkt',
  'device_name',
  'platform',
] as const

export type ConnectSearch = Partial<Record<(typeof CONNECT_FIELDS)[number], string>>

const SHA_256 = /^[\w-]{43}$/
const STATE = /^[\w-]{16,128}$/
export const MAX_NAME = 60

/**
 * The request in the page's address, or undefined when no app of ours made it. The way back must be the server's own:
 * any other address (another site, a script) is refused before anything is shown or opened.
 */
export function connectionOf(search: ConnectSearch, server: AppServer): AllowAppConnectionRequest | undefined {
  const name = search.device_name?.trim() ?? ''
  const { platform, code_challenge: codeChallenge, dpop_jkt: keyThumbprint, state } = search
  const known =
    search.response_type === 'code' &&
    search.code_challenge_method === 'S256' &&
    search.client_id === server.clientId &&
    search.redirect_uri === server.redirectUri
  if (!known || (platform !== 'IOS' && platform !== 'ANDROID')) return undefined
  if (!codeChallenge || !SHA_256.test(codeChallenge) || !keyThumbprint || !SHA_256.test(keyThumbprint)) return undefined
  if (!state || !STATE.test(state) || !name || name.length > MAX_NAME || /\p{Cc}/u.test(name)) return undefined
  return {
    clientId: server.clientId,
    redirectUri: server.redirectUri,
    codeChallenge,
    keyThumbprint,
    state,
    deviceName: name,
    platform,
  }
}

/** The way back to the app when the person says no (RFC 6749 §4.1.2.1). */
export function refusalOf(request: AllowAppConnectionRequest): string {
  return `${request.redirectUri}?error=access_denied&state=${encodeURIComponent(request.state)}`
}

/** "Farhana" of "Farhana Rahman", and "Rafiq" of "Dr. Rafiq Ahmed": the first word that is not a title. */
export function firstName(displayName: string): string | undefined {
  const words = displayName.trim().split(/\s+/)
  return words.find((word) => word !== '' && !word.endsWith('.'))
}

/** iOS tells an app only the model, so these get the person's name; Android's own names stay as they are. */
export const isBareModel = (request: AllowAppConnectionRequest): boolean =>
  request.platform === 'IOS' && /^(iPhone|iPad)$/.test(request.deviceName)
