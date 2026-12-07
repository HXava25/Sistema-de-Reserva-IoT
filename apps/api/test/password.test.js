import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hashPassword, verifyPassword } from '../dist/password.js'
import { isValidOperatingInterval, isValidStudentCode } from '../dist/validation.js'

test('password hashing verifies only the original password', async () => {
  const hash = await hashPassword('a long test-only password 123!')
  assert.match(hash, /^scrypt\$32768\$8\$1\$/)
  assert.equal(await verifyPassword('a long test-only password 123!', hash), true)
  assert.equal(await verifyPassword('another password', hash), false)
})

test('student code requires a final letter', () => {
  assert.equal(isValidStudentCode('20240001'), false)
  assert.equal(isValidStudentCode('20240001A'), true)
  assert.equal(isValidStudentCode('2024000'), false)
  assert.equal(isValidStudentCode('20240001-A'), false)
})

test('reservation interval enforces Peru business hours and same-day rules', () => {
  assert.equal(
    isValidOperatingInterval(new Date('2026-12-07T13:30:00.000Z'), new Date('2026-12-07T17:30:00.000Z'), true),
    true,
  )
  assert.equal(
    isValidOperatingInterval(new Date('2026-12-07T22:30:00.000Z'), new Date('2026-12-07T23:00:00.000Z'), true),
    true,
  )
  assert.equal(
    isValidOperatingInterval(new Date('2026-12-07T12:30:00.000Z'), new Date('2026-12-07T13:00:00.000Z'), true),
    false,
  )
  assert.equal(
    isValidOperatingInterval(new Date('2026-12-07T23:00:00.000Z'), new Date('2026-12-08T13:00:00.000Z'), true),
    false,
  )
  assert.equal(
    isValidOperatingInterval(new Date('2026-12-12T14:00:00.000Z'), new Date('2026-12-12T15:00:00.000Z'), true),
    false,
  )
})
