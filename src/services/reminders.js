// Meal reminders as real phone notifications (Android app). A website can't send them once its tab is
// closed, so on the web they are reported as unavailable instead of pretending.
import { Capacitor } from '@capacitor/core'

const MEALS = [
  { id: 101, hour: 8, minute: 30, title: 'Breakfast time', body: 'Log your breakfast to keep today’s totals right.' },
  { id: 102, hour: 13, minute: 30, title: 'Had lunch?', body: 'Snap your plate or search for it to log it.' },
  { id: 103, hour: 17, minute: 0, title: 'Snack check', body: 'Had a snack or chai? Add it to your diary.' },
  { id: 104, hour: 20, minute: 45, title: 'Dinner time', body: 'Log dinner to finish today’s nutrient check.' },
]
export const REMINDER_TIMES = MEALS.map((m) => `${m.hour % 12 || 12}:${String(m.minute).padStart(2, '0')} ${m.hour < 12 ? 'am' : 'pm'}`).join(', ')
const ids = { notifications: MEALS.map(({ id }) => ({ id })) }

export const remindersSupported = () => Capacitor.isNativePlatform()

// -> true when they are really scheduled
export async function enableReminders() {
  if (!remindersSupported()) return false
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  const { display } = await LocalNotifications.requestPermissions()
  if (display !== 'granted') return false
  await LocalNotifications.cancel(ids)
  await LocalNotifications.schedule({ notifications: MEALS.map(({ id, title, body, hour, minute }) => ({ id, title, body, schedule: { on: { hour, minute }, allowWhileIdle: true } })) })
  return (await LocalNotifications.getPending()).notifications.length >= MEALS.length
}

// Android drops an app's alarms when the app is force-stopped, so they are set again at every start.
// -> false when notifications were switched off in the device settings
export async function restoreReminders() {
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  if ((await LocalNotifications.checkPermissions()).display !== 'granted') return false
  return enableReminders()
}

export async function disableReminders() {
  if (!remindersSupported()) return
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  await LocalNotifications.cancel(ids)
}
