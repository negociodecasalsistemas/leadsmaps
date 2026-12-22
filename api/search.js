import { FieldValue } from 'firebase-admin/firestore';
import { route, quota, db, contactId, HttpError } from '../lib/server.js';
import { findRegion, searchGoogle, searchOsm } from '../lib/sources.js';

export default route('POST', async req => {
  const q = String(req.body?.q || '').trim().slice(0, 120);
  const region = String(req.body?.region || '').trim().slice(0, 120);
  const source = req.body?.source === 'osm' ? 'osm' : 'google';
  const pages = Math.min(3, Math.max(1, Math.floor(+req.body?.pages) || 1));
  if (!q) throw new HttpError(400, 'Digite o que você procura.');

  const box = region ? await findRegion(region) : null;
  const { results, warning } = source === 'osm' ? await searchOsm(q, box) : await searchGoogle(q, box, pages);

  const col = db().collection('contacts');
  const refs = results.map(r => col.doc(contactId(source, r.key)));
  const old = refs.length ? await db().getAll(...refs) : [];
  const batch = db().batch();
  results.forEach((r, i) => {
    const saved = old[i].data();
    r.id = refs[i].id;
    r.status = saved?.status || 'novo';
    r.note = saved?.note || '';
    r.seen = Boolean(saved);
    // Google: os termos só permitem guardar o place_id. OpenStreetMap: tudo.
    const data = source === 'google'
      ? { source, placeId: r.placeId }
      : { source, name: r.name, phone: r.phone, intl: r.intl, address: r.address, hood: r.hood, website: r.website };
    batch.set(refs[i], {
      ...data, lastQuery: q, lastRegion: region, updatedAt: FieldValue.serverTimestamp(),
      ...(saved ? {} : { status: 'novo', note: '' })
    }, { merge: true });
  });
  batch.set(db().collection('history').doc(), { q, region, source, count: results.length, at: FieldValue.serverTimestamp() });
  await batch.commit();

  return { results, warning, regionName: box?.name || '', source, quota: await quota() };
});
