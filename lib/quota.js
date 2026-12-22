// Regras da cota gratuita. Não há nada para configurar.
export const FREE_MONTH = 1000; // Text Search Enterprise: chamadas grátis por mês
export const MONTH_CAP = 950;   // folga de segurança
export const DAY_CAP = 31;      // 31 x 31 = 961, nunca passa do grátis

// O Google zera a cota no fuso do Pacífico
export function pacific(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date).map(x => [x.type, x.value]));
  const last = new Date(Date.UTC(+p.year, +p.month, 0)).getUTCDate();
  return { month: `${p.year}-${p.month}`, day: `${p.year}-${p.month}-${p.day}`, daysLeft: last - +p.day + 1 };
}

// "2026-12:40" => 40, somente no mês indicado
export function seed(value, month) {
  const [m, n] = String(value || '').split(':');
  return m === month ? Math.max(0, Math.floor(+n) || 0) : 0;
}

export function budget(doc, t) {
  const used = doc.used || 0;
  const today = doc.days?.[t.day] || 0;
  const free = Math.max(0, MONTH_CAP - (used - today));
  const dayMax = Math.min(DAY_CAP, free, Math.ceil(free / t.daysLeft));
  const monthLeft = Math.max(0, MONTH_CAP - used);
  return {
    today, dayMax, left: Math.max(0, Math.min(dayMax - today, monthLeft)),
    month: used, monthMax: MONTH_CAP, monthLeft
  };
}
