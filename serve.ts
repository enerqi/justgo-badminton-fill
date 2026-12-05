/** Serve the built script on this computer only, so a userscript manager can install it from a .user.js link:
 * http://127.0.0.1:8123/justgo-badminton-fill.user.js (Ctrl+C stops it). */

const NAME = "justgo-badminton-fill.user.js";
const file = Bun.file(`dist/${NAME}`);
if (!(await file.exists())) {
  console.error("dist/justgo-badminton-fill.user.js is missing: run `just build` first");
  process.exit(1);
}
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 8123,
  fetch: (req) =>
    new URL(req.url).pathname === `/${NAME}`
      ? new Response(Bun.file(`dist/${NAME}`), { headers: { "content-type": "text/javascript; charset=utf-8" } })
      : new Response("not found", { status: 404 }),
});
console.log(`Open ${server.url}${NAME} in the browser that has the userscript manager. Ctrl+C to stop.`);
