import { randomBytes, scrypt as callbackScrypt, timingSafeEqual } from 'node:crypto'

const KEY_LENGTH = 64
const COST = 32768
const BLOCK_SIZE = 8
const PARALLELIZATION = 1

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    callbackScrypt(
      password,
      salt,
      KEY_LENGTH,
      {
        N: COST,
        r: BLOCK_SIZE,
        p: PARALLELIZATION,
        maxmem: 64 * 1024 * 1024,
      },
      (error, key) => {
        if (error) reject(error)
        else resolve(Buffer.from(key))
      },
    )
  })
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return `scrypt$${COST}$${BLOCK_SIZE}$${PARALLELIZATION}$${salt.toString('hex')}$${key.toString('hex')}`
}

export async function verifyPassword(password: string, encoded: string) {
  const [algorithm, cost, blockSize, parallelization, saltHex, keyHex, ...extra] = encoded.split('$')
  if (
    algorithm !== 'scrypt' ||
    Number(cost) !== COST ||
    Number(blockSize) !== BLOCK_SIZE ||
    Number(parallelization) !== PARALLELIZATION ||
    !/^[0-9a-f]{32}$/i.test(saltHex || '') ||
    !/^[0-9a-f]{128}$/i.test(keyHex || '') ||
    extra.length
  ) return false
  const expected = Buffer.from(keyHex, 'hex')
  const actual = await derive(password, Buffer.from(saltHex, 'hex'))
  return timingSafeEqual(actual, expected)
}
