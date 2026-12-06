import { ApiError, unwrapList } from '../client';

const ok = { status: 200 } as Response;

it('turns a null list (an empty Go slice) into an empty array', () => {
  expect(unwrapList({ data: { data: null }, response: ok })).toEqual([]);
});

it('passes a list through unchanged', () => {
  expect(unwrapList({ data: { data: [{ id: 'a' }] }, response: ok })).toEqual([{ id: 'a' }]);
});

it('throws the API error for an error response', () => {
  const error = { error: { code: 'not_found' as const, message: 'Not found' } };
  expect(() => unwrapList({ error, response: { status: 404 } as Response })).toThrow(ApiError);
});

it('throws when a successful response has no body', () => {
  expect(() => unwrapList({ response: ok })).toThrow('Expected response data');
});

it('throws when the envelope is missing its data field', () => {
  expect(() => unwrapList({ data: {}, response: ok })).toThrow('Expected response data');
});
