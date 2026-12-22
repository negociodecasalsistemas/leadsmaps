import { route, db, HttpError } from '../lib/server.js';

// Salva a chave do Google no Firestore. Ela nunca volta para o navegador.
export default route('POST', async req => {
  const key = String(req.body?.key || '').trim();
  if (!/^[\w.-]{20,200}$/.test(key)) throw new HttpError(400, 'Chave inválida. Copie a chave inteira, sem espaços.');
  await db().collection('settings').doc('google').set({ key });
  return { ok: true };
});
