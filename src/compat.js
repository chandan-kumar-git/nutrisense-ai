// Older tablets keep an older web view: AbortSignal.timeout arrived in Chromium 103.
AbortSignal.timeout ??= (ms) => {
  const c = new AbortController()
  setTimeout(() => c.abort(new DOMException('Timed out', 'TimeoutError')), ms)
  return c.signal
}
