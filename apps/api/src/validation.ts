const DEFAULT_STUDENT_CODE_PATTERN = '^[0-9]+[A-Za-z]$'

export function studentCodePattern() {
  const source = process.env.STUDENT_CODE_PATTERN || DEFAULT_STUDENT_CODE_PATTERN
  try {
    return new RegExp(source)
  } catch {
    throw new Error('STUDENT_CODE_PATTERN no contiene una expresión regular válida.')
  }
}

export function isValidStudentCode(value: string) {
  const expression = studentCodePattern()
  expression.lastIndex = 0
  return value.length <= 20 && expression.test(value)
}

function peruClock(value: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(value)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
  }
}

export function isValidOperatingInterval(startsAt: Date, endsAt: Date, sameDay: boolean) {
  const start = peruClock(startsAt)
  const end = peruClock(endsAt)
  const validTime = (date: Date, minutes: number) =>
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0 &&
    minutes % 30 === 0 &&
    minutes >= 8 * 60 + 30 &&
    minutes <= 18 * 60
  const isWeekday = (date: string) => {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay()
    return weekday >= 1 && weekday <= 5
  }
  return (
    validTime(startsAt, start.minutes) &&
    validTime(endsAt, end.minutes) &&
    isWeekday(start.date) &&
    isWeekday(end.date) &&
    (!sameDay || start.date === end.date)
  )
}
