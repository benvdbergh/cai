// A stand-in for an Ollama-compatible embedding runtime, for tests (FEAT-019).
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeRuntime {
  port: number;
  /** The bodies of the `/api/embed` requests received, in order. */
  requests: { model: string; input: string[]; keep_alive?: string }[];
  close(): Promise<void>;
}

/** A small deterministic vector: word hashes folded into `dimensions` buckets. */
export function fakeVector(text: string, dimensions: number): number[] {
  const v: number[] = new Array<number>(dimensions).fill(0);
  for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    let h = 0;
    for (const ch of word) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    v[h % dimensions]! += 1;
  }
  if (!v.some((x) => x !== 0)) v[0] = 1;
  return v;
}

export async function startFakeRuntime(options: { dimensions: number; model?: string; port?: number }): Promise<FakeRuntime> {
  const requests: FakeRuntime["requests"] = [];
  const server: Server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c));
    req.on("end", () => {
      if (req.method !== "POST" || req.url !== "/api/embed") {
        res.writeHead(404).end();
        return;
      }
      const body = JSON.parse(Buffer.concat(parts).toString("utf8")) as { model: string; input: string | string[]; keep_alive?: string };
      const input = Array.isArray(body.input) ? body.input : [body.input];
      requests.push({ ...body, input });
      if (options.model && body.model !== options.model) {
        res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ error: `model "${body.model}" not found, try pulling it first` }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ model: body.model, embeddings: input.map((t) => fakeVector(t, options.dimensions)) }));
    });
  });
  await new Promise<void>((ok) => server.listen(options.port ?? 0, "127.0.0.1", () => ok()));
  return {
    port: (server.address() as AddressInfo).port,
    requests,
    close: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}
