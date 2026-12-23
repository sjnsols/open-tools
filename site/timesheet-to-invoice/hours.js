// Reading a number of hours the way people write it.

/** Longest entry accepted, in hours: a month of one crew on one line is fine, a typing slip isn't. */
const MAX_HOURS = 2000;

/**
 * "7.5", "7,5", "7:30", "7h30", "7 h 30", "450 min" → minutes.
 * @param {string} text
 * @returns {number | null}
 */
export function readMinutes(text) {
  const value = text.trim().toLowerCase().replace(',', '.');
  const minutesOnly = /^(\d+)\s*(?:min|minutes?)\.?$/.exec(value);
  if (minutesOnly) return Number(minutesOnly[1]);
  const clock = /^(\d+)\s*(?::|h|hrs?|heures?|hours?)\s*(\d{1,2})\s*(?:m|min|minutes?)?$/.exec(value);
  if (clock) return Number(clock[2]) < 60 ? inRange(Number(clock[1]) * 60 + Number(clock[2])) : null;
  const decimal = /^(\d*\.?\d+|\d+\.)\s*(?:h|hrs?|heures?|hours?)?\.?$/.exec(value);
  return decimal ? inRange(Math.round(Number(decimal[1]) * 60)) : null;
}

/** @param {number} minutes */
const inRange = (minutes) => (minutes <= MAX_HOURS * 60 ? minutes : null);

/**
 * Excel keeps a duration as a part of a day: 7 h 30 is 0.3125. A list where every value is under 1
 * and some have four decimals or more is one of those; nobody writes 0.3125 hours.
 * @param {string[]} values
 */
export const areExcelTimes = (values) =>
  values.length > 0 &&
  values.every((value) => /^0?\.\d+$|^0$/.test(value)) &&
  values.some((value) => /\.\d{4,}$/.test(value));
