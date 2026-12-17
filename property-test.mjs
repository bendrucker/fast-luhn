import test from 'tape'
import { createRequire } from 'node:module'
import * as hegel from '@hegeldev/hegel'
import * as gs from '@hegeldev/hegel/generators'

const require = createRequire(import.meta.url)
const luhn = require('./index.js')

// The Luhn checksum as usually described: from the rightmost digit, double
// every second digit, subtract 9 from any product over 9, and require the sum
// to be a multiple of 10. Like index.js, it treats the empty string and any
// string with a non-digit character as invalid.
function referenceLuhn (number) {
  if (!/^[0-9]+$/.test(number)) return false
  const digits = number.split('').reverse().map(Number)
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let digit = digits[i]
    if (i % 2 === 1) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
  }
  return sum % 10 === 0
}

function checkDigit (payload) {
  for (let digit = 0; digit <= 9; digit++) {
    if (referenceLuhn(payload + digit)) return digit
  }
  throw new Error(`no check digit for ${payload}`)
}

function property (name, fn, settings) {
  test(name, function (t) {
    t.doesNotThrow(() => hegel.test(fn, settings))
    t.end()
  })
}

function assert (condition, message) {
  if (!condition) throw new Error(message)
}

const digitStrings = (options) => gs.text({ alphabet: '0123456789', ...options })
const nonDigits = gs.characters().filter((c) => c < '0' || c > '9')

property('agrees with the reference on digit strings', (tc) => {
  const number = tc.draw(digitStrings())
  assert(luhn(number) === referenceLuhn(number), `disagrees on "${number}"`)
})

property('agrees with the reference on long digit strings', (tc) => {
  const number = tc.draw(digitStrings({ minSize: 1000, maxSize: 20000 }))
  assert(luhn(number) === referenceLuhn(number), `disagrees on a ${number.length} digit string`)
}, { testCases: 50 })

property('exactly one check digit validates any payload', (tc) => {
  const payload = tc.draw(digitStrings())
  const valid = []
  for (let digit = 0; digit <= 9; digit++) {
    if (luhn(payload + digit)) valid.push(digit)
  }
  assert(valid.length === 1, `"${payload}" validates with check digits [${valid}]`)
  assert(valid[0] === checkDigit(payload), `"${payload}" validates with ${valid[0]}, expected ${checkDigit(payload)}`)
})

property('changing any single digit invalidates a valid number', (tc) => {
  const payload = tc.draw(digitStrings())
  const number = payload + checkDigit(payload)
  const index = tc.draw(gs.integers({ minValue: 0, maxValue: number.length - 1 }))
  const replacement = tc.draw(gs.sampledFrom('0123456789'.split('').filter((d) => d !== number[index])))
  const changed = number.slice(0, index) + replacement + number.slice(index + 1)
  assert(!luhn(changed), `"${changed}" still validates after changing "${number}"`)
})

property('swapping adjacent digits other than 09 and 90 invalidates a valid number', (tc) => {
  const payload = tc.draw(digitStrings({ minSize: 1 }))
  const number = payload + checkDigit(payload)
  const index = tc.draw(gs.integers({ minValue: 0, maxValue: number.length - 2 }))
  const pair = number[index] + number[index + 1]
  tc.assume(pair[0] !== pair[1] && pair !== '09' && pair !== '90')
  const swapped = number.slice(0, index) + pair[1] + pair[0] + number.slice(index + 2)
  assert(!luhn(swapped), `"${swapped}" still validates after swapping in "${number}"`)
})

property('leading zeros do not change the result of a non-empty number', (tc) => {
  const number = tc.draw(digitStrings({ minSize: 1 }))
  const zeros = '0'.repeat(tc.draw(gs.integers({ minValue: 1, maxValue: 20 })))
  assert(luhn(zeros + number) === luhn(number), `"${zeros + number}" differs from "${number}"`)
})

property('a string with any non-digit character is invalid', (tc) => {
  const payload = tc.draw(digitStrings())
  const number = payload + checkDigit(payload)
  const index = tc.draw(gs.integers({ minValue: 0, maxValue: number.length }))
  const character = tc.draw(nonDigits)
  const input = number.slice(0, index) + character + number.slice(index)
  assert(luhn(input) === false, `${JSON.stringify(input)} is not rejected`)
})

property('agrees with the reference on arbitrary strings', (tc) => {
  const input = tc.draw(gs.text())
  assert(luhn(input) === referenceLuhn(input), `disagrees on ${JSON.stringify(input)}`)
})

const nonStrings = gs.oneOf(
  gs.integers(),
  gs.floats(),
  gs.booleans(),
  gs.just(null),
  gs.just(undefined),
  gs.arrays(digitStrings({ maxSize: 1 }), { maxSize: 3 }),
  digitStrings().map((s) => ({ toString: () => s }))
)

property('throws a TypeError for any non-string input', (tc) => {
  const input = tc.draw(nonStrings)
  let error
  try {
    luhn(input)
  } catch (err) {
    error = err
  }
  assert(error instanceof TypeError, `${JSON.stringify(input)} did not throw a TypeError`)
})
