import { createHash } from 'node:crypto';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { pacific, budget, seed } from './quota.js';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function app() {
  if (getApps().length) return getApps()[0];
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new HttpError(500, 'Falta a variável FIREBASE_SERVICE_ACCOUNT na Vercel.');
  return initializeApp({ credential: cert(JSON.parse(raw)) });
}
export const db = () => getFirestore(app());

// Envolve cada rota: confere método, login e e-mail autorizado
export function route(method, fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method !== method) throw new HttpError(405, 'Método não permitido.');
      const token = (req.headers.authorization || '').replace(/^Bearer /, '');
      const auth = getAuth(app());
      const user = await auth.verifyIdToken(token).catch(() => { throw new HttpError(401, 'Entre com sua conta Google.'); });
      // O dono sempre entra; ALLOWED_EMAILS (opcional) libera outros
      const allowed = ['excellentservices.excel@gmail.com', ...(process.env.ALLOWED_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean)];
      if (!user.email_verified || !allowed.includes((user.email || '').toLowerCase())) {
        throw new HttpError(403, 'Este e-mail não tem acesso.');
      }
      res.status(200).json(await fn(req, user));
    } catch (e) {
      if (!e.status) console.error(e);
      res.status(e.status || 500).json({ error: e.status ? e.message : 'Erro no servidor. Veja os logs na Vercel.' });
    }
  };
}

const quotaRef = month => db().collection('quota').doc(month);
const withSeed = (data, month) => data || { used: seed(process.env.JA_USADAS, month), days: {} };

export async function quota() {
  const t = pacific();
  return budget(withSeed((await quotaRef(t.month).get()).data(), t.month), t);
}

// Reserva a chamada ANTES de enviar, em transação (sem corrida entre abas ou aparelhos)
export async function reserve() {
  const t = pacific();
  const ref = quotaRef(t.month);
  return db().runTransaction(async tx => {
    const doc = withSeed((await tx.get(ref)).data(), t.month);
    if (budget(doc, t).left < 1) return null;
    tx.set(ref, { used: doc.used + 1, days: { ...doc.days, [t.day]: (doc.days[t.day] || 0) + 1 } });
    return t;
  });
}

// Devolve a reserva quando o Google recusa o pedido
export async function refund(t) {
  await quotaRef(t.month).update({ used: FieldValue.increment(-1), [`days.${t.day}`]: FieldValue.increment(-1) });
}

export const contactId = (source, key) => createHash('sha256').update(`${source}:${key}`).digest('hex').slice(0, 32);
