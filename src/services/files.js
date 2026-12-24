// Saves text the user exports. The web version downloads it; the Android app has no downloads inside
// its web view, so it writes the file and opens the share sheet (save to Files, Drive, email…).
import { Capacitor } from '@capacitor/core'

export async function saveText(name, text, type = 'text/plain') {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 })
    await Share.share({ title: name, files: [uri] }).catch(() => {}) // closing the sheet is not an error
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
