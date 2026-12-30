const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
const { once } = require("node:events");
const path = require("node:path");
const { test } = require("node:test");

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

test("serves the app and proxies validated chat requests to Ollama", async (t) => {
  let receivedPayload;
  const ollama = http.createServer(async (request, response) => {
    if (request.url === "/api/tags") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ models: [] }));
      return;
    }

    let body = "";
    for await (const chunk of request) body += chunk;
    receivedPayload = JSON.parse(body);
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ message: { content: "Let’s make a plan." } }));
  });
  const ollamaPort = await listen(ollama);
  const appServer = http.createServer();
  const appPort = await listen(appServer);
  await new Promise((resolve) => appServer.close(resolve));

  const child = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: {
      ...process.env,
      PORT: String(appPort),
      OLLAMA_BASE_URL: `http://127.0.0.1:${ollamaPort}`,
      OLLAMA_MODEL: "test-model"
    },
    stdio: "ignore"
  });
  t.after(async () => {
    child.kill();
    await new Promise((resolve) => ollama.close(resolve));
  });

  let ready = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${appPort}/api/health`);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  assert.equal(ready, true, "app server should start");

  const page = await fetch(`http://127.0.0.1:${appPort}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /My Assistant/);

  const invalidChat = await fetch(`http://127.0.0.1:${appPort}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [] })
  });
  assert.equal(invalidChat.status, 400);

  const oversizedChat = await fetch(`http://127.0.0.1:${appPort}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "x".repeat(1024 * 1024 + 1) })
  });
  assert.equal(oversizedChat.status, 413);

  const chat = await fetch(`http://127.0.0.1:${appPort}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "Help me plan." }] })
  });
  assert.equal(chat.status, 200);
  assert.deepEqual(await chat.json(), { reply: "Let’s make a plan." });
  assert.equal(receivedPayload.model, "test-model");
  assert.equal(receivedPayload.stream, false);
  assert.equal(receivedPayload.messages.at(-1).content, "Help me plan.");
});
