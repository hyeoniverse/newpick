import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import { ConfigLoggerMiddleware } from './config-logger.middleware';

describe('요청 로그', () => {
	afterEach(() => jest.restoreAllMocks());

	it('끝난 요청마다 방법 · 경로 · 상태 · 걸린 시간만 남긴다 (본문 · 주소 뒤 값 · 경로 값 · 브라우저 정보는 남기지 않음)', () => {
		const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
		const req = {
			method: 'POST',
			path: '/subscribers',
			body: { email: 'reader@test.dev' },
			query: { token: 'secret-token' },
			params: { id: '7' },
			headers: { 'user-agent': 'Mozilla/5.0', cookie: 'access=abc' },
		};
		const res = Object.assign(new EventEmitter(), { statusCode: 201 });
		const next = jest.fn();

		new ConfigLoggerMiddleware().use(req as never, res as never, next);
		expect(next).toHaveBeenCalled();
		expect(log).not.toHaveBeenCalled();

		res.emit('finish');
		expect(log).toHaveBeenCalledTimes(1);
		const entry = log.mock.calls[0][0] as Record<string, unknown>;
		expect(Object.keys(entry).sort()).toEqual(['duration', 'method', 'path', 'status']);
		expect(entry).toMatchObject({ method: 'POST', path: '/subscribers', status: 201 });
		expect(typeof entry.duration).toBe('number');
		expect(JSON.stringify(log.mock.calls)).not.toMatch(/reader@test\.dev|secret-token|Mozilla|access=abc/);
	});
});
