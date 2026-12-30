// Finding the sign on the cable: the same UDP broadcast HDPlayer sends.
//
// HDPlayer sends 00000001 0100 from port 9526 to 255.255.255.255:9527 and
// the sign answers 00000001 0200 + its id, to port 9526. While a PC is
// listening on 9526 the sign also pushes its play status (0340), which
// HDPlayer acknowledges (0341); this does the same, so the sign sees the
// usual partner.

import dgram from 'node:dgram'
import { networkInterfaces } from 'node:os'
import { PC_UDP_PORT, UDP, UDP_PORT, parseUdp, searchPacket, statusAck } from './protocol.js'

/** 255.255.255.255 plus each network card's own broadcast address. */
export function broadcastAddresses() {
  const out = new Set(['255.255.255.255'])
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list || []) {
      if (net.family !== 'IPv4' || net.internal || !net.netmask) continue
      const ip = net.address.split('.').map(Number)
      const mask = net.netmask.split('.').map(Number)
      out.add(ip.map((b, i) => (b | (~mask[i] & 255))).join('.'))
    }
  }
  return [...out]
}

function bind(port) {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: false })
    socket.once('error', reject)
    socket.bind(port, () => {
      socket.removeListener('error', reject)
      socket.setBroadcast(true)
      resolve(socket)
    })
  })
}

/**
 * Looks for signs for `timeout` ms, searching again every second like
 * HDPlayer (which does it every two).
 *
 * @param {object} [o]
 * @param {string[]} [o.targets]  where to send the search; default: broadcast
 * @param {number} [o.signPort]   the sign's UDP port (the simulator may use another)
 * @returns {Promise<{signs: {id, address}[], port: number, status: object|null}>}
 */
export async function discover({ timeout = 2500, targets, signPort = UDP_PORT, localPort = PC_UDP_PORT } = {}) {
  let socket
  try {
    socket = await bind(localPort)
  } catch (e) {
    // HDPlayer, if it is open, holds 9526. The sign answers the port a search
    // came from, so any free port still works for finding it.
    if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e
    socket = await bind(0)
  }
  const port = socket.address().port
  socket.on('error', () => {})

  const found = new Map()
  let status = null
  let finish
  const done = new Promise((resolve) => { finish = resolve })
  const timer = setTimeout(finish, timeout)
  let shortTimer
  socket.on('message', (buf, rinfo) => {
    const m = parseUdp(buf)
    if (!m) return
    if (m.command === UDP.SEARCH_REPLY && m.id) {
      // One sign is the usual case; a short wait lets a second one answer too.
      if (!found.size) shortTimer = setTimeout(finish, 300)
      found.set(m.id, { id: m.id, address: rinfo.address })
    } else if (m.command === UDP.STATUS && m.seq) {
      status = { id: m.id, playing: m.playing, programIndex: m.programIndex, address: rinfo.address }
      socket.send(statusAck(m.id, m.seq), rinfo.port, rinfo.address, () => {})
    }
  })

  const packet = searchPacket()
  const to = targets?.length ? targets : broadcastAddresses()
  const search = () => {
    for (const address of to) socket.send(packet, signPort, address, () => {})
  }
  search()
  const again = setInterval(search, 1000)
  await done
  clearTimeout(timer)
  clearTimeout(shortTimer)
  clearInterval(again)
  socket.close()
  return { signs: [...found.values()], port, status }
}
