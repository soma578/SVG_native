export function tokyoClock(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map(({ type, value }) => [type, value]))
  return {
    day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday),
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

// This is a guide based on published regular hours, not a live availability signal.
export function availabilityStatus(record, clock) {
  if (record?.alwaysAvail === true) return 'open'
  const hours = record?.hours?.[clock?.day]
  if (!record?.avail || !/^\d{8}$/.test(hours || '') || hours === '00000000') return 'unknown'
  const start = Number(hours.slice(0, 2)) * 60 + Number(hours.slice(2, 4))
  const end = Number(hours.slice(4, 6)) * 60 + Number(hours.slice(6, 8))
  if (start >= 1440 || end > 1440 || start === end) return 'unknown'
  return clock.minute >= start && clock.minute < end ? 'open' : 'closed'
}
