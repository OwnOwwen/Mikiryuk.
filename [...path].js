const { handleSessionApi } = require("../session-api");

function normalizeApiUrl(request) {
  const url = new URL(request.url || "/api", "http://localhost");
  if (url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/[")) {
    return;
  }

  const pathParam = request.query && (request.query.path ?? request.query["...path"]);
  if (pathParam) {
    const segments = Array.isArray(pathParam) ? pathParam : String(pathParam).split("/");
    const cleanSegments = segments.filter(Boolean).map(encodeURIComponent);
    url.pathname = `/api/${cleanSegments.join("/")}`;
    url.searchParams.delete("path");
    url.searchParams.delete("...path");
    const search = url.searchParams.toString();
    request.url = search ? `${url.pathname}?${search}` : url.pathname;
  }
}

module.exports = async (req, res) => {
  normalizeApiUrl(req);

  if (await handleSessionApi(req, res)) {
    return;
  }

  res.writeHead(404, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify({ error: "Endpoint tidak ditemukan." }));
};
