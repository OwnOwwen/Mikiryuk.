(function (global) {
  function normalizeChatText(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim();
  }

  function appendChatMessage(thread, role, message) {
    const nextThread = Array.isArray(thread) ? thread.slice() : [];
    const text = normalizeChatText(message);

    if (!text) {
      return nextThread;
    }

    nextThread.push({
      role: role === "student" || role === "tutor" ? role : "student",
      text,
      sentAt: new Date().toISOString()
    });

    return nextThread;
  }

  function buildChatThreadKey(accountEmail, otherEmail) {
    const cleaned = [accountEmail, otherEmail]
      .map((value) => String(value ?? "").trim().toLowerCase())
      .filter(Boolean)
      .sort();

    if (!cleaned.length) {
      return "guest-user";
    }

    if (cleaned.length === 1) {
      return cleaned[0];
    }

    return `${cleaned[0]}::${cleaned[1]}`;
  }

  const api = {
    appendChatMessage,
    buildChatThreadKey,
    normalizeChatText
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  global.ChatCore = api;
})(typeof window !== "undefined" ? window : globalThis);
