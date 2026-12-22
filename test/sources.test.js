import test from 'node:test';
import assert from 'node:assert/strict';
import { osmFilter } from '../lib/sources.js';

test('termos viram filtros do OpenStreetMap', () => {
  assert.equal(osmFilter('Dentistas'), '["amenity"="dentist"]');
  assert.equal(osmFilter('farmácia'), '["amenity"="pharmacy"]');
  assert.equal(osmFilter('barbearias'), '["shop"="hairdresser"]');
  assert.equal(osmFilter('Zé"];x'), '["name"~"Zéx",i]');
});
