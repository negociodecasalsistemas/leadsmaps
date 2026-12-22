import { route, quota } from '../lib/server.js';
export default route('GET', async () => ({ quota: await quota() }));
