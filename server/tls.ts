import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generate } from 'selfsigned';

export interface TlsConfig {
  key: string;
  cert: string;
  source: 'file' | 'self-signed';
  certPath: string;
}

const CERT_LIFETIME_DAYS = 365;
const RENEW_BEFORE_MS = 7 * 24 * 60 * 60 * 1000;

export function getLanIpv4Addresses(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(nets)) {
    const entries = nets[name];
    if (!entries) continue;
    for (const iface of entries) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return [...new Set(ips)].sort();
}

export function parseTlsCliOptions(argv: string[], env: NodeJS.ProcessEnv): {
  httpsEnabled: boolean;
  certPath: string | null;
  keyPath: string | null;
} {
  let httpsEnabled = env.HTTPS === 'true' || env.HTTPS === '1';
  let certPath: string | null = env.TLS_CERT?.trim() || null;
  let keyPath: string | null = env.TLS_KEY?.trim() || null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--https') {
      httpsEnabled = true;
    } else if (arg.startsWith('--tls-cert=')) {
      certPath = arg.slice('--tls-cert='.length).trim() || null;
    } else if (arg === '--tls-cert' && i + 1 < argv.length) {
      certPath = argv[++i].trim() || null;
    } else if (arg.startsWith('--tls-key=')) {
      keyPath = arg.slice('--tls-key='.length).trim() || null;
    } else if (arg === '--tls-key' && i + 1 < argv.length) {
      keyPath = argv[++i].trim() || null;
    }
  }

  if (certPath || keyPath) {
    httpsEnabled = true;
  }

  return { httpsEnabled, certPath, keyPath };
}

interface CertMeta {
  ips: string[];
  expiresAt: number;
}

export async function loadOrCreateTlsConfig(params: {
  dataDir: string;
  certPath: string | null;
  keyPath: string | null;
}): Promise<TlsConfig> {
  if (params.certPath || params.keyPath) {
    if (!params.certPath || !params.keyPath) {
      throw new Error('Both --tls-cert and --tls-key (or TLS_CERT and TLS_KEY) are required.');
    }
    const resolvedCert = path.resolve(params.certPath);
    const resolvedKey = path.resolve(params.keyPath);
    return {
      cert: fs.readFileSync(resolvedCert, 'utf8'),
      key: fs.readFileSync(resolvedKey, 'utf8'),
      source: 'file',
      certPath: resolvedCert,
    };
  }

  const tlsDir = path.join(params.dataDir, 'tls');
  const certFile = path.join(tlsDir, 'cert.pem');
  const keyFile = path.join(tlsDir, 'key.pem');
  const metaFile = path.join(tlsDir, 'meta.json');
  const lanIps = getLanIpv4Addresses();

  if (fs.existsSync(certFile) && fs.existsSync(keyFile) && fs.existsSync(metaFile)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) as CertMeta;
      const sameIps =
        Array.isArray(meta.ips) &&
        meta.ips.length === lanIps.length &&
        meta.ips.every((ip, idx) => ip === lanIps[idx]);
      const stillValid = typeof meta.expiresAt === 'number' && meta.expiresAt - Date.now() > RENEW_BEFORE_MS;
      if (sameIps && stillValid) {
        return {
          cert: fs.readFileSync(certFile, 'utf8'),
          key: fs.readFileSync(keyFile, 'utf8'),
          source: 'self-signed',
          certPath: certFile,
        };
      }
    } catch {
      // Regenerate below if metadata is unreadable
    }
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + CERT_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
  const altNames = [
    { type: 2 as const, value: 'localhost' },
    { type: 7 as const, ip: '127.0.0.1' },
    { type: 7 as const, ip: '::1' },
    ...lanIps.map((ip) => ({ type: 7 as const, ip })),
  ];

  const pems = await generate(
    [
      { name: 'commonName', value: 'Warp Local Chat' },
      { name: 'organizationName', value: 'Warp LAN' },
    ],
    {
      keyType: 'ec',
      curve: 'P-256',
      algorithm: 'sha256',
      notBeforeDate: now,
      notAfterDate: expiresAt,
      extensions: [
        { name: 'basicConstraints', cA: false, critical: true },
        {
          name: 'keyUsage',
          digitalSignature: true,
          keyEncipherment: true,
          critical: true,
        },
        { name: 'extKeyUsage', serverAuth: true },
        { name: 'subjectAltName', altNames },
      ],
    }
  );

  fs.mkdirSync(tlsDir, { recursive: true });
  fs.writeFileSync(certFile, pems.cert, { mode: 0o644 });
  fs.writeFileSync(keyFile, pems.private, { mode: 0o600 });
  fs.writeFileSync(
    metaFile,
    JSON.stringify({ ips: lanIps, expiresAt: expiresAt.getTime() }, null, 2)
  );

  return {
    cert: pems.cert,
    key: pems.private,
    source: 'self-signed',
    certPath: certFile,
  };
}
