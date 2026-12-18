import { execSync } from 'node:child_process';
import os from 'node:os';

const MAC_RE = /([0-9a-f]{1,2}(?:(?::|-)[0-9a-f]{1,2}){5})/i;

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
      if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(entry.address)) continue;
      candidates.push(entry.mac.toLowerCase());
    }
  }
  return candidates[0] ?? null;
}

function pingOnce(ip: string): void {
  if (process.platform === 'win32') {
    execSync(`ping -n 1 -w 300 ${ip}`, { encoding: 'utf8', timeout: 2000, stdio: 'ignore' });
  } else {
    execSync(`ping -c 1 -W 1 ${ip}`, { encoding: 'utf8', timeout: 2000, stdio: 'ignore' });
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
    out = execSync(`arp -a ${ip}`, { encoding: 'utf8', timeout: 3000 });
  } else if (process.platform === 'darwin') {
    out = execSync(`arp -n ${ip}`, { encoding: 'utf8', timeout: 3000 });
  } else {
    // Linux: prefer the neighbor table, fall back to arp
    try {
      out = execSync(`ip neigh show ${ip}`, { encoding: 'utf8', timeout: 3000 });
    } catch {
      out = execSync(`arp -n ${ip}`, { encoding: 'utf8', timeout: 3000 });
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
 * Disabled with WARP_DEVICE_BINDING=off — required behind Docker/NAT, where every
 * client shares the gateway's MAC and binding would merge all users into one profile.
 */
export function getDeviceId(ip: string | null | undefined): string | null {
  if (process.env.WARP_DEVICE_BINDING === 'off') return null;
  if (!ip) return null;
  const clean = ip.replace(/^::ffff:/, '').trim();
  if (!clean || clean === '::1' || clean === '127.0.0.1') return localMac();
  // Only LAN ranges; never try to ARP a public address
  if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(clean)) return null;
  try {
    return resolveMac(clean);
  } catch {
    return null;
  }
}
