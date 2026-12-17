const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { EventEmitter } = require("node:events");

function createMockResponse() {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.headers = {};
  res.headersSent = false;
  res.destroyed = false;
  let body = "";

  res.writeHead = (status, headers = {}) => {
    res.statusCode = status;
    res.headers = { ...res.headers, ...headers };
    res.headersSent = true;
  };
  res.end = (chunk = "") => {
    body += chunk ? String(chunk) : "";
    res.emit("finish");
  };
  res.json = () => JSON.parse(body || "{}");
  return res;
}

function loadFreshHandler(envOverrides = {}) {
  const previous = {};
  for (const [key, value] of Object.entries(envOverrides)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  delete require.cache[require.resolve("./session-api")];
  delete require.cache[require.resolve("./api/[...path]")];
  const handler = require("./api/[...path]");

  return {
    handler,
    restore() {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      delete require.cache[require.resolve("./session-api")];
      delete require.cache[require.resolve("./api/[...path]")];
    }
  };
}

test("Vercel serverless handler supports pre-parsed req.body for student & tutor registration", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mikiryuk-vercel-test-"));
  const { handler, restore } = loadFreshHandler({
    VERCEL: "1",
    MIKIRYUK_DATA_DIR: tmpDir,
    MIKIRYUK_ACCOUNTS_FILE: path.join(tmpDir, "accounts.json")
  });

  try {
    const reqStudent = {
      method: "POST",
      url: "/api/auth/register",
      headers: { "content-type": "application/json" },
      body: {
        role: "student",
        name: "Aulia Putri",
        email: "aulia@example.com",
        password: "password123",
        level: "SMA",
        goal: "Belajar matematika"
      }
    };
    const resStudent = createMockResponse();
    await handler(reqStudent, resStudent);

    assert.equal(resStudent.statusCode, 201);
    const studentBody = resStudent.json();
    assert.ok(studentBody.token);
    assert.equal(studentBody.account.email, "aulia@example.com");
    assert.equal(studentBody.account.role, "student");

    const reqTutor = {
      method: "POST",
      url: "/api/[...path]?path=auth&path=register",
      query: { path: ["auth", "register"] },
      headers: { "content-type": "application/json" },
      body: {
        role: "tutor",
        name: "Budi Santoso",
        email: "budi@example.com",
        password: "password123",
        subject: "Matematika",
        level: "SMA",
        experience: "2 tahun",
        rate: 75000,
        mode: "Online",
        bio: "Mengajar matematika",
        availability: "Senin-Jumat"
      }
    };
    const resTutor = createMockResponse();
    await handler(reqTutor, resTutor);

    assert.equal(resTutor.statusCode, 201);
    const tutorBody = resTutor.json();
    assert.ok(tutorBody.token);
    assert.equal(tutorBody.account.role, "tutor");
    assert.equal(tutorBody.account.rate, 75000);
  } finally {
    restore();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Vercel serverless token remains valid on a fresh cold-start container", async () => {
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), "mikiryuk-cold-1-"));
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "mikiryuk-cold-2-"));

  let token = "";
  const first = loadFreshHandler({
    VERCEL: "1",
    VERCEL_PROJECT_ID: "prj_test_123",
    MIKIRYUK_DATA_DIR: dir1,
    MIKIRYUK_ACCOUNTS_FILE: path.join(dir1, "accounts.json")
  });

  try {
    const res = createMockResponse();
    await first.handler({
      method: "POST",
      url: "/api/auth/register",
      headers: { "content-type": "application/json" },
      body: {
        role: "student",
        name: "Siti Aminah",
        email: "siti@example.com",
        password: "password123",
        level: "SMP",
        goal: "Latihan soal"
      }
    }, res);
    assert.equal(res.statusCode, 201);
    token = res.json().token;
  } finally {
    first.restore();
  }

  const second = loadFreshHandler({
    VERCEL: "1",
    VERCEL_PROJECT_ID: "prj_test_123",
    MIKIRYUK_DATA_DIR: dir2,
    MIKIRYUK_ACCOUNTS_FILE: path.join(dir2, "accounts.json")
  });

  try {
    const resBootstrap = createMockResponse();
    await second.handler({
      method: "GET",
      url: "/api/bootstrap",
      headers: { authorization: `Bearer ${token}` }
    }, resBootstrap);

    assert.equal(resBootstrap.statusCode, 200);
    const body = resBootstrap.json();
    assert.equal(body.account.email, "siti@example.com");
    assert.equal(body.account.name, "Siti Aminah");
  } finally {
    second.restore();
    fs.rmSync(dir1, { recursive: true, force: true });
    fs.rmSync(dir2, { recursive: true, force: true });
  }
});

test("Local Node HTTP server registration and login continue to work end-to-end", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mikiryuk-local-test-"));
  const previousDataDir = process.env.MIKIRYUK_DATA_DIR;
  const previousAccountsFile = process.env.MIKIRYUK_ACCOUNTS_FILE;
  const previousVercel = process.env.VERCEL;

  process.env.MIKIRYUK_DATA_DIR = tmpDir;
  process.env.MIKIRYUK_ACCOUNTS_FILE = path.join(tmpDir, "accounts.json");
  delete process.env.VERCEL;
  delete require.cache[require.resolve("./session-api")];
  const { handleSessionApi } = require("./session-api");

  const server = http.createServer(async (req, res) => {
    if (await handleSessionApi(req, res)) return;
    res.writeHead(404);
    res.end("Not Found");
  });

  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;

    const regRes = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "student",
        name: "Rina",
        email: "rina@example.com",
        password: "password123",
        level: "SMA",
        goal: "UTBK"
      })
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.ok(regData.token);

    const loginRes = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "student",
        email: "rina@example.com",
        password: "password123"
      })
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.account.email, "rina@example.com");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (previousDataDir === undefined) delete process.env.MIKIRYUK_DATA_DIR;
    else process.env.MIKIRYUK_DATA_DIR = previousDataDir;
    if (previousAccountsFile === undefined) delete process.env.MIKIRYUK_ACCOUNTS_FILE;
    else process.env.MIKIRYUK_ACCOUNTS_FILE = previousAccountsFile;
    if (previousVercel !== undefined) process.env.VERCEL = previousVercel;
    delete require.cache[require.resolve("./session-api")];
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
