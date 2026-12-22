import { route, db, HttpError } from '../lib/server.js';

const STATUS = ['novo', 'contatado', 'interessado', 'cliente', 'descartado'];

// Salva o andamento e a observação escritos por você
export default route('POST', async req => {
  const { id, status, note } = req.body || {};
  if (!/^[a-f0-9]{32}$/.test(id || '')) throw new HttpError(400, 'Contato inválido.');
  const data = {};
  if (STATUS.includes(status)) data.status = status;
  if (typeof note === 'string') data.note = note.slice(0, 500);
  if (!Object.keys(data).length) throw new HttpError(400, 'Nada para salvar.');
  await db().collection('contacts').doc(id).update(data);
  return { ok: true };
});
