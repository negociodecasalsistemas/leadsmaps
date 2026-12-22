import { route, db } from '../lib/server.js';

const plainDoc = d => {
  const x = d.data();
  const at = (x.updatedAt || x.at)?.toDate().toISOString() || '';
  delete x.updatedAt;
  return { ...x, id: d.id, at };
};

export default route('GET', async () => {
  const [contacts, history] = await Promise.all([
    db().collection('contacts').orderBy('updatedAt', 'desc').limit(1000).get(),
    db().collection('history').orderBy('at', 'desc').limit(30).get()
  ]);
  return { contacts: contacts.docs.map(plainDoc), history: history.docs.map(plainDoc) };
});
