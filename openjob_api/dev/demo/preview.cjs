const { createSandbox, seed } = require("../sandbox.cjs");
(async () => {
  process.env.OPENJOB_DEMO = "1";
  process.env.ADMIN_EMAILS = "admin@example.com";
  const sandbox = await createSandbox();
  await seed(sandbox.pool);
  const app = require("../../src/server");
  const port = Number(process.env.DEMO_PORT || 3100);
  process.env.WEB_BASE_URL = "http://127.0.0.1:" + port;
  const server = app.listen(port, "127.0.0.1");
  server.once("listening", () => {
    console.log(
      "OpenJob demo: http://127.0.0.1:" +
        port +
        " (temporary database; email worker disabled)",
    );
  });
  const close = () =>
    server.close(async () => {
      await sandbox.close();
      process.exit(0);
    });
  process.on("SIGINT", close);
  process.on("SIGTERM", close);
  server.on("error", async (e) => {
    console.error(e.message);
    await sandbox.close();
    process.exit(1);
  });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
