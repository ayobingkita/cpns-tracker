import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreError } from '../js/schedule.js';

test('skor kosong atau dalam batas tidak dianggap salah', () => {
  assert.equal(scoreError('twk', ''), '');
  assert.equal(scoreError('twk', '0'), '');
  assert.equal(scoreError('twk', '150'), '');
});

test('skor di luar batas subtes menyebutkan batasnya', () => {
  assert.equal(scoreError('twk', '151'), 'Isi 0–150');
  assert.equal(scoreError('tiu', '-1'), 'Isi 0–175');
  assert.equal(scoreError('tkp', '999'), 'Isi 0–225');
});
