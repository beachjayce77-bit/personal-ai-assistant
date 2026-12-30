const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const port = Number(process.env.PORT || 3000);
const ollamaBaseUrl = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
const model = process.env.OLLAMA_MODEL || "llama3.2";
const publicDirectory = path.join(__dirname, "public");
const maxBodyBytes = 1024 * 1024;
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8"
};

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(data));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    let bodySize = 0;
    let tooLarge = false;
    request.on("data", (chunk) => {
      bodySize += chunk.length;
      if (bodySize > maxBodyBytes) {
        tooLarge = true;
        body = "";
        return;
      }
      if (tooLarge) return;
      body += chunk;
    });
    request.on("end", () => {
      if (tooLarge) {
        reject(Object.assign(new Error("Request body is too large."), { statusCode: 413 }));
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Request body must be valid JSON."), { statusCode: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function serveStatic(request, response) {
  const requestedPath = new URL(request.url, "http://localhost").pathname;
  const relativePath = requestedPath === "/" ? "index.html" : decodeURIComponent(requestedPath.slice(1));
  const filePath = path.resolve(publicDirectory, relativePath);

  if (!filePath.startsWith(`${publicDirectory}${path.sep}`)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500);
      response.end(error.code === "ENOENT" ? "Not found" : "Unable to read file");
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(content);
  });
}

async function handleRequest(request, response) {
  if (request.method === "GET" && request.url === "/api/health") {
    try {
      const ollamaResponse = await fetch(`${ollamaBaseUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
      if (!ollamaResponse.ok) {
        sendJson(response, 503, { connected: false, model, message: "Ollama did not respond successfully." });
        return;
      }
      sendJson(response, 200, { connected: true, model });
    } catch {
      sendJson(response, 503, { connected: false, model, message: "Ollama is unavailable. Start Ollama and try again." });
    }
    return;
  }

  if (request.method === "POST" && request.url === "/api/chat") {
    let payload;
    try {
      payload = await readJson(request);
    } catch (error) {
      sendJson(response, error.statusCode || 400, { error: error.message || "Unable to read request." });
      return;
    }

    if (!Array.isArray(payload.messages) || payload.messages.length === 0) {
      sendJson(response, 400, { error: "At least one message is required." });
      return;
    }

    const messages = payload.messages.filter((message) =>
      message &&
      ["user", "assistant"].includes(message.role) &&
      typeof message.content === "string" &&
      message.content.trim()
    );
    if (messages.length !== payload.messages.length || messages.some((message) => message.content.length > 20000)) {
      sendJson(response, 400, { error: "Messages must have a user or assistant role and contain at most 20,000 characters." });
      return;
    }

    try {
      const ollamaResponse = await fetch(`${ollamaBaseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          messages: [
            {
              role: "system",
              content: "You are a thoughtful personal assistant. Help with planning, reminders, and research. Be clear about uncertainty and never claim to have checked live web sources unless the user supplied them."
            },
            ...messages
          ]
        }),
        signal: AbortSignal.timeout(120000)
      });

      if (!ollamaResponse.ok) {
        const detail = await ollamaResponse.text();
        sendJson(response, 502, { error: `Ollama returned an error (${ollamaResponse.status}).`, detail: detail.slice(0, 1000) });
        return;
      }

      const result = await ollamaResponse.json();
      const reply = result.message?.content;
      if (typeof reply !== "string" || !reply.trim()) {
        sendJson(response, 502, { error: "Ollama returned an empty reply." });
        return;
      }
      sendJson(response, 200, { reply });
    } catch (error) {
      const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
      sendJson(response, timedOut ? 504 : 503, {
        error: timedOut ? "Ollama took too long to respond." : "Could not reach Ollama. Check that it is running."
      });
    }
    return;
  }

  if (request.method === "GET") {
    serveStatic(request, response);
    return;
  }

  sendJson(response, 405, { error: "Method not allowed." });
}

const server = http.createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error("Request failed:", error);
    if (!response.headersSent) sendJson(response, 500, { error: "Unexpected server error." });
    else response.end();
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Personal AI Assistant is running at http://localhost:${port}`);
  console.log(`Ollama model: ${model} (${ollamaBaseUrl})`);
});

module.exports = { server };
