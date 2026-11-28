import { createServer } from "node:https";
import { request } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";

if (process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_REF !== "refs/heads/visual-polish/premium" ||
    !process.env.LOCALAPPDATA || process.env.LOCALAPPDATA !== process.env.RUNNER_TEMP) {
  throw new Error("HTTPS proxy requires the disposable visual fixture runner.");
}
const dir = join(process.env.LOCALAPPDATA, "MadrastyBuild/qa-supabase/visual-tls");
const host = "127.0.0.1:4443";
const server = createServer({
  key: readFileSync(join(dir, "web.key")),
  cert: readFileSync(join(dir, "web.crt")),
}, (incoming, outgoing) => {
  if (incoming.headers.host !== host || !incoming.url?.startsWith("/") || incoming.url.startsWith("//")) {
    outgoing.writeHead(400).end(); return;
  }
  const headers = { ...incoming.headers, host, "x-forwarded-host": host, "x-forwarded-proto": "https", "x-forwarded-port": "4443" };
  const upstream = request({ hostname: "127.0.0.1", port: 4300, path: incoming.url,
    method: incoming.method, headers }, response => {
    const responseHeaders = { ...response.headers };
    // Next's standalone local listener constructs absolute route-handler redirects
    // using its internal localhost:4300 URL even behind this fixture TLS boundary.
    // Normalize only the observed synthetic install redirect; never rewrite other
    // origins, paths, query strings, statuses, or a real deployment response.
    if (response.statusCode === 307 && new URL(incoming.url, "https://" + host).pathname === "/install" &&
        typeof responseHeaders.location === "string" &&
        /^https:\/\/localhost:4300\/(ar|de)\/install$/.test(responseHeaders.location)) {
      const internal = new URL(responseHeaders.location);
      console.log("Fixture install redirect origin:", internal.origin, "->", "https://" + host, internal.pathname);
      responseHeaders.location = "https://" + host + internal.pathname;
    }
    outgoing.writeHead(response.statusCode ?? 502, responseHeaders);
    response.pipe(outgoing);
  });
  upstream.on("error", () => { if (!outgoing.headersSent) outgoing.writeHead(502); outgoing.end(); });
  incoming.pipe(upstream);
});
server.on("clientError", (_, socket) => socket.destroy());
server.listen(4443, "127.0.0.1");
