import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, sign, type JsonWebKey } from 'node:crypto'
import { expect, type APIRequestContext, type APIResponse } from '@playwright/test'

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url')
const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url')

/**
 * What the phone apps do to connect and to call the server (phase 6 E01 design §1 and §2; ADR-0089), in Node: a P-256
 * key of its own, PKCE, and a DPoP proof on every call. The backend's tests have the same in `TestPhone`.
 */
export class Phone {
  readonly #key: JsonWebKey
  readonly #verifier = randomBytes(32).toString('base64url')
  readonly state = randomBytes(16).toString('base64url')
  accessToken = ''

  constructor(
    private readonly request: APIRequestContext,
    private readonly baseURL: string,
  ) {
    this.#key = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' })
  }

  get #publicKey() {
    const { crv, kty, x, y } = this.#key
    return { crv, kty, x, y }
  }

  /** The page the app opens in the phone's browser. */
  async connectPath(deviceName: string, platform: 'IOS' | 'ANDROID'): Promise<string> {
    const server = (await (await this.request.get('/api/v1/app/server')).json()) as {
      clientId: string
      redirectUri: string
      authorizationPath: string
    }
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: server.clientId,
      redirect_uri: server.redirectUri,
      code_challenge: sha256(this.#verifier),
      code_challenge_method: 'S256',
      state: this.state,
      dpop_jkt: sha256(JSON.stringify(this.#publicKey)),
      device_name: deviceName,
      platform,
    })
    return `${server.authorizationPath}?${query.toString()}`
  }

  /** Turns the address the browser was sent back to into a sign-in. */
  async finish(redirectTo: string): Promise<void> {
    const back = new URL(redirectTo)
    expect(back.searchParams.get('state')).toBe(this.state)
    const path = '/api/v1/app/oauth/token'
    const answer = await this.request.post(path, {
      headers: { DPoP: this.#proof('POST', path) },
      form: {
        grant_type: 'authorization_code',
        client_id: 'memo-app',
        code: back.searchParams.get('code') ?? '',
        redirect_uri: redirectTo.slice(0, redirectTo.indexOf('?')),
        code_verifier: this.#verifier,
      },
    })
    expect(answer.status(), await answer.text()).toBe(200)
    this.accessToken = ((await answer.json()) as { access_token: string }).access_token
  }

  async get(path: string): Promise<APIResponse> {
    return this.request.get(path, {
      headers: { Authorization: `DPoP ${this.accessToken}`, DPoP: this.#proof('GET', path, this.accessToken) },
    })
  }

  #proof(method: string, path: string, token?: string): string {
    const header = { typ: 'dpop+jwt', alg: 'ES256', jwk: this.#publicKey }
    const claims = {
      jti: randomBytes(16).toString('base64url'),
      htm: method,
      htu: new URL(path, this.baseURL).toString(),
      iat: Math.floor(Date.now() / 1000),
      ...(token ? { ath: sha256(token) } : {}),
    }
    const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`
    const key = createPrivateKey({ key: this.#key, format: 'jwk' })
    return `${input}.${sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
  }
}
