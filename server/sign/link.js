// One TCP connection to the sign, with a queue of the messages it sends.
//
// Every exchange in this protocol is "send one message, wait for one answer",
// so callers follow a straight send(), then next(type) flow.

import net from 'node:net'
import { FORBIDDEN, Framer, NAMES, T, TCP_PORT, frame, hex } from './protocol.js'

export class SignError extends Error {
  /** @param code a key the UI turns into a sentence (err.sign_<code>) */
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code)
    this.code = code
    this.detail = detail
  }
}

const name = (type) => (type === undefined ? 'any message' : NAMES[type] || `0x${type.toString(16).padStart(4, '0')}`)

export class Link {
  constructor(socket, { timeout = 10000, log } = {}) {
    this.socket = socket
    this.timeout = timeout
    this.log = log || (() => {})
    this.framer = new Framer()
    this.queue = []
    this.waiter = null
    this.closed = false
    this.error = null
    socket.setNoDelay(true)
    socket.on('data', (data) => {
      let messages
      try {
        messages = this.framer.push(data)
      } catch (e) {
        this.fail(new SignError('bad_reply', e.message))
        return
      }
      for (const m of messages) {
        // The sign sends heartbeats of its own now and then. They carry
        // nothing and would only get in the way of the answer being waited for.
        if (m.type === T.HEARTBEAT_OK) continue
        this.log('<', name(m.type), m.body.length)
        this.queue.push(m)
      }
      this.wake()
    })
    socket.on('error', (e) => this.fail(new SignError('connection_lost', e.code || e.message)))
    socket.on('close', () => {
      this.closed = true
      clearInterval(this.beat)
      this.wake()
    })
  }

  fail(error) {
    if (!this.error) this.error = error
    this.socket.destroy()
    this.wake()
  }

  wake() {
    const w = this.waiter
    if (w) {
      this.waiter = null
      w()
    }
  }

  send(type, body) {
    if (FORBIDDEN.has(type)) throw new SignError('forbidden', name(type))
    if (this.closed || this.error) throw this.error || new SignError('connection_lost', 'closed')
    this.log('>', name(type), body ? body.length : 0)
    this.socket.write(frame(type, body))
  }

  /** The next message from the sign. With `type`, anything else is an error. */
  async next(type, timeout = this.timeout) {
    const deadline = Date.now() + timeout
    while (!this.queue.length) {
      if (this.error) throw this.error
      if (this.closed) throw new SignError('connection_lost', `closed while waiting for ${name(type)}`)
      const left = deadline - Date.now()
      if (left <= 0) throw new SignError('no_answer', name(type))
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, left)
        this.waiter = () => {
          clearTimeout(timer)
          resolve()
        }
      })
    }
    const m = this.queue.shift()
    if (type !== undefined && m.type !== type) {
      throw new SignError('unexpected', `wanted ${name(type)}, got ${name(m.type)} ${m.body.toString('hex').slice(0, 40)}`)
    }
    return m
  }

  /** Waits for `type` and checks its body is exactly `want` (hex). */
  async expect(type, want, timeout) {
    const m = await this.next(type, timeout)
    if (want !== undefined && !m.body.equals(hex(want))) {
      throw new SignError('refused', `${name(type)} ${m.body.toString('hex')}`)
    }
    return m
  }

  /** HDPlayer sends a heartbeat about every 6 seconds on a connection it keeps open. */
  heartbeat(ms = 6000) {
    clearInterval(this.beat)
    this.beat = setInterval(() => {
      if (!this.closed && !this.error) this.socket.write(frame(T.HEARTBEAT))
    }, ms)
    this.beat.unref?.()
  }

  close() {
    clearInterval(this.beat)
    if (!this.closed) this.socket.end()
  }
}

/**
 * Connects and does the opening every connection starts with:
 * PC 000b 00000001, sign 000c 03000001.
 */
export function open(host, { port = TCP_PORT, timeout = 5000, log } = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host, port })
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new SignError('no_connection', `${host}:${port} timeout`))
    }, timeout)
    socket.once('error', (e) => {
      clearTimeout(timer)
      reject(new SignError('no_connection', `${host}:${port} ${e.code || e.message}`))
    })
    socket.once('connect', async () => {
      clearTimeout(timer)
      socket.removeAllListeners('error')
      const link = new Link(socket, { log })
      try {
        link.send(T.HELLO, hex('00000001'))
        await link.expect(T.HELLO_OK, '03000001', timeout)
        resolve(link)
      } catch (e) {
        link.close()
        reject(e)
      }
    })
  })
}
