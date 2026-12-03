export function recordDateLabel(day: string | null | undefined): string {
  return day ? `Realizado em ${new Date(`${day}T12:00:00Z`).toLocaleDateString("pt-PT", { timeZone: "Europe/Lisbon" })}` : "Data de realização não indicada";
}

export function validRecordDate(day: string, today: string, monthly: boolean): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day && day <= today && (!monthly || day.slice(0, 7) === today.slice(0, 7));
}
