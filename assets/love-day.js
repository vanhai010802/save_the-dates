export function loveDay(start, date) {
  function midnight(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const ms = Date.parse(value);
    return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value) ? ms : NaN;
  }
  const day = (midnight(date) - midnight(start)) / 86400000 + 1;
  return day > 0 ? day : null;
}
