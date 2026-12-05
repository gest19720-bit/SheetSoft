// Serve the SheetSoft preview on this computer without installing packages.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const projectFolder = path.resolve(__dirname);
const port = 4173;
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

const server = http.createServer(function (request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Only GET and HEAD requests are supported.");
    return;
  }

  let requestedPath;
  try {
    requestedPath = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch (error) {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("The requested path is not valid.");
    return;
  }

  if (requestedPath === "/") {
    requestedPath = "/index.html";
  }

  const filePath = path.resolve(projectFolder, `.${requestedPath}`);
  const relativePath = path.relative(projectFolder, filePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("That path is outside the SheetSoft project.");
    return;
  }

  fs.readFile(filePath, function (error, fileContents) {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("This SheetSoft file could not be found.");
      return;
    }

    const contentType = contentTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    response.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store"
    });

    if (request.method === "HEAD") {
      response.end();
    } else {
      response.end(fileContents);
    }
  });
});

server.listen(port, "127.0.0.1", function () {
  console.log(`SheetSoft is available at http://localhost:${port}`);
});

server.on("error", function (error) {
  console.error(`SheetSoft could not start: ${error.message}`);
  process.exitCode = 1;
});
