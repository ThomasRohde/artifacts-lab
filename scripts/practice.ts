// Fictional publishing studio for the offline, end-to-end exercises. Times use today's local date.
const today = new Date()
const at = (t: number, m = 0) =>
  new Date(today.getFullYear(), today.getMonth(), today.getDate(), t, m).toISOString()
const day = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, '0'),
  String(today.getDate()).padStart(2, '0'),
].join('-')
export const synthetic = {
  events: [
    { title: 'Harbour walking tour', start: at(9, 30), end: at(10, 30), location: 'Pier 7' },
    { title: 'Design review', start: at(11, 15), end: at(12), location: 'Atelier' },
    { title: 'Publisher check-in', start: at(14), end: at(14, 30), location: 'Studio 3' },
    { title: 'Team planning', start: at(14, 15), end: at(15), location: 'Project room' },
  ].map((e, i) => ({ id: 'day-' + i, description: 'Private meeting detail', ...e })),
  tasks: [
    'Approve the cover',
    'Confirm the print run',
    'Share September layouts',
    'Ask the photographer about proofs',
  ].map((title, i) => ({
    id: 'task-' + i,
    title,
    done: false,
    notes: 'Private task detail',
    ...(i === 0 ? { due: day } : {}),
  })),
  messages: [
    {
      from: 'The print studio',
      subject: 'New colour proofs',
      preview: 'The proofs are ready for pickup after lunch.',
      at: at(8, 10),
      unread: true,
    },
    {
      from: 'Mira Chen',
      subject: 'The revised harbour map',
      preview: 'We have a new route past the old ferry terminal.',
      at: at(7, 40),
    },
    {
      from: 'Otto Nyberg',
      subject: 'Paper stock for the summer issue',
      preview: 'Please review the sample before we order.',
      at: at(6, 55),
    },
  ].map((m, i) => ({ id: 'msg-' + i, body: 'Private message detail', ...m })),
}

export const excerpt =
  'Edition 22. Review the cover proofs at the studio. The print slot is Thursday at 09:00.'
export const bill =
  'Invoice PH-2407\nHarbour Press billed North House for six hundred copies of The Northern Shore. The outstanding invoice balance totals EUR 4,680.00 and is payable by 2027-01-21. The agreed deposit of 20% was received on 2026-12-10.\n\nThe estimate covers paper, cover proofs and binding. Delivery will be made to the Copenhagen studio. Include reference PH-2407 with the bank transfer.'
export const bill2 = bill.replace('4,680.00', '4,275.00').replace('2027-01-21', '2027-01-27')

export const documents = {
  'Press invoice.txt': bill,
  'Press invoice revised.txt': bill2,
  'Interview notes.md':
    '# At the museum\n\nPhotographers will meet at the east entrance of the museum for the guided tour. The collection includes maps, exhibits and shipping records from the nineteenth century.',
  'Distribution.csv': 'Region,Copies\nCopenhagen,260\nAarhus,150\nOdense,90\nAalborg,100',
}
