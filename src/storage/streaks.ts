/** Streak maths on YYYY-MM-DD strings (descending order expected). */

const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

export function streaks(daysDesc: string[], today: string): { current: number; best: number } {
  const nums = [...new Set(daysDesc.map(dayNumber))].sort((a, b) => b - a);
  if (!nums.length) return { current: 0, best: 0 };
  const t = dayNumber(today);
  let best = 1;
  let run = 1;
  for (let i = 1; i < nums.length; i++) {
    run = nums[i - 1]! - nums[i]! === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  // The current streak survives until the end of the day after the last completion.
  let current = 0;
  if (t - nums[0]! <= 1) {
    current = 1;
    for (let i = 1; i < nums.length && nums[i - 1]! - nums[i]! === 1; i++) current++;
  }
  return { current, best: Math.max(best, current) };
}
