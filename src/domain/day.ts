// Owner's current timezone; keep task labels and daily brief schedule in sync.
export const APP_TIME_ZONE = "Asia/Shanghai";
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const appToday = (instant: Date = new Date()) =>
  formatter.format(instant);
