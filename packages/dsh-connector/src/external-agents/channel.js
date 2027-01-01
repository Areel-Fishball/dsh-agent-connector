/**
 * Calls to dsh-ntr's own RPC channel. The plugin offers it to DSH's page only, over DSH's listener, and DSH has no in-process way to
 * a channel, so this module calls it as that page does: over this computer's own listener, as the owner. What lets it in is a random
 * secret that lives in this process, is accepted for that channel alone, and goes with the row.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import { CHANNEL, HOST, PLUGIN } from './constants.js'

/** A call that failed: `code` is CHANNEL.error's; `reason` the plugin's own code. */
export class PluginError extends Error {
  constructor(code, reason) {
    super(reason ?? code)
    this.code = code
    this.reason = reason
  }
}

const headerOf = ({ headers }, name) => (typeof headers?.get === 'function' ? headers.get(name) : headers?.[name])
const prefix = PLUGIN.channel + '/'
/** Whether a request (its target whole, or from its path on) goes to the plugin's channel. */
const isForPlugin = ({ method, url = '' }) => method === CHANNEL.method && (URL.parse(url, CHANNEL.base)?.pathname.startsWith(prefix) ?? false)

/** @param ctx - the row's context. @returns `{call(method, payload) → Promise<value>}`, or undefined on a DSH without the services it needs */
export function openChannel(ctx) {
  const authentication = ctx.get(HOST.authentication)
  const connection = ctx.get(HOST.connection)
  const webServer = ctx.get(HOST.webServer)
  if (typeof authentication?.register !== 'function' || connection?.browserPeer === undefined || webServer === undefined) return undefined
  const secret = randomBytes(CHANNEL.secretBytes).toString('hex')
  const expected = Buffer.from(secret)
  ctx.effect(() => authentication.register({
    authenticate(request) {
      const given = headerOf(request, CHANNEL.header)
      if (typeof given !== 'string' || !isForPlugin(request)) return undefined
      const bytes = Buffer.from(given)
      return bytes.length === expected.length && timingSafeEqual(bytes, expected) ? connection.browserPeer : undefined
    },
  }), CHANNEL.label)

  /** One POST to this DSH's own listener. Its certificate names the owner's host, not this address, so it is not checked against it. */
  function post(path, body) {
    const secure = webServer.protocol === CHANNEL.secure
    const host = CHANNEL.everywhere.includes(webServer.host) ? CHANNEL.loopback : webServer.host
    return new Promise((resolve, reject) => {
      const request = (secure ? https : http).request({
        host, port: webServer.port, path, method: CHANNEL.method, timeout: CHANNEL.timeoutMs, ...(secure ? { rejectUnauthorized: false } : {}),
        headers: { 'content-type': HOST.rpc.contentType, 'content-length': Buffer.byteLength(body), [CHANNEL.header]: secret },
      }, (response) => {
        const chunks = []
        response.on('data', (chunk) => chunks.push(chunk))
        response.on('end', () => resolve(Buffer.concat(chunks).toString()))
        response.on('error', reject)
      })
      request.on('timeout', () => request.destroy(new Error(CHANNEL.error.unreachable)))
      request.on('error', reject)
      request.end(body)
    })
  }

  let calls = 0
  return Object.freeze({
    async call(method, payload = {}) {
      let result
      try {
        ({ result } = JSON.parse(await post(prefix + method, JSON.stringify({ type: HOST.rpc.request, rpcId: String(++calls), method, payload }))))
      } catch { throw new PluginError(CHANNEL.error.unreachable) }
      if (result?.ok !== true) throw new PluginError(CHANNEL.error.refused, result?.error?.code)
      return result.value
    },
  })
}
