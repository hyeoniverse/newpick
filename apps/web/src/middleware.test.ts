// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { middleware } from '@/middleware';
import { COOKIES } from '@/constants/storage';
import { PROXY_HEADERS } from '@newpick/shared';

/** 만료돼 access token은 없고 refresh token · 로그인 표시 쿠키만 있는 브라우저의 요청 */
const expiredRequest = (path: string) =>
	new NextRequest(`https://newpick.test${path}`, {
		headers: { cookie: `${COOKIES.refresh}=r1; ${COOKIES.sessionHint}=1` },
	});

const stubRefresh = (respond: () => Response | Promise<Response>) =>
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => respond()),
	);

const clearsHint = (response: Response) =>
	response.headers.getSetCookie().some((c) => c.startsWith(`${COOKIES.sessionHint}=`));

afterEach(() => vi.unstubAllGlobals());

describe('middleware: 토큰 갱신', () => {
	it('refresh token이 끝났으면(401) 보호된 화면은 홈 로그인 안내로', async () => {
		stubRefresh(() => new Response(null, { status: 401 }));
		const response = await middleware(expiredRequest('/mypage'));
		expect(response.headers.get('location')).toContain('/?login=required');
	});

	it.each([
		['5xx', () => new Response(null, { status: 500 })],
		[
			'없음 (네트워크 오류)',
			() => {
				throw new TypeError('fetch failed');
			},
		],
	])('갱신 응답이 %s일 때는 홈으로 보내지 않고 로그인 표시도 지우지 않는다 (#340)', async (_, respond) => {
		stubRefresh(respond);
		const response = await middleware(expiredRequest('/mypage'));
		expect(response.headers.get('location')).toBeNull();
		expect(clearsHint(response)).toBe(false);
	});
});

describe('middleware: /api 프록시에 접속자 IP 붙이기 (#343)', () => {
	/** NextResponse.next({ request: { headers } })가 넘기는 요청 머리글 (Next가 x-middleware-request-* 로 싣는다) */
	const forwarded = (response: Response, name: string) => response.headers.get(`x-middleware-request-${name}`);
	const apiRequest = (headers: Record<string, string>) =>
		new NextRequest('https://newpick.test/api/newsletters?limit=10', { headers });

	afterEach(() => vi.unstubAllEnvs());

	it('PROXY_SECRET이 있으면 Vercel의 x-real-ip와 비밀 값을 붙이고, 토큰 갱신은 하지 않는다', async () => {
		vi.stubEnv('PROXY_SECRET', 'proxy-secret');
		const fetchSpy = vi.fn();
		vi.stubGlobal('fetch', fetchSpy);
		const response = await middleware(apiRequest({ 'x-real-ip': '203.0.113.7', cookie: `${COOKIES.refresh}=r1` }));
		expect(forwarded(response, PROXY_HEADERS.clientIp)).toBe('203.0.113.7');
		expect(forwarded(response, PROXY_HEADERS.secret)).toBe('proxy-secret');
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('x-real-ip가 없으면 x-forwarded-for의 첫 값', async () => {
		vi.stubEnv('PROXY_SECRET', 'proxy-secret');
		const response = await middleware(apiRequest({ 'x-forwarded-for': '203.0.113.8, 10.0.0.1' }));
		expect(forwarded(response, PROXY_HEADERS.clientIp)).toBe('203.0.113.8');
	});

	it('접속자가 꾸며 보낸 같은 이름의 머리글은 지운다 (PROXY_SECRET이 없을 때도)', async () => {
		vi.stubEnv('PROXY_SECRET', '');
		const response = await middleware(
			apiRequest({
				'x-real-ip': '203.0.113.7',
				[PROXY_HEADERS.secret]: 'guess',
				[PROXY_HEADERS.clientIp]: '1.1.1.1',
			}),
		);
		expect(forwarded(response, PROXY_HEADERS.secret)).toBeNull();
		expect(forwarded(response, PROXY_HEADERS.clientIp)).toBeNull();
		expect(response.headers.get('x-middleware-override-headers')).not.toContain(PROXY_HEADERS.secret);
	});

	it('/api가 아닌 화면 요청에는 붙이지 않는다', async () => {
		vi.stubEnv('PROXY_SECRET', 'proxy-secret');
		const response = await middleware(
			new NextRequest('https://newpick.test/apis', { headers: { 'x-real-ip': '203.0.113.7' } }),
		);
		expect(forwarded(response, PROXY_HEADERS.clientIp)).toBeNull();
	});
});
