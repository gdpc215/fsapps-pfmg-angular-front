import { addDays, addMonths, dayInMonth } from './dates';

export interface Cycle {
  start: string;
  end: string;
}

function cycleEndingIn(month: string, closingDay: number): Cycle {
  return {
    start: addDays(dayInMonth(addMonths(month, -1), closingDay), 1),
    end: dayInMonth(month, closingDay),
  };
}

/** The cycle a date falls in. A date on the closing day belongs to the cycle that ends that day. */
export function cycleContaining(closingDay: number, date: string): Cycle {
  const month = date.slice(0, 7);
  return cycleEndingIn(dayInMonth(month, closingDay) >= date ? month : addMonths(month, 1), closingDay);
}

/** Every cycle from the one containing `first` to the one containing `last`. */
export function cyclesBetween(closingDay: number, first: string, last: string): Cycle[] {
  const cycles = [cycleContaining(closingDay, first)];
  while (cycles[cycles.length - 1].end < last) {
    cycles.push(cycleContaining(closingDay, addDays(cycles[cycles.length - 1].end, 1)));
  }
  return cycles;
}

/** The cycle that ended on the most recent closing day on or before `todayDate`. */
export function lastFinishedCycle(closingDay: number, todayDate: string): Cycle {
  const month = todayDate.slice(0, 7);
  const thisMonth = cycleEndingIn(month, closingDay);
  return thisMonth.end <= todayDate ? thisMonth : cycleEndingIn(addMonths(month, -1), closingDay);
}

/** The cycle still running. */
export function openCycle(closingDay: number, todayDate: string): Cycle {
  const last = lastFinishedCycle(closingDay, todayDate);
  return cycleEndingIn(addMonths(last.end.slice(0, 7), 1), closingDay);
}
