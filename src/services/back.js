// The device's Back button (MainActivity.java calls window.appBack). true = handled, false = close the app.
export function goBack({ pathname, hasIndex, paused, nav }) {
  if (document.querySelector('.overlay')) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) // open sheets close on Escape
    return true
  }
  if (pathname === '/') return false
  if (paused && pathname === '/privacy') return false // consent withdrawn: every other screen leads back here
  const button = document.querySelector('.app [aria-label="Back"]') // same as the arrow on the screen
  if (button) button.click()
  else if (pathname === '/welcome') return false
  else if (hasIndex) nav(-1)
  else nav('/')
  return true
}
