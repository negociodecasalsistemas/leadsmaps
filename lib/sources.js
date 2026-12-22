import { HttpError, db, reserve, refund } from './server.js';

const UA = { 'User-Agent': 'busca-telefones/2.0 (uso pessoal)' };

// Região digitada -> retângulo no mapa (OpenStreetMap, gratuito)
export async function findRegion(text) {
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=' + encodeURIComponent(text);
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new HttpError(502, 'O serviço de regiões não respondeu. Tente de novo em instantes.');
  const [hit] = await res.json();
  if (!hit) throw new HttpError(400, 'Região não encontrada. Tente "bairro, cidade, UF".');
  const [s, n, w, e] = hit.boundingbox.map(Number);
  return { s, n, w, e, name: hit.display_name };
}

const hood = parts => parts?.find(c => c.types?.some(t => t.startsWith('sublocality')))?.longText || '';

export async function searchGoogle(q, box, pages) {
  const saved = await db().collection('settings').doc('google').get();
  const key = saved.data()?.key || process.env.GOOGLE_PLACES_KEY;
  if (!key) throw new HttpError(400, 'Salve sua chave em "Chave do Google", abaixo da busca.');
  const body = { textQuery: q, languageCode: 'pt-BR', regionCode: 'BR', pageSize: 20 };
  if (box) body.locationRestriction = { rectangle: {
    low: { latitude: box.s, longitude: box.w }, high: { latitude: box.n, longitude: box.e }
  } };
  const out = [];
  let token = '', warning = '';
  for (let i = 0; i < pages; i++) {
    const r = await reserve();
    if (!r) { warning = 'A cota grátis de hoje acabou; a busca parou sozinha.'; break; }
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', 'X-Goog-Api-Key': key,
        // Nenhum campo "Atmosphere": isso mudaria a faixa de preço
        'X-Goog-FieldMask': 'places.id,places.displayName,places.nationalPhoneNumber,places.internationalPhoneNumber,places.formattedAddress,places.addressComponents,places.websiteUri,places.rating,places.userRatingCount,nextPageToken'
      },
      body: JSON.stringify(token ? { ...body, pageToken: token } : body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if ([400, 401, 403, 429].includes(res.status)) await refund(r);
      warning = 'O Google recusou: ' + (data.error?.message || res.status);
      if (!out.length) throw new HttpError(502, warning);
      break;
    }
    for (const p of data.places || []) {
      const phone = p.nationalPhoneNumber || p.internationalPhoneNumber;
      if (!phone) continue;
      out.push({
        key: p.id, placeId: p.id, name: p.displayName?.text || 'Sem nome', phone,
        intl: p.internationalPhoneNumber || '', address: p.formattedAddress || '',
        hood: hood(p.addressComponents), website: p.websiteUri || '',
        rating: p.rating || null, reviews: p.userRatingCount || 0
      });
    }
    token = data.nextPageToken;
    if (!token) break;
  }
  return { results: out, warning };
}

// Termos comuns -> etiquetas do OpenStreetMap
const TAGS = {
  dentista: 'amenity=dentist', restaurante: 'amenity=restaurant', pizzaria: 'cuisine=pizza',
  lanchonete: 'amenity=fast_food', bar: 'amenity=bar', cafeteria: 'amenity=cafe', padaria: 'shop=bakery',
  farmacia: 'amenity=pharmacy', clinica: 'amenity=clinic', medico: 'amenity=doctors', veterinario: 'amenity=veterinary',
  petshop: 'shop=pet', 'pet shop': 'shop=pet', salao: 'shop=hairdresser', barbearia: 'shop=hairdresser',
  academia: 'leisure=fitness_centre', hotel: 'tourism=hotel', pousada: 'tourism=guest_house',
  escola: 'amenity=school', mercado: 'shop=supermarket', oficina: 'shop=car_repair', mecanica: 'shop=car_repair',
  advogado: 'office=lawyer', contabilidade: 'office=accountant', contador: 'office=accountant',
  imobiliaria: 'office=estate_agent', otica: 'shop=optician', floricultura: 'shop=florist'
};
export const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function osmFilter(q) {
  const term = plain(q);
  const hit = Object.keys(TAGS).find(k => new RegExp(`\\b${k}(s|es)?\\b`).test(term));
  if (hit) return `["${TAGS[hit].split('=')[0]}"="${TAGS[hit].split('=')[1]}"]`;
  return `["name"~"${q.replace(/[^\p{L}\p{N} ]/gu, '')}",i]`;
}

export async function searchOsm(q, box) {
  if (!box) throw new HttpError(400, 'No OpenStreetMap, informe a região.');
  const query = `[out:json][timeout:25];nwr${osmFilter(q)}(${box.s},${box.w},${box.n},${box.e});out tags 400;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: query })
  });
  if (!res.ok) throw new HttpError(502, 'O OpenStreetMap está ocupado. Tente de novo em um minuto, ou use uma região menor.');
  const data = await res.json();
  const results = [];
  for (const el of data.elements || []) {
    const t = el.tags || {};
    const phone = (t.phone || t['contact:phone'] || t['contact:mobile'] || t['contact:whatsapp'] || '').split(';')[0].trim();
    if (!phone || !t.name) continue;
    let digits = phone.replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 11) digits = '55' + digits;
    results.push({
      key: `${el.type}/${el.id}`, name: t.name, phone, intl: '+' + digits,
      address: [t['addr:street'], t['addr:housenumber'], t['addr:city']].filter(Boolean).join(', '),
      hood: t['addr:suburb'] || t['addr:neighbourhood'] || '',
      website: t.website || t['contact:website'] || '', rating: null, reviews: 0
    });
  }
  return { results, warning: '' };
}
