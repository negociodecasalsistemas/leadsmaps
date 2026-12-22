import { route, quota, db } from '../lib/server.js';
export default route('GET', async () => {
  const saved = await db().collection('settings').doc('google').get();
  return { quota: await quota(), hasKey: Boolean(saved.data()?.key || process.env.GOOGLE_PLACES_KEY) };
});
