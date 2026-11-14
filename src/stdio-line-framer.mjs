// Deterministic bounded stdio line framing. Input bytes are not commands.
// One bounded allocation per framer; do not repeatedly copy growing prefixes.
export function createLineFramer({ maxLine, onLine, onError }) {
  if (!Number.isSafeInteger(maxLine) || maxLine < 1 || maxLine >= 2 ** 31 ||
      typeof onLine !== "function" || typeof onError !== "function") {
    throw new TypeError("Invalid line framer configuration");
  }
  // One extra byte is reserved for an optional CR immediately before LF.
  const buffer = Buffer.allocUnsafe(maxLine + 1);
  let used = 0;
  let discarding = false;
  return Object.freeze({
    push(chunk) {
      if (!Buffer.isBuffer(chunk)) throw new TypeError("Expected Buffer");
      let offset = 0;
      while (offset < chunk.length) {
        const newline = chunk.indexOf(10, offset);
        const end = newline === -1 ? chunk.length : newline;
        const segmentLength = end - offset;
        if (!discarding) {
          if (segmentLength > buffer.length - used) {
            discarding = true;
            used = 0;
            onError("Message too large");
          } else {
            chunk.copy(buffer, used, offset, end);
            used += segmentLength;
          }
        }
        offset = newline === -1 ? chunk.length : newline + 1;
        if (newline !== -1) {
          if (!discarding) {
            const length = used && buffer[used - 1] === 13 ? used - 1 : used;
            if (length > maxLine) onError("Message too large");
            else onLine(Buffer.from(buffer.subarray(0, length)));
          }
          used = 0;
          discarding = false;
        }
      }
    }
  });
}
