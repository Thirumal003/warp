import { execFileSync } from 'node:child_process';
import os from 'node:os';

const MAC_RE = /([0-9a-f]{1,2}(?:(?::|-)[0-9a-f]{1,2}){5})/i;
const PRIVATE_IPV4_RE =
  /^(?:10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
const PROXY_HEADERS = [
  'x-forwarded-for',
  'x-real-ip',
  'cf-connecting-ip',
  'forwarded',
  'true-client-ip',
];

function isValidPrivateIpv4(ip: string): boolean {
  if (!PRIVATE_IPV4_RE.test(ip)) return false;
  return ip.split('.').every((octet) => {
    const n = Number(octet);
    return n >= 0 && n <= 255;
  });
}

export function isProxiedRequest(
  headers?: Record<string, string | string[] | undefined>
): boolean {
  if (!headers) return false;
  return PROXY_HEADERS.some((key) => {
    const value = headers[key];
    if (Array.isArray(value)) return value.some((item) => item.trim().length > 0);
    return typeof value === 'string' && value.trim().length > 0;
  });
}

function normalizeMac(raw: string): string | null {
  const match = MAC_RE.exec(raw);
  if (!match) return null;
  return match[1].toLowerCase().replace(/-/g, ':');
}

// The server machine's own MAC, used to bind clients on localhost. Virtual adapters
// (WSL, Hyper-V, VMware, ...) come first on Windows, so filter them out — binding
// to the wrong NIC would make localhost clients land on a join screen instead of
// their existing profile.
const VIRTUAL_ADAPTER_RE = /vethernet|wsl|hyper-v|vmware|virtualbox|virtual|loopback|tap|tun/i;

function localMac(): string | null {
  const interfaces = os.networkInterfaces();
  const candidates: string[] = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.internal || !entry.mac || entry.mac === '00:00:00:00:00:00') continue;
      if (VIRTUAL_ADAPTER_RE.test(name)) continue;
      // Only adapters with a private IPv4 serve LAN clients
      if (!entry.family || entry.family !== 'IPv4') continue;
      if (!isValidPrivateIpv4(entry.address)) continue;
      candidates.push(entry.mac.toLowerCase());
    }
  }
  return candidates[0] ?? null;
}

function pingOnce(ip: string): void {
  if (process.platform === 'win32') {
    execFileSync('ping', ['-n', '1', '-w', '300', ip], { timeout: 2000, stdio: 'ignore' });
  } else {
    execFileSync('ping', ['-c', '1', '-W', '1', ip], { timeout: 2000, stdio: 'ignore' });
  }
}

function resolveMac(ip: string): string | null {
  const direct = parseOutput(ip);
  if (direct) return direct;
  // The neighbor table may not have the client yet; one ping usually fixes that
  try {
    pingOnce(ip);
  } catch {
    return null;
  }
  return parseOutput(ip);
}

function parseOutput(ip: string): string | null {
  let out: string;
  if (process.platform === 'win32') {
    out = execFileSync('arp', ['-a', ip], { encoding: 'utf8', timeout: 3000 });
  } else if (process.platform === 'darwin') {
    out = execFileSync('arp', ['-n', ip], { encoding: 'utf8', timeout: 3000 });
  } else {
    // Linux: prefer the neighbor table, fall back to arp
    try {
      out = execFileSync('ip', ['neigh', 'show', ip], { encoding: 'utf8', timeout: 3000 });
    } catch {
      out = execFileSync('arp', ['-n', ip], { encoding: 'utf8', timeout: 3000 });
    }
  }
  return normalizeMac(out);
}

/**
 * Resolve a stable device id (the MAC address) for a client IP.
 * Browsers never expose MACs, so this relies on the LAN ARP table; it works only
 * for clients on the local network and returns null otherwise (localhost clients
 * bind to the server's own MAC). MAC randomization on phones can defeat this.
 *
 * Disabled with WARP_DEVICE_BINDING=off or when reverse-proxy/tunnel headers are
 * present — behind tunnels/Docker/NAT, every client shares the proxy or gateway
 * address and binding would merge all users into one profile (including Host).
 */
export function getDeviceId(
  ip: string | null | undefined,
  headers?: Record<string, string | string[] | undefined>
): string | null {
  if (process.env.WARP_DEVICE_BINDING === 'off') return null;
  if (isProxiedRequest(headers)) return null;
  if (!ip) return null;
  const clean = ip.replace(/^::ffff:/, '').trim();
  if (!clean || clean === '::1' || clean === '127.0.0.1') return localMac();
  // Only LAN ranges; never try to ARP a public address
  if (!isValidPrivateIpv4(clean)) return null;
  try {
    return resolveMac(clean);
  } catch {
    return null;
  }
}
