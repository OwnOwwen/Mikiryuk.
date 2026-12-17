const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const IS_SERVERLESS = Boolean(
  process.env.VERCEL ||
  process.env.VERCEL_ENV ||
  process.env.AWS_LAMBDA_FUNCTION_NAME
);
const BUNDLED_DATA_DIR = path.join(__dirname, ".data");
const BUNDLED_DATABASE_FILE = path.join(BUNDLED_DATA_DIR, "mikiryuk.json");
const BUNDLED_ACCOUNTS_FILE = path.join(__dirname, "accounts.json");

const DATA_DIRECTORY = process.env.MIKIRYUK_DATA_DIR || (
  IS_SERVERLESS ? path.join(os.tmpdir(), "mikiryuk-data") : BUNDLED_DATA_DIR
);
const DATABASE_FILE = path.join(DATA_DIRECTORY, "mikiryuk.json");
const ACCOUNTS_FILE = process.env.MIKIRYUK_ACCOUNTS_FILE || (
  IS_SERVERLESS ? path.join(DATA_DIRECTORY, "accounts.json") : BUNDLED_ACCOUNTS_FILE
);
const UPLOAD_DIRECTORY = path.join(DATA_DIRECTORY, "session-files");

const DEFAULT_SETTINGS = { minimumSessionPrice: 50000, platformFeePercent: 10 };
const SESSION_TUTORS = {
  nadia: { name: "Nadia Putri", subject: "Matematika", price: 85000 },
  raka: { name: "Raka Aditya", subject: "Bahasa Inggris", price: 70000 },
  salsa: { name: "Salsa Nurhaliza", subject: "Bahasa Indonesia", price: 65000 },
  dimas: { name: "Dimas Alfarizi", subject: "IPA", price: 75000 },
  maya: { name: "Maya Lestari", subject: "Informatika", price: 90000 },
  fajar: { name: "Fajar Pratama", subject: "Persiapan Tes", price: 95000 }
};

const ALLOWED_FILE_TYPES = {
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".gif": ["image/gif"],
  ".webp": ["image/webp"],
  ".mp4": ["video/mp4"],
  ".webm": ["video/webm"],
  ".mov": ["video/quicktime"],
  ".pdf": ["application/pdf"],
  ".doc": ["application/msword", "application/octet-stream"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/octet-stream"],
  ".ppt": ["application/vnd.ms-powerpoint", "application/octet-stream"],
  ".pptx": ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/octet-stream"],
  ".txt": ["text/plain"],
  ".zip": ["application/zip", "application/x-zip-compressed", "application/octet-stream"]
};

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MAX_UPLOAD_BODY = 14 * 1024 * 1024;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function today() {
  const date = new Date();
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(String(password), salt, 32).toString("hex")}`;
}

function verifyPassword(password, storedPasswordHash) {
  const [salt, storedHash] = String(storedPasswordHash || ":").split(":");
  if (!salt || !storedHash) return false;
  const suppliedHash = crypto.scryptSync(String(password || ""), salt, 32).toString("hex");
  return (
    storedHash.length === suppliedHash.length &&
    crypto.timingSafeEqual(Buffer.from(storedHash), Buffer.from(suppliedHash))
  );
}

function resolveServerlessTokenSecret() {
  if (process.env.MIKIRYUK_TOKEN_SECRET) {
    return process.env.MIKIRYUK_TOKEN_SECRET;
  }

  try {
    const bundled = JSON.parse(fs.readFileSync(BUNDLED_DATABASE_FILE, "utf8"));
    if (bundled && bundled.tokenSecret) {
      return bundled.tokenSecret;
    }
  } catch {
    // Ignore missing bundled database file in serverless deployments.
  }

  const seed = process.env.VERCEL_PROJECT_ID || "mikiryuk-vercel-session-secret";
  return crypto.createHash("sha256").update(seed).digest("hex");
}

function newDatabase() {
  return {
    tokenSecret: IS_SERVERLESS ? resolveServerlessTokenSecret() : crypto.randomBytes(32).toString("hex"),
    bookings: [],
    platformSettings: { ...DEFAULT_SETTINGS },
    availability: {},
    notifications: [],
    quizAttempts: [],
    chatMessages: {}
  };
}

function writeAtomicJson(targetFile, data) {
  fs.mkdirSync(path.dirname(targetFile), { recursive: true });
  const temporaryFile = `${targetFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(temporaryFile, targetFile);
}

function persistAccounts(accounts) {
  writeAtomicJson(ACCOUNTS_FILE, {
    updatedAt: new Date().toISOString(),
    accounts
  });
}

function seedFileIfMissing(targetFile, bundledFile) {
  if (!IS_SERVERLESS || targetFile === bundledFile || fs.existsSync(targetFile)) {
    return;
  }

  try {
    if (fs.existsSync(bundledFile)) {
      fs.mkdirSync(path.dirname(targetFile), { recursive: true });
      fs.copyFileSync(bundledFile, targetFile);
    }
  } catch {
    // Ignore seeding errors; normal initialization will create fresh files.
  }
}

function loadAccounts(legacyAccounts = []) {
  seedFileIfMissing(ACCOUNTS_FILE, BUNDLED_ACCOUNTS_FILE);
  let accounts = [];

  try {
    const raw = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, "utf8"));
    accounts = Array.isArray(raw) ? raw : Array.isArray(raw.accounts) ? raw.accounts : [];
  } catch (error) {
    // A missing file is normal on first run. A file that exists but cannot be parsed
    // is backed up first so registered accounts are never silently overwritten.
    if (error.code !== "ENOENT" && fs.existsSync(ACCOUNTS_FILE)) {
      try {
        fs.copyFileSync(ACCOUNTS_FILE, `${ACCOUNTS_FILE}.corrupt-${Date.now()}`);
      } catch {
        // Ignore backup failures; startup should still continue.
      }
    }
    accounts = Array.isArray(legacyAccounts) ? [...legacyAccounts] : [];
  }

  // Normalize existing records so every account has id, status, and verified fields
  accounts = accounts.map((acc) => ({
    ...acc,
    id: acc.id || `acc-${crypto.randomUUID()}`,
    email: String(acc.email || "").trim().toLowerCase(),
    status: acc.status === "suspended" ? "suspended" : "active",
    verified: acc.role === "tutor" ? Boolean(acc.verified) : true
  }));

  if (!fs.existsSync(ACCOUNTS_FILE)) persistAccounts(accounts);
  return accounts;
}

function persist(database) {
  if (Array.isArray(database.accounts)) {
    persistAccounts(database.accounts);
  }
  const { accounts, ...restDatabase } = database;
  writeAtomicJson(DATABASE_FILE, restDatabase);
}

function getDatabase() {
  fs.mkdirSync(DATA_DIRECTORY, { recursive: true });
  seedFileIfMissing(DATABASE_FILE, BUNDLED_DATABASE_FILE);
  let database;

  try {
    database = JSON.parse(fs.readFileSync(DATABASE_FILE, "utf8"));
  } catch {
    database = newDatabase();
  }

  const legacyAccounts = Array.isArray(database.accounts) ? database.accounts : [];
  database.accounts = loadAccounts(legacyAccounts);
  database.bookings = Array.isArray(database.bookings) ? database.bookings : [];
  database.platformSettings = {
    ...DEFAULT_SETTINGS,
    ...(database.platformSettings || {})
  };
  if (IS_SERVERLESS) {
    database.tokenSecret = resolveServerlessTokenSecret();
  } else {
    database.tokenSecret ||= crypto.randomBytes(32).toString("hex");
  }
  database.availability = database.availability || {};
  database.notifications = Array.isArray(database.notifications) ? database.notifications : [];
  database.quizAttempts = Array.isArray(database.quizAttempts) ? database.quizAttempts : [];
  database.chatMessages = database.chatMessages || {};

  persist(database);
  return database;
}

function jsonResponse(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

function readJson(request, maxBytes = 1024 * 1024) {
  if (request.body !== undefined) {
    if (Buffer.isBuffer(request.body)) {
      if (request.body.length > maxBytes) {
        return Promise.reject(new ApiError(413, "Ukuran data terlalu besar."));
      }
      try {
        return Promise.resolve(JSON.parse(request.body.toString("utf8") || "{}"));
      } catch {
        return Promise.reject(new ApiError(400, "Format data tidak valid."));
      }
    }

    if (typeof request.body === "string") {
      if (Buffer.byteLength(request.body, "utf8") > maxBytes) {
        return Promise.reject(new ApiError(413, "Ukuran data terlalu besar."));
      }
      try {
        return Promise.resolve(JSON.parse(request.body || "{}"));
      } catch {
        return Promise.reject(new ApiError(400, "Format data tidak valid."));
      }
    }

    if (typeof request.body === "object" && request.body !== null) {
      return Promise.resolve(request.body);
    }
  }

  if (request.readableEnded) {
    return Promise.resolve({});
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        if (!tooLarge) reject(new ApiError(413, "Ukuran data terlalu besar."));
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new ApiError(400, "Format data tidak valid."));
      }
    });
    request.on("error", (error) => {
      if (!tooLarge) reject(error);
    });
  });
}

function signToken(payload, secret) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

function authenticate(request, database) {
  const token = String(request.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const [encoded, signature] = token.split(".");

  if (!encoded || !signature) throw new ApiError(401, "Masuk kembali untuk melanjutkan.");

  const expected = crypto.createHmac("sha256", database.tokenSecret).update(encoded).digest();
  let actual;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    throw new ApiError(401, "Sesi masuk tidak valid.");
  }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    throw new ApiError(401, "Sesi masuk tidak valid.");
  }

  let identity;
  try {
    identity = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new ApiError(401, "Sesi masuk tidak valid.");
  }
  if (identity.exp < Date.now()) throw new ApiError(401, "Sesi masuk kedaluwarsa. Masuk kembali.");

  let account = database.accounts.find(
    (item) => item.role === identity.role && item.email === identity.email
  );
  if (!account && IS_SERVERLESS && identity.account) {
    account = {
      ...identity.account,
      id: identity.account.id || `acc-${crypto.randomUUID()}`,
      role: identity.role,
      email: identity.email,
      status: "active",
      verified: identity.role === "tutor" ? Boolean(identity.account.verified) : true
    };
    database.accounts.push(account);
    persist(database);
  }
  if (!account) throw new ApiError(401, "Akun sesi tidak ditemukan.");
  if (account.status === "suspended") {
    throw new ApiError(403, "Akun ini sedang dinonaktifkan oleh administrator.");
  }
  return account;
}

const ADMIN_LOGIN = { email: "admin", password: "1234" };
const ADMIN_LOGIN_ERROR = "Invalid administrator credentials. Please try again.";

// Makes sure the account backing the fixed administrator login exists and is usable.
function ensureAdminAccount(database) {
  let admin = database.accounts.find(
    (item) => item.role === "admin" && item.email === ADMIN_LOGIN.email
  );

  if (!admin) {
    admin = {
      id: `acc-${crypto.randomUUID()}`,
      role: "admin",
      name: "Administrator",
      email: ADMIN_LOGIN.email,
      status: "active",
      verified: true,
      passwordHash: hashPassword(ADMIN_LOGIN.password),
      createdAt: new Date().toISOString()
    };
    database.accounts.push(admin);
  } else {
    admin.status = "active";
    admin.passwordHash = hashPassword(ADMIN_LOGIN.password);
  }

  persist(database);
  return admin;
}

function requireAdmin(account) {
  if (!account || account.role !== "admin") {
    throw new ApiError(403, "Hak akses administrator diperlukan.");
  }
}

function issueToken(account, database) {
  const payload = {
    role: account.role,
    email: account.email,
    exp: Date.now() + 7 * 86400000
  };

  if (IS_SERVERLESS) {
    payload.account = {
      id: account.id,
      name: account.name,
      role: account.role,
      email: account.email,
      level: account.level,
      goal: account.goal,
      subject: account.subject,
      experience: account.experience,
      rate: account.rate,
      mode: account.mode,
      bio: account.bio,
      availability: account.availability,
      verified: account.verified
    };
  }

  return signToken(payload, database.tokenSecret);
}

function publicAccount(account) {
  const { passwordHash, ...safeAccount } = account;
  return safeAccount;
}

function visibleBookings(database, account) {
  if (account.role === "admin") return database.bookings;
  return database.bookings.filter((booking) =>
    account.role === "student"
      ? booking.studentEmail === account.email
      : booking.tutorEmail === account.email
  );
}

function requireBooking(database, bookingId, account) {
  const booking = database.bookings.find((item) => item.id === bookingId);
  if (!booking) throw new ApiError(404, "Sesi tidak ditemukan.");
  const allowed =
    account.role === "admin" ||
    (account.role === "student" && booking.studentEmail === account.email) ||
    (account.role === "tutor" && booking.tutorEmail === account.email);
  if (!allowed) throw new ApiError(403, "Kamu tidak memiliki akses ke sesi ini.");
  return booking;
}

function sessionAmounts(price, feePercent) {
  const platformFee = Math.round((price * feePercent) / 100);
  return {
    price,
    platformFeePercent: feePercent,
    platformFee,
    tutorEarnings: price - platformFee,
    studentTotal: price
  };
}

function storeBooking(database, booking) {
  const index = database.bookings.findIndex((item) => item.id === booking.id);
  if (index < 0) database.bookings.unshift(booking);
  else database.bookings[index] = booking;
  persist(database);
}

function safeFileName(name) {
  return path.basename(String(name || "file")).replace(/[\r\n"\\]/g, "_").slice(0, 180);
}

function hasValidFileSignature(extension, buffer) {
  const startsWith = (...bytes) => bytes.every((byte, index) => buffer[index] === byte);
  const asciiAt = (value, offset = 0) => buffer.toString("ascii", offset, offset + value.length) === value;

  if (extension === ".png") return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if ([".jpg", ".jpeg"].includes(extension)) return startsWith(0xff, 0xd8, 0xff);
  if (extension === ".gif") return asciiAt("GIF87a") || asciiAt("GIF89a");
  if (extension === ".webp") return asciiAt("RIFF") && asciiAt("WEBP", 8);
  if (extension === ".pdf") return asciiAt("%PDF-");
  if ([".doc", ".ppt"].includes(extension)) return startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
  if ([".docx", ".pptx", ".zip"].includes(extension)) {
    return asciiAt("PK\u0003\u0004") || asciiAt("PK\u0005\u0006") || asciiAt("PK\u0007\u0008");
  }
  if ([".mp4", ".mov"].includes(extension)) return asciiAt("ftyp", 4);
  if (extension === ".webm") return startsWith(0x1a, 0x45, 0xdf, 0xa3);
  if (extension === ".txt") return !buffer.includes(0) && Buffer.from(buffer.toString("utf8"), "utf8").equals(buffer);
  return false;
}

async function handleSessionApi(request, response) {
  const url = new URL(request.url, "http://localhost");
  if (!url.pathname.startsWith("/api/")) return false;

  try {
    const database = getDatabase();
    const route = url.pathname;

    // Public Account Registration -> writes directly to accounts.json
    if (request.method === "POST" && route === "/api/auth/register") {
      const body = await readJson(request);
      const role = String(body.role || "");
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!["student", "tutor"].includes(role) || !name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 6) {
        throw new ApiError(400, "Periksa nama, email, jenis akun, dan password (minimal 6 karakter).");
      }

      if (database.accounts.some((item) => item.role === role && item.email === email)) {
        throw new ApiError(409, "Email sudah terdaftar untuk jenis akun ini. Silakan masuk.");
      }

      const profile = { ...body };
      delete profile.password;
      delete profile.terms;
      delete profile.role;
      delete profile.status;
      delete profile.verified;
      delete profile.id;
      delete profile.passwordHash;
      delete profile.createdAt;
      delete profile.createdByAdmin;
      delete profile.lastLoginAt;
      delete profile.updatedAt;

      if (role === "tutor") {
        const rate = Number(profile.rate);
        if (!Number.isFinite(rate) || rate < database.platformSettings.minimumSessionPrice) {
          throw new ApiError(
            400,
            `Tarif minimum per sesi adalah Rp${database.platformSettings.minimumSessionPrice.toLocaleString("id-ID")}.`
          );
        }
        profile.rate = rate;
      }

      const account = {
        id: `acc-${crypto.randomUUID()}`,
        ...profile,
        role,
        name,
        email,
        status: "active",
        verified: role === "student",
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString()
      };

      database.accounts.push(account);
      persist(database);
      return jsonResponse(response, 201, { token: issueToken(account, database), account: publicAccount(account) }), true;
    }

    // Account Login -> verifies against accounts.json
    if (request.method === "POST" && route === "/api/auth/login") {
      const body = await readJson(request);
      const role = String(body.role || "");
      const email = String(body.email || "").trim().toLowerCase();

      // Administrator access is restricted to a single fixed credential pair.
      if (role === "admin") {
        if (email !== ADMIN_LOGIN.email || String(body.password ?? "") !== ADMIN_LOGIN.password) {
          throw new ApiError(401, ADMIN_LOGIN_ERROR);
        }
        ensureAdminAccount(database);
      }

      const account = database.accounts.find((item) => item.role === role && item.email === email);

      if (!account || !verifyPassword(body.password, account.passwordHash)) {
        throw new ApiError(401, "Email atau password tidak cocok.");
      }

      if (account.status === "suspended") {
        throw new ApiError(403, "Akun Anda dinonaktifkan oleh administrator. Hubungi dukungan MikirYuk.");
      }

      account.lastLoginAt = new Date().toISOString();
      persist(database);
      return jsonResponse(response, 200, { token: issueToken(account, database), account: publicAccount(account) }), true;
    }

    // Authenticated endpoints below
    const account = authenticate(request, database);

    if (request.method === "GET" && route === "/api/bootstrap") {
      return jsonResponse(response, 200, {
        account: publicAccount(account),
        platformSettings: database.platformSettings,
        bookings: visibleBookings(database, account),
        accounts: account.role === "admin" ? database.accounts.map(publicAccount) : undefined
      }), true;
    }

    if (request.method === "PUT" && route === "/api/profile") {
      const body = await readJson(request);
      const name = String(body.name || "").trim();
      if (!name) throw new ApiError(400, "Nama wajib diisi.");
      if (account.role === "tutor") {
        const rate = Number(body.rate);
        if (!Number.isFinite(rate) || rate < database.platformSettings.minimumSessionPrice) {
          throw new ApiError(400, "Tarif tutor di bawah batas minimum.");
        }
      }
      for (const [key, value] of Object.entries(body)) {
        if (["id", "password", "passwordHash", "email", "role", "terms", "status", "verified"].includes(key)) continue;
        account[key] = value;
      }
      if (body.password && String(body.password).length >= 6) {
        account.passwordHash = hashPassword(body.password);
      }
      account.updatedAt = new Date().toISOString();
      persist(database);
      return jsonResponse(response, 200, { account: publicAccount(account) }), true;
    }

    if (request.method === "PUT" && route === "/api/platform-settings") {
      requireAdmin(account);
      const body = await readJson(request);
      const minimumSessionPrice = Number(body.minimumSessionPrice);
      const platformFeePercent = Number(body.platformFeePercent);
      if (
        !Number.isFinite(minimumSessionPrice) ||
        minimumSessionPrice < 1 ||
        !Number.isFinite(platformFeePercent) ||
        platformFeePercent < 0 ||
        platformFeePercent > 100
      ) {
        throw new ApiError(400, "Tarif minimum harus positif dan biaya platform berada di antara 0% dan 100%.");
      }
      database.platformSettings = { minimumSessionPrice, platformFeePercent };
      persist(database);
      return jsonResponse(response, 200, { platformSettings: database.platformSettings }), true;
    }

    // =========================================================================
    // ADMIN PRIVILEGE ENDPOINTS
    // =========================================================================

    if (request.method === "GET" && route === "/api/admin/overview") {
      requireAdmin(account);
      const completedBookings = database.bookings.filter((b) => b.status === "Selesai");
      const grossVolume = completedBookings.reduce((sum, b) => sum + (Number(b.price) || 0), 0);
      const platformRevenue = completedBookings.reduce((sum, b) => sum + (Number(b.platformFee) || 0), 0);

      return jsonResponse(response, 200, {
        accounts: database.accounts.map(publicAccount),
        bookings: database.bookings,
        platformSettings: database.platformSettings,
        stats: {
          totalUsers: database.accounts.length,
          students: database.accounts.filter((a) => a.role === "student").length,
          tutors: database.accounts.filter((a) => a.role === "tutor").length,
          admins: database.accounts.filter((a) => a.role === "admin").length,
          suspendedUsers: database.accounts.filter((a) => a.status === "suspended").length,
          unverifiedTutors: database.accounts.filter((a) => a.role === "tutor" && !a.verified).length,
          totalBookings: database.bookings.length,
          completedBookings: completedBookings.length,
          grossVolume,
          platformRevenue
        }
      }), true;
    }

    // Admin create any account (student, tutor, or admin)
    if (request.method === "POST" && route === "/api/admin/users") {
      requireAdmin(account);
      const body = await readJson(request);
      const role = String(body.role || "student");
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!["student", "tutor", "admin"].includes(role) || !name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 6) {
        throw new ApiError(400, "Nama, email valid, role, dan password (minimal 6 karakter) wajib diisi.");
      }

      if (database.accounts.some((item) => item.role === role && item.email === email)) {
        throw new ApiError(409, "Akun dengan email dan role tersebut sudah terdaftar.");
      }

      const newUser = {
        id: `acc-${crypto.randomUUID()}`,
        role,
        name,
        email,
        level: role === "student" ? String(body.level || "SMA") : role === "tutor" ? String(body.level || "Semua jenjang") : undefined,
        goal: role === "student" ? String(body.goal || "").trim() : undefined,
        subject: role === "tutor" ? String(body.subject || "Matematika") : undefined,
        rate: role === "tutor" ? Math.max(database.platformSettings.minimumSessionPrice, Number(body.rate) || 75000) : undefined,
        mode: role === "tutor" ? String(body.mode || "Online") : undefined,
        verified: body.verified !== undefined ? Boolean(body.verified) : true,
        status: "active",
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
        createdByAdmin: account.email
      };

      database.accounts.push(newUser);
      persist(database);
      return jsonResponse(response, 201, {
        account: publicAccount(newUser),
        accounts: database.accounts.map(publicAccount)
      }), true;
    }

    // Admin update user (role, verify tutor, suspend/activate, reset password, edit profile)
    const adminUserRoute = route.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (adminUserRoute) {
      requireAdmin(account);
      const userId = decodeURIComponent(adminUserRoute[1]);
      const targetUser = database.accounts.find((item) => item.id === userId);
      if (!targetUser) throw new ApiError(404, "Pengguna tidak ditemukan.");

      if (request.method === "PATCH") {
        const body = await readJson(request);

        if (body.name !== undefined) {
          const cleanName = String(body.name).trim();
          if (!cleanName) throw new ApiError(400, "Nama tidak boleh kosong.");
          targetUser.name = cleanName;
        }

        if (body.role !== undefined && ["student", "tutor", "admin"].includes(body.role)) {
          if (targetUser.id === account.id && body.role !== "admin") {
            throw new ApiError(400, "Anda tidak dapat menurunkan role akun admin Anda sendiri.");
          }
          if (database.accounts.some((u) => u.id !== targetUser.id && u.role === body.role && u.email === targetUser.email)) {
            throw new ApiError(409, "Email ini sudah memiliki akun pada role tujuan.");
          }
          targetUser.role = body.role;
          if (body.role === "tutor" && !targetUser.rate) {
            targetUser.rate = database.platformSettings.minimumSessionPrice;
            targetUser.subject = targetUser.subject || "Matematika";
          }
        }

        if (body.status !== undefined && ["active", "suspended"].includes(body.status)) {
          if (targetUser.id === account.id && body.status === "suspended") {
            throw new ApiError(400, "Anda tidak dapat menonaktifkan akun Anda sendiri.");
          }
          targetUser.status = body.status;
        }

        if (body.verified !== undefined) {
          targetUser.verified = Boolean(body.verified);
        }

        if (body.rate !== undefined && targetUser.role === "tutor") {
          const rate = Number(body.rate);
          if (!Number.isFinite(rate) || rate < 1000) throw new ApiError(400, "Tarif tidak valid.");
          targetUser.rate = rate;
        }

        if (body.newPassword !== undefined && String(body.newPassword).trim() !== "") {
          const newPass = String(body.newPassword);
          if (newPass.length < 6) throw new ApiError(400, "Password baru minimal 6 karakter.");
          targetUser.passwordHash = hashPassword(newPass);
        }

        targetUser.updatedAt = new Date().toISOString();
        persist(database);
        return jsonResponse(response, 200, {
          account: publicAccount(targetUser),
          accounts: database.accounts.map(publicAccount)
        }), true;
      }

      if (request.method === "DELETE") {
        if (targetUser.id === account.id) {
          throw new ApiError(400, "Anda tidak dapat menghapus akun admin yang sedang digunakan.");
        }
        database.accounts = database.accounts.filter((item) => item.id !== userId);
        persist(database);
        return jsonResponse(response, 200, {
          accounts: database.accounts.map(publicAccount)
        }), true;
      }
    }

    // Admin update or delete any booking/session
    const adminBookingRoute = route.match(/^\/api\/admin\/bookings\/([^/]+)$/);
    if (adminBookingRoute) {
      requireAdmin(account);
      const bookingId = decodeURIComponent(adminBookingRoute[1]);
      const booking = database.bookings.find((item) => item.id === bookingId);
      if (!booking) throw new ApiError(404, "Sesi tidak ditemukan.");

      if (request.method === "PATCH") {
        const body = await readJson(request);
        const allowedStatuses = ["Terjadwal", "Menunggu konfirmasi", "Berlangsung", "Selesai", "Dibatalkan"];
        if (!allowedStatuses.includes(body.status)) {
          throw new ApiError(400, "Status sesi tidak valid.");
        }
        booking.status = body.status;
        if (body.status === "Selesai" && !booking.completedAt) {
          booking.completedAt = new Date().toISOString();
        }
        storeBooking(database, booking);
        return jsonResponse(response, 200, { booking, bookings: database.bookings }), true;
      }

      if (request.method === "DELETE") {
        database.bookings = database.bookings.filter((item) => item.id !== bookingId);
        persist(database);
        return jsonResponse(response, 200, { bookings: database.bookings }), true;
      }
    }

    // =========================================================================
    // EXISTING PLATFORM FEATURES
    // =========================================================================

    if (route === "/api/chat" && request.method === "GET") {
      const peer = String(url.searchParams.get("peer") || "").toLowerCase();
      const key = [account.email, peer].sort().join("::");
      return jsonResponse(response, 200, { messages: database.chatMessages[key] || [] }), true;
    }

    if (route === "/api/chat" && request.method === "POST") {
      const body = await readJson(request);
      const peer = String(body.peer || "").toLowerCase();
      const text = String(body.text || "").trim().slice(0, 2000);
      if (!peer || !text) throw new ApiError(400, "Pesan tidak valid.");
      const key = [account.email, peer].sort().join("::");
      database.chatMessages[key] = database.chatMessages[key] || [];
      const msg = {
        id: crypto.randomUUID(),
        from: account.email,
        role: account.role,
        text,
        sentAt: new Date().toISOString()
      };
      database.chatMessages[key].push(msg);
      database.notifications.push({
        id: crypto.randomUUID(),
        userEmail: peer,
        type: "chat",
        title: "Pesan baru",
        body: text.slice(0, 80),
        read: false,
        createdAt: new Date().toISOString()
      });
      persist(database);
      return jsonResponse(response, 201, { message: msg }), true;
    }

    if (route === "/api/availability" && request.method === "GET") {
      const tutorEmail = String(url.searchParams.get("tutorEmail") || account.email);
      return jsonResponse(response, 200, { slots: database.availability[tutorEmail] || [] }), true;
    }

    if (route === "/api/availability" && request.method === "POST") {
      if (account.role !== "tutor") throw new ApiError(403, "Hanya tutor.");
      const body = await readJson(request);
      const slots = Array.isArray(body.slots) ? body.slots : [];
      database.availability[account.email] = slots;
      persist(database);
      return jsonResponse(response, 200, { slots }), true;
    }

    if (route === "/api/notifications" && request.method === "GET") {
      const list = database.notifications
        .filter((n) => n.userEmail === account.email)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return jsonResponse(response, 200, { notifications: list }), true;
    }

    if (route.startsWith("/api/notifications/") && route.endsWith("/read") && request.method === "POST") {
      const id = decodeURIComponent(route.split("/")[3]);
      const n = database.notifications.find((x) => x.id === id && x.userEmail === account.email);
      if (n) {
        n.read = true;
        persist(database);
      }
      return jsonResponse(response, 200, { ok: true }), true;
    }

    if (route === "/api/notifications" && request.method === "POST") {
      const body = await readJson(request);
      const n = {
        id: crypto.randomUUID(),
        userEmail: String(body.userEmail || account.email),
        type: String(body.type || "info"),
        title: String(body.title || "Notifikasi"),
        body: String(body.body || ""),
        read: false,
        createdAt: new Date().toISOString()
      };
      database.notifications.push(n);
      persist(database);
      return jsonResponse(response, 201, { notification: n }), true;
    }

    if (route === "/api/quiz/attempts" && request.method === "POST") {
      const body = await readJson(request);
      const attempt = {
        id: crypto.randomUUID(),
        quizId: String(body.quizId),
        studentEmail: account.email,
        score: Number(body.score || 0),
        total: Number(body.total || 0),
        answers: body.answers || [],
        createdAt: new Date().toISOString()
      };
      database.quizAttempts.push(attempt);
      persist(database);
      return jsonResponse(response, 201, { attempt }), true;
    }

    if (route === "/api/quiz/attempts" && request.method === "GET") {
      const list = database.quizAttempts.filter((a) => a.studentEmail === account.email);
      return jsonResponse(response, 200, { attempts: list }), true;
    }

    if (request.method === "POST" && route === "/api/bookings") {
      if (account.role !== "student") throw new ApiError(403, "Hanya siswa yang dapat memesan sesi.");
      const body = await readJson(request);
      const requestedTutorId = String(body.tutorId || "");

      // Support both catalog tutors and registered tutors in accounts.json
      const staticTutor = SESSION_TUTORS[requestedTutorId];
      const registeredTutor = database.accounts.find(
        (acc) => acc.role === "tutor" && (acc.id === requestedTutorId || `tutor-${acc.email.replace(/[^a-z0-9]+/g, "-")}` === requestedTutorId)
      );

      const tutorName = staticTutor?.name || registeredTutor?.name;
      const tutorSubject = staticTutor?.subject || registeredTutor?.subject || "Sesi tutoring";
      const tutorPrice = Number(staticTutor?.price ?? registeredTutor?.rate ?? 0);
      const tutorEmail = registeredTutor?.email || (staticTutor ? `${requestedTutorId}@demo.mikiryuk.id` : "");

      const date = String(body.date || "");
      const time = String(body.time || "");
      const dateValue = new Date(`${date}T00:00:00.000Z`);
      const validDate =
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(dateValue.getTime()) &&
        dateValue.toISOString().slice(0, 10) === date;

      if (!tutorName || !validDate || date < today() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        throw new ApiError(400, "Tutor, tanggal, atau waktu sesi tidak valid.");
      }
      if (tutorPrice < database.platformSettings.minimumSessionPrice) {
        throw new ApiError(400, "Tarif tutor belum memenuhi tarif minimum platform.");
      }

      const amounts = sessionAmounts(tutorPrice, database.platformSettings.platformFeePercent);
      const booking = {
        id: `booking-${crypto.randomUUID()}`,
        tutorId: requestedTutorId,
        tutorEmail,
        tutorName,
        studentEmail: account.email,
        studentName: account.name,
        subject: tutorSubject,
        date,
        time,
        note: String(body.note || "").trim().slice(0, 2000),
        status: "Terjadwal",
        ...amounts,
        createdAt: new Date().toISOString(),
        documents: []
      };
      storeBooking(database, booking);
      return jsonResponse(response, 201, { booking }), true;
    }

    const bookingRoute = route.match(/^\/api\/bookings\/([^/]+)(?:\/(start|complete|review|documents(?:\/([^/]+))?))?$/);
    if (bookingRoute) {
      const bookingId = decodeURIComponent(bookingRoute[1]);
      const action = bookingRoute[2] || "";
      const documentId = bookingRoute[3];
      const booking = requireBooking(database, bookingId, account);

      if (request.method === "GET" && action === "documents" && documentId) {
        const document = (booking.documents || []).find((file) => file.id === documentId);
        if (!document) throw new ApiError(404, "Dokumentasi tidak ditemukan.");
        const filePath = path.join(UPLOAD_DIRECTORY, `${document.id}${path.extname(document.name).toLowerCase()}`);
        if (!filePath.startsWith(UPLOAD_DIRECTORY) || !fs.existsSync(filePath)) {
          throw new ApiError(404, "File tidak ditemukan.");
        }
        response.writeHead(200, {
          "Content-Type": document.type,
          "Content-Length": document.size,
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.name)}`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff"
        });
        await new Promise((resolve, reject) => {
          const stream = fs.createReadStream(filePath);
          stream.on("error", reject);
          response.on("finish", resolve);
          response.on("close", resolve);
          stream.pipe(response);
        });
        return true;
      }

      if (request.method === "POST" && action === "start") {
        if (account.role !== "tutor" || booking.tutorEmail !== account.email) {
          throw new ApiError(403, "Hanya tutor sesi ini yang dapat memulainya.");
        }
        if (!["Terjadwal", "Menunggu konfirmasi"].includes(booking.status)) {
          throw new ApiError(409, "Sesi ini tidak dapat dimulai.");
        }
        booking.status = "Berlangsung";
        booking.startedAt = new Date().toISOString();
        storeBooking(database, booking);
        return jsonResponse(response, 200, { booking }), true;
      }

      if (request.method === "POST" && action === "complete") {
        if (account.role !== "tutor" || booking.tutorEmail !== account.email) {
          throw new ApiError(403, "Hanya tutor sesi ini yang dapat menyelesaikannya.");
        }
        const body = await readJson(request);
        if (body.confirmed !== true) throw new ApiError(400, "Konfirmasi penyelesaian sesi diperlukan.");
        if (booking.status !== "Berlangsung") throw new ApiError(409, "Mulai sesi sebelum menandainya selesai.");
        const completedAt = new Date();
        const startedAt = new Date(booking.startedAt || completedAt);
        booking.status = "Selesai";
        booking.completedAt = completedAt.toISOString();
        booking.durationMinutes = Math.max(1, Math.round((completedAt - startedAt) / 60000));
        storeBooking(database, booking);
        return jsonResponse(response, 200, { booking }), true;
      }

      if (request.method === "POST" && action === "review") {
        if (account.role !== "student" || booking.studentEmail !== account.email) {
          throw new ApiError(403, "Hanya siswa pada sesi ini yang dapat memberi ulasan.");
        }
        const body = await readJson(request);
        const rating = Number(body.rating);
        if (booking.status !== "Selesai") throw new ApiError(409, "Ulasan tersedia setelah sesi selesai.");
        if (booking.review) throw new ApiError(409, "Ulasan untuk sesi ini sudah pernah dikirim.");
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
          throw new ApiError(400, "Pilih rating antara 1 dan 5 bintang.");
        }
        booking.review = {
          rating,
          comment: String(body.comment || "").trim().slice(0, 2000),
          studentEmail: account.email,
          submittedAt: new Date().toISOString()
        };
        storeBooking(database, booking);
        return jsonResponse(response, 201, { booking }), true;
      }

      if (request.method === "POST" && action === "documents") {
        const body = await readJson(request, MAX_UPLOAD_BODY);
        if (booking.status !== "Selesai") throw new ApiError(409, "Dokumentasi hanya tersedia setelah sesi selesai.");
        if (!Array.isArray(body.files) || body.files.length < 1 || body.files.length > 5) {
          throw new ApiError(400, "Pilih 1 sampai 5 file untuk diunggah.");
        }
        fs.mkdirSync(UPLOAD_DIRECTORY, { recursive: true });
        const uploadedAt = new Date().toISOString();
        const preparedFiles = body.files.map((file) => {
          const name = safeFileName(file.name);
          const extension = path.extname(name).toLowerCase();
          const mimeType = String(file.type || "application/octet-stream").toLowerCase();
          const data = String(file.dataBase64 || "");
          if (
            !ALLOWED_FILE_TYPES[extension] ||
            !ALLOWED_FILE_TYPES[extension].includes(mimeType) ||
            !/^[A-Za-z0-9+/]*={0,2}$/.test(data)
          ) {
            throw new ApiError(400, `Jenis file tidak diizinkan: ${name}`);
          }
          const buffer = Buffer.from(data, "base64");
          if (!buffer.length || buffer.length > MAX_FILE_SIZE) {
            throw new ApiError(400, `${name}: ukuran file harus di bawah 2 MB.`);
          }
          if (!hasValidFileSignature(extension, buffer)) {
            throw new ApiError(400, `Isi file tidak sesuai dengan jenis ${extension}.`);
          }
          const id = crypto.randomUUID();
          return {
            id,
            extension,
            buffer,
            document: {
              id,
              name,
              type: mimeType,
              size: buffer.length,
              uploadedAt,
              uploadedBy: account.name,
              uploadedByEmail: account.email
            }
          };
        });
        for (const file of preparedFiles) {
          fs.writeFileSync(path.join(UPLOAD_DIRECTORY, `${file.id}${file.extension}`), file.buffer, { flag: "wx" });
        }
        const documents = preparedFiles.map((file) => file.document);
        booking.documents = [...(booking.documents || []), ...documents];
        storeBooking(database, booking);
        return jsonResponse(response, 201, { booking }), true;
      }
    }

    throw new ApiError(404, "Endpoint tidak ditemukan.");
  } catch (error) {
    if (response.headersSent || response.destroyed) return true;
    const status = error instanceof ApiError ? error.status : 500;
    if (status === 500) console.error("Session API error:", error);
    jsonResponse(response, status, { error: error.message || "Terjadi kesalahan pada server." });
    return true;
  }
}

module.exports = { handleSessionApi };