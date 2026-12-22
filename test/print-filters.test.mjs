import test from 'node:test'
import assert from 'node:assert/strict'
import * as print from '../print.js'

const jobs = [
  {
    id: 1,
    client: 'Фирма',
    phone: '+7 (701) 123-45-67',
    stage: 'Заявка',
    price: 0,
    paid: 0,
    due: '2027-01-01',
    fromTelegram: true,
  },
  { id: 2, stage: 'Готово', price: 500, paid: 500, due: '2027-01-02' },
  { id: 3, stage: 'Выдано', price: 1000, paid: 750, due: '2027-01-01' },
  { id: 4, stage: 'Отменено', price: 300, paid: 0, due: '2027-01-01' },
  { id: 5, stage: 'В производстве', price: 500, paid: 125, due: '2027-01-02' },
]
test('Summary and quick filters use the same jobs and exclude cancelled debt', () => {
  const groups = print.jobGroups(jobs, '2027-01-02')
  assert.deepEqual(groups.all, jobs)
  assert.deepEqual(groups.new, [jobs[0]])
  assert.deepEqual(groups.telegram, [jobs[0]])
  assert.deepEqual(groups.late, [jobs[0]])
  assert.deepEqual(groups.folder, [jobs[0], jobs[1], jobs[4]])
  assert.deepEqual(groups.clock, [jobs[1], jobs[4]])
  assert.deepEqual(groups.printer, [jobs[4]])
  assert.deepEqual(groups.wallet, [jobs[2], jobs[4]])
})
test('Search accepts an order number, Russian text and unformatted phone numbers', () => {
  for (const q of ['№1', '  ФИРМА ', '87011234567', '1234567', '+7 701 123 45 67'])
    assert.equal(print.matchesJob(jobs[0], q), true, q)
  assert.equal(print.matchesJob(jobs[0], '№12'), false)
  assert.equal(print.matchesJob(jobs[0], '№7'), false)
  assert.equal(print.matchesJob(jobs[0], 'Плакат'), false)
})
