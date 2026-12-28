import ICAL from 'ical.js'
import type { SnapshotData } from '../shared/services'
// Calendar and vCard parsing is performed in the same disposable, networkless renderer as Office.
export function organizer(filename: string, raw: string): SnapshotData {
  if (raw.length > 1500000) throw Error('Choose a smaller snapshot.')
  if (/\.json$/i.test(filename)) return JSON.parse(raw)
  if (/\.vcf$/i.test(filename)) {
    const records = raw.match(/BEGIN:VCARD[\s\S]*?END:VCARD/gi) || []
    if (!records.length || records.length > 2500) throw Error('Choose up to 2,500 vCards.')
    return {
      contacts: records.map((text, i) => {
        const card = new ICAL.Component(ICAL.parse(text))
        const get = (k: string) => String(card.getFirstPropertyValue(k) || '').slice(0, 256)
        return { id: 'person-' + i, name: get('fn') || get('n'), email: get('email'), phone: get('tel') }
      }),
    }
  }
  const calendar = new ICAL.Component(ICAL.parse(raw))
  if (calendar.name !== 'vcalendar') throw Error('Expected an iCalendar file.')
  const events: NonNullable<SnapshotData['events']> = []
  const tasks: NonNullable<SnapshotData['tasks']> = []
  const since = Date.now() - 365 * 86400000,
    until = Date.now() + 548 * 86400000
  for (const zone of calendar.getAllSubcomponents('vtimezone'))
    ICAL.TimezoneService.register(new ICAL.Timezone(zone))
  const rawEvents = calendar.getAllSubcomponents('vevent')
  if (rawEvents.length > 2400) throw Error('Choose a smaller calendar.')
  const exceptions = rawEvents
    .filter((c) => c.hasProperty('recurrence-id'))
    .map((c) => new ICAL.Event(c))
  let count = 0
  for (const part of rawEvents) {
    if (part.hasProperty('recurrence-id')) continue
    const ev = new ICAL.Event(part, {
      exceptions: exceptions.filter((e) => e.uid === part.getFirstPropertyValue('uid')),
    })
    if (!ev.startDate) continue
    const iterator = ev.iterator()
    const repeated = ev.isRecurring()
    for (let n = 0; ; n++) {
      if (n >= 5000 || events.length > 2499 || ++count > 18000)
        throw Error('Too many recurrences. Export a shorter date range.')
      const next = iterator.next()
      if (!next) break
      const occurrence = ev.getOccurrenceDetails(next)
      const start = occurrence.startDate.toJSDate(),
        end = occurrence.endDate.toJSDate()
      if (repeated && start.getTime() > until) break
      if (
        (repeated && end.getTime() < since) ||
        occurrence.item.component.getFirstPropertyValue('status') === 'CANCELLED'
      )
        continue
      const item = occurrence.item
      events.push({
        id: 'meeting-' + count,
        title: String(item.summary || 'Event').slice(0, 500),
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: !!occurrence.startDate.isDate,
        location: String(item.location || '').slice(0, 1000),
        description: String(item.description || '').slice(0, 8000),
      })
      if (!repeated) break
    }
  }
  for (const part of calendar.getAllSubcomponents('vtodo')) {
    const due = part.getFirstPropertyValue('due')
    tasks.push({
      id: 'task-' + tasks.length,
      title: String(part.getFirstPropertyValue('summary') || 'Task').slice(0, 500),
      due: due instanceof ICAL.Time ? due.toJSDate().toISOString() : undefined,
      done: part.getFirstPropertyValue('status') === 'COMPLETED',
    })
  }
  return { events, tasks }
}
