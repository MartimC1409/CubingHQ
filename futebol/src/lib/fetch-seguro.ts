import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

/**
 * Pedidos HTTP a endereços vindos de fora (feeds de notícias) com defesa contra SSRF (secção 8.9):
 * - só http/https, portas 80/443, sem credenciais no URL;
 * - o endereço IP é validado no momento da ligação (lookup próprio), o que também trava
 *   «DNS rebinding»; IPs privados, locais, de documentação e multicast são recusados;
 * - redirecionamentos seguidos à mão, cada um validado de novo; limite de tamanho e de tempo.
 * Corre em Node (scripts e servidor), nunca no browser.
 */

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

function ipv4Private(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  const a = parts[0] ?? 0;
  const b = parts[1] ?? 0;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0) ||
    a >= 224
  );
}

export function isPrivateAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return ipv4Private(ip);
  if (kind !== 6) return true;
  const v = ip.toLowerCase();
  if (v === "::" || v === "::1") return true;
  const mapped = v.match(/^::ffff:(.+)$/);
  if (mapped) {
    const rest = mapped[1] as string;
    if (isIP(rest) === 4) return ipv4Private(rest);
    const hex = rest.split(":");
    if (hex.length === 2) {
      const hi = parseInt(hex[0] as string, 16);
      const lo = parseInt(hex[1] as string, 16);
      return ipv4Private(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return true;
  }
  return /^(fc|fd|fe[89ab]|ff)/.test(v) || v.startsWith("2001:db8") || v.startsWith("64:ff9b:") || v.startsWith("100::");
}

export function assertSafeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError(`URL inválido: ${raw}`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UnsafeUrlError(`Protocolo recusado: ${url.protocol}`);
  if (url.username || url.password) throw new UnsafeUrlError("URL com credenciais recusado");
  if (url.port && url.port !== "80" && url.port !== "443") throw new UnsafeUrlError(`Porta recusada: ${url.port}`);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && isPrivateAddress(host)) throw new UnsafeUrlError(`Endereço interno recusado: ${host}`);
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new UnsafeUrlError(`Nome interno recusado: ${host}`);
  return url;
}

type LookupFn = typeof dnsLookup;

function guardedLookup(base: LookupFn) {
  return (hostname: string, options: LookupOptions, callback: (err: Error | null, address: string | LookupAddress[], family?: number) => void) => {
    base(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err, "");
      const list = addresses as unknown as LookupAddress[];
      if (!list.length || list.some((a) => isPrivateAddress(a.address))) {
        return callback(new UnsafeUrlError(`Endereço interno recusado: ${hostname}`), "");
      }
      if (options.all) return callback(null, list);
      const first = list[0] as LookupAddress;
      return callback(null, first.address, first.family);
    });
  };
}

export interface SafeFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  lookup?: LookupFn;
}

export interface SafeResponse {
  status: number;
  url: string;
  headers: Record<string, string>;
  body: string;
  notModified: boolean;
}

const USER_AGENT = "Relvado/0.1 (leitor de RSS)";

function once(url: URL, options: Required<Omit<SafeFetchOptions, "lookup">> & { lookup: LookupFn }): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "GET",
        headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.8", ...options.headers },
        lookup: guardedLookup(options.lookup) as unknown as LookupFn,
        timeout: options.timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > options.maxBytes) {
            req.destroy(new Error(`Resposta maior do que ${options.maxBytes} bytes`));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          const headers: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) if (typeof v === "string") headers[k] = v;
          resolve({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks) });
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error(`Sem resposta em ${options.timeoutMs} ms`)));
    req.on("error", reject);
    req.end();
  });
}

function decode(body: Buffer, contentType: string | undefined): string {
  const charset = contentType?.match(/charset=([^;]+)/i)?.[1]?.trim().toLowerCase() ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}

export async function safeFetchText(raw: string, options: SafeFetchOptions = {}): Promise<SafeResponse> {
  const opts = {
    headers: options.headers ?? {},
    timeoutMs: options.timeoutMs ?? 10_000,
    maxBytes: options.maxBytes ?? 2_000_000,
    maxRedirects: options.maxRedirects ?? 3,
    lookup: options.lookup ?? dnsLookup,
  };
  let url = assertSafeUrl(raw);
  for (let hop = 0; ; hop++) {
    const res = await once(url, opts);
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
      if (hop >= opts.maxRedirects) throw new UnsafeUrlError("Demasiados redirecionamentos");
      url = assertSafeUrl(new URL(res.headers.location, url).toString());
      continue;
    }
    return {
      status: res.status,
      url: url.toString(),
      headers: res.headers,
      body: res.status === 304 ? "" : decode(res.body, res.headers["content-type"]),
      notModified: res.status === 304,
    };
  }
}

/** Autodescoberta RSS: só as etiquetas <link rel="alternate"> com tipo RSS ou Atom. */
export function discoverFeedLinks(html: string, baseUrl: string): string[] {
  const out: string[] = [];
  const head = html.slice(0, 300_000);
  for (const tag of head.match(/<link\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1];
    const rel = attr("rel")?.toLowerCase() ?? "";
    const type = attr("type")?.toLowerCase() ?? "";
    const href = attr("href");
    if (!href || !rel.split(/\s+/).includes("alternate")) continue;
    if (!/application\/(rss|atom)\+xml/.test(type)) continue;
    try {
      const abs = new URL(href.replace(/&amp;/g, "&"), baseUrl).toString();
      if (!out.includes(abs)) out.push(abs);
    } catch {
      // href inválido: ignora
    }
  }
  return out;
}
