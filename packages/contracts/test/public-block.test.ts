import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicBlock, type PublicBlock } from '../src/index.ts'

const block: PublicBlock = {
  startsAt: '2026-12-07T14:00:00.000Z',
  endsAt: '2026-12-07T14:30:00.000Z',
  state: 'busy',
}

test('drops private keys', () => {
  const source = { ...block, userId: 'private', applicant: { fullName: 'private' } }
  assert.deepEqual(publicBlock(source), block)
})

test('rejects private states and malformed dates', () => {
  assert.throws(() => publicBlock({ ...block, state: 'pending' as PublicBlock['state'] }))
  assert.throws(() => publicBlock({ ...block, startsAt: 'private' }))
})

test('rejects empty and reversed periods', () => {
  assert.throws(() => publicBlock({ ...block, endsAt: block.startsAt }))
  assert.throws(() => publicBlock({ ...block, startsAt: block.endsAt, endsAt: block.startsAt }))
})
