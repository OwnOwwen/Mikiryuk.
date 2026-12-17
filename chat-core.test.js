const test = require("node:test");
const assert = require("node:assert/strict");

const { appendChatMessage, buildChatThreadKey } = require("./js/chat-core.js");

test("appendChatMessage adds the real sender message without creating a template auto reply", () => {
  const thread = [
    { role: "student", text: "Halo tutor, saya butuh bantuan.", sentAt: "2026-10-19T00:00:00.000Z" }
  ];

  const updated = appendChatMessage(thread, "student", "Bisa bantu saya dengan soal integral?");

  assert.equal(updated.length, 2);
  assert.equal(updated[1].role, "student");
  assert.equal(updated[1].text, "Bisa bantu saya dengan soal integral?");
  assert.ok(updated[1].sentAt);
});

test("buildChatThreadKey is stable regardless of who opens the conversation", () => {
  const keyStudentFirst = buildChatThreadKey("student@example.com", "tutor@example.com");
  const keyTutorFirst = buildChatThreadKey("tutor@example.com", "student@example.com");

  assert.equal(keyStudentFirst, keyTutorFirst);
  assert.equal(keyStudentFirst, "student@example.com::tutor@example.com");
});
