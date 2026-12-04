import { createServer } from "node:http";
import worker from "./src/index.mjs";

export async function startWorkerTestServer(staticRoot, port = 0) {
  const { readFile } = await import("node:fs/promises");
  const { resolve, extname, sep } = await import("node:path");
  const root = resolve(staticRoot);
  const server = createServer(async (incoming, outgoing) => {
    try {
      if (new URL(incoming.url, "http://127.0.0.1").pathname === "/api/lbank") {
        const chunks = [];
        for await (const chunk of incoming) chunks.push(chunk);
        const body = Buffer.concat(chunks);
        const request = new Request("http://127.0.0.1" + incoming.url, {
          method: incoming.method,
          headers: incoming.headers,
          body: incoming.method === "GET" || incoming.method === "HEAD" || !body.length ? undefined : body
        });
        const response = await worker.fetch(request, {});
        outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
        outgoing.end(Buffer.from(await response.arrayBuffer()));
        return;
      }

      const pathname = decodeURIComponent(new URL(incoming.url, "http://127.0.0.1").pathname);
      const file = resolve(root, "." + pathname);
      if (file !== root && !file.startsWith(root + sep)) {
        outgoing.writeHead(403).end("Forbidden");
        return;
      }
      const data = await readFile(file);
      const extension = extname(file);
      const contentType = extension === ".js" ? "text/javascript; charset=utf-8" :
        extension === ".json" ? "application/json; charset=utf-8" :
        extension === ".css" ? "text/css; charset=utf-8" : "text/html; charset=utf-8";
      outgoing.writeHead(200, { "Content-Type": contentType });
      outgoing.end(data);
    } catch (error) {
      outgoing.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      outgoing.end(error.message || "Not found");
    }
  });
  await new Promise(resolveListen => server.listen(port, "127.0.0.1", resolveListen));
  const address = server.address();
  return {
    server,
    origin: "http://127.0.0.1:" + address.port,
    close: () => new Promise(resolveClose => server.close(resolveClose))
  };
}
