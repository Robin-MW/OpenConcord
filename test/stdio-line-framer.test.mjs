import test from "node:test";
import assert from "node:assert/strict";
import { createLineFramer } from "../src/stdio-line-framer.mjs";

function harness(maxLine = 65536) {
  const lines = [], errors = [];
  const framer = createLineFramer({
    maxLine, onLine: bytes => lines.push(bytes.toString("utf8")),
    onError: code => errors.push(code)
  });
  return { framer, lines, errors };
}
test("exact-limit LF frame accepted, oversized LF denied", () => {
  const { framer, lines, errors } = harness();
  framer.push(Buffer.from("x".repeat(65536) + "\n"));
  assert.deepEqual(lines, ["x".repeat(65536)]);
  framer.push(Buffer.from("x".repeat(65537) + "\n"));
  assert.deepEqual(errors, ["Message too large"]);
});
test("exact-limit CRLF split across separate push calls is accepted", () => {
  const { framer, lines, errors } = harness();
  framer.push(Buffer.from("x".repeat(65536)));
  framer.push(Buffer.from("\r"));
  assert.equal(lines.length, 0);
  framer.push(Buffer.from("\n"));
  assert.deepEqual(lines, ["x".repeat(65536)]);
  assert.deepEqual(errors, []);
});
test("an oversized unterminated frame is dropped and next frame recovered", () => {
  const { framer, lines, errors } = harness(8);
  framer.push(Buffer.from("x".repeat(100)));
  assert.deepEqual(errors, ["Message too large"]);
  framer.push(Buffer.from("more\nOK\n"));
  assert.deepEqual(lines, ["OK"]);
});
test("multiple frames in one chunk and one frame across chunks", () => {
  const { framer, lines } = harness(8);
  framer.push(Buffer.from("A\nB\r\nC"));
  framer.push(Buffer.from("D\n"));
  assert.deepEqual(lines, ["A", "B", "CD"]);
});

test("one-byte chunks remain correct at maximum capacity without quadratic prefix copying", () => {
  const { framer, lines, errors } = harness();
  const frame = Buffer.from("x".repeat(65536) + "\r\n");
  for (let i = 0; i < frame.length; i++) framer.push(frame.subarray(i, i + 1));
  assert.deepEqual(errors, []);
  assert.deepEqual(lines, ["x".repeat(65536)]);
  framer.push(Buffer.from("OK\n"));
  assert.equal(lines[0].length, 65536);
  assert.equal(lines[1], "OK");
});
test("completed buffers remain stable after subsequent input overwrites work area", () => {
  const bytes = [];
  const framer = createLineFramer({ maxLine: 8, onLine: v => bytes.push(v), onError: () => {} });
  framer.push(Buffer.from("FIRST\n"));
  framer.push(Buffer.from("NEXT\n"));
  assert.deepEqual(bytes.map(x => x.toString("utf8")), ["FIRST", "NEXT"]);
});
test("an over-limit CR not followed by LF is rejected without reporting line content", () => {
  const { framer, lines, errors } = harness(8);
  framer.push(Buffer.from("12345678\r"));
  framer.push(Buffer.from("X\nOK\n"));
  assert.deepEqual(errors, ["Message too large"]);
  assert.deepEqual(lines, ["OK"]);
});
