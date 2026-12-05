import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { ProviderKind } from "@aether/core";
import { ProviderError } from "./types.js";

const ALWAYS_BLOCKED_V4 = ["169.254.169.254", "100.100.100.200"];

function parseIPv4(address: string): number[] | null {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return null;
  }
  return parts;
}

function isPrivateIPv4(address: string): boolean {
  const parts = parseIPv4(address);
  if (!parts) return false;
  const [a = 0, b = 0] = parts;
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    a === 0
  );
}

function isPrivateIPv6(address: string): boolean {
  const normalized = address.toLowerCase();
  return (
    normalized === "::1" ||
    normalized === "::" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb")
  );
}

function mappedIPv4(address: string): string | null {
  const normalized = address.toLowerCase();
  if (!normalized.startsWith("::ffff:")) return null;
  const tail = normalized.slice(7);
  if (isIP(tail) === 4) return tail;
  const groups = tail.split(":");
  if (groups.length !== 2) return null;
  const high = Number.parseInt(groups[0] ?? "", 16);
  const low = Number.parseInt(groups[1] ?? "", 16);
  if (
    !Number.isInteger(high) ||
    !Number.isInteger(low) ||
    high < 0 ||
    high > 0xffff ||
    low < 0 ||
    low > 0xffff
  ) {
    return null;
  }
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
}

function isLoopbackAddress(address: string): boolean {
  const normalized = address.toLowerCase();
  if (normalized === "::1") return true;
  const mapped = mappedIPv4(normalized);
  if (mapped) return parseIPv4(mapped)?.[0] === 127;
  return isIP(normalized) === 4 && parseIPv4(normalized)?.[0] === 127;
}

export function isLoopbackProviderUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  return isLocalHostname(url.hostname);
}

export interface UrlSafetyOptions {
  kind: ProviderKind;
  allowPrivateNetwork?: boolean;
}

export async function assertSafeProviderUrl(
  rawUrl: string,
  options: UrlSafetyOptions,
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new ProviderError("URL do provedor inválida.", options.kind, { retryable: false });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ProviderError("O provedor deve usar HTTP ou HTTPS.", options.kind);
  }
  if (url.username || url.password) {
    throw new ProviderError("Credenciais não são permitidas na URL do provedor.", options.kind);
  }
  if (url.protocol === "http:" && !isLocalHostname(url.hostname) && process.env.NODE_ENV === "production") {
    throw new ProviderError(
      "Provedores remotos devem usar HTTPS em produção.",
      options.kind,
    );
  }

  const addresses: string[] = [];
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(hostname)) {
    addresses.push(hostname);
  } else {
    try {
      const resolved = await lookup(hostname, { all: true, verbatim: true });
      addresses.push(...resolved.map((entry) => entry.address));
    } catch (error) {
      throw new ProviderError(
        `Não foi possível resolver o host do provedor (${hostname}).`,
        options.kind,
        { retryable: true, cause: error },
      );
    }
  }

  if (addresses.length === 0) {
    throw new ProviderError("O host do provedor não resolveu para nenhum endereço.", options.kind);
  }

  const local = isLocalHostname(url.hostname);
  const explicitPrivateAllowed = options.allowPrivateNetwork === true;
  const allLoopback = addresses.every(isLoopbackAddress);

  for (const address of addresses) {
    const effective = mappedIPv4(address) ?? address;
    if (ALWAYS_BLOCKED_V4.includes(effective)) {
      throw new ProviderError("Endereço de metadados bloqueado por segurança.", options.kind);
    }
    const privateAddress =
      isIP(effective) === 4 ? isPrivateIPv4(effective) : isPrivateIPv6(effective);
    if (!privateAddress) continue;
    if (explicitPrivateAllowed) continue;
    if (allLoopback && local) continue;
    throw new ProviderError(
      "O endereço do provedor aponta para uma rede privada. Use localhost ou 127.0.0.1 para integrações locais, ou habilite AETHER_ALLOW_PRIVATE_PROVIDER_URLS para redes privadas.",
      options.kind,
    );
  }

  return url;
}

export function isLocalHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  if (normalized === "localhost" || normalized.endsWith(".localhost")) return true;
  const unbracketed = normalized.replace(/^\[|\]$/g, "");
  if (unbracketed === "::1") return true;
  const mapped = mappedIPv4(unbracketed);
  if (mapped) return parseIPv4(mapped)?.[0] === 127;
  return isIP(unbracketed) === 4 && parseIPv4(unbracketed)?.[0] === 127;
}
