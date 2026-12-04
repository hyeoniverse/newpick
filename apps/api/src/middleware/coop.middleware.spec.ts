import { CoopMiddleware } from './coop.middleware';

describe('보안 헤더', () => {
	it('모든 응답에 COOP · nosniff · Referrer-Policy를 붙이고 다음으로 넘긴다', () => {
		const headers: Record<string, string> = {};
		const res = { setHeader: (key: string, value: string) => (headers[key] = value) };
		const next = jest.fn();
		new CoopMiddleware().use({} as never, res as never, next);
		expect(headers).toEqual({
			'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
			'X-Content-Type-Options': 'nosniff',
			'Referrer-Policy': 'strict-origin-when-cross-origin',
		});
		expect(next).toHaveBeenCalled();
	});
});
