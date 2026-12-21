// `Server-Timing` of a relay: `relais` = ms spent here before the upstream call, `amont` = ms until its headers.
export function serverTiming(relaisMs: number, amontMs?: number): string {
  const relais = `relais;dur=${Math.round(relaisMs)}`;
  return amontMs === undefined ? relais : `${relais}, amont;dur=${Math.round(amontMs)}`;
}
