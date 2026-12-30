import net from 'node:net'

const hostnameOf = (url) => (URL.canParse(url) ? new URL(url).hostname : '')

const homeNetwork = new net.BlockList()
for (const [address, prefix] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]]) {
  homeNetwork.addSubnet(address, prefix)
}

/**
 * There is no login here, so a site that happens to be open in a browser at
 * home must be kept out. Such a site can send requests from its own address.
 * It can also point its own domain at this computer and read the answers, and
 * then the browser sends that domain as Host. The app's own pages are opened
 * by address, by localhost or by the computer's name.
 */
export function ownPagesOnly(req, res, next) {
  const host = req.headers.host ? hostnameOf(`http://${req.headers.host}`) : ''
  const from = req.headers.origin ? hostnameOf(req.headers.origin) : ''
  const homeName = net.isIP(host.replace(/^\[|\]$/g, '')) || !host.includes('.') || host.endsWith('.local')
  // The dev server on a phone asks through its proxy: its own address is the Origin, localhost is the Host.
  const ownPage = !req.headers.origin || from === host || (net.isIPv4(from) && homeNetwork.check(from))
  if (host && homeName && ownPage) return next()
  res.status(403).type('text').send('הדף נפתח רק לפי כתובת המחשב ברשת הביתית או לפי השם שלו.')
}
