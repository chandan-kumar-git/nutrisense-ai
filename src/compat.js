// Older tablets keep an older web view: AbortSignal.timeout arrived in Chromium 103.
AbortSignal.timeout ??= (ms) => {
  const c = new AbortController()
  setTimeout(() => c.abort(new DOMException('Timed out', 'TimeoutError')), ms)
  return c.signal
}

// Chromium 93
Object.hasOwn ??= (o, k) => Object.prototype.hasOwnProperty.call(o, k)

// The photo model and the label reader need WebAssembly SIMD (Chromium 91). This is the smallest module that uses it.
export const canReadPhotos = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]))
