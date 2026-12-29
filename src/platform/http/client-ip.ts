// src/platform/http/client-ip.ts

import type { IncomingHttpHeaders } from "node:http";
import { isIPv6 } from "node:net";

// el alojamiento (Render, tras Cloudflare) escribe aquí el origen y rechaza que lo mande el cliente.
// X-Forwarded-For no sirve: varía de longitud y admite entradas falsas. Si cambia el alojamiento,
// hay que volver a comprobarlo
const ORIGIN_HEADER = "cf-connecting-ip";

// una conexión IPv6 dispone de toda su red /64: contar por dirección permitiría esquivar el límite
function ipv6Network(address: string): string {
  const [head = "", tail] = address.toLowerCase().split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  const missing = tail === undefined ? 0 : 8 - headGroups.length - tailGroups.length;
  const groups = [...headGroups, ...Array(Math.max(0, missing)).fill("0"), ...tailGroups];

  return groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":");
}

function clientKey(headers: IncomingHttpHeaders, socketAddress: string): string {
  const header = headers[ORIGIN_HEADER];
  const address = typeof header === "string" && header ? header : socketAddress;

  return isIPv6(address) && !address.includes(".") ? ipv6Network(address) : address;
}

export { clientKey };
