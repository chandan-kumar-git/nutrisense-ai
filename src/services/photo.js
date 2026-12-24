// The last scanned photo, in memory only. It is never written to storage.
let last = { id: null, src: null }
export const keepPhoto = (id, src) => {
  last = { id, src }
}
export const photoFor = (id) => (id && last.id === id ? last.src : null)
