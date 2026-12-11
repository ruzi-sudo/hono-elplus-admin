/** Read at most limit bytes, cancelling oversized or slow cloned log streams without delaying callers. */
export async function readLogBody(
  body: ReadableStream<Uint8Array> | null,
  limit = 16 * 1024,
  timeoutMs = 200
): Promise<string | null> {
  if (!body) return null;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let text = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Log read timeout")), timeoutMs);
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (done) return text + decoder.decode();
      length += value.byteLength;
      if (length > limit) return "[body omitted: limit exceeded]";
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return "[body omitted: unavailable]";
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => {});
  }
}
