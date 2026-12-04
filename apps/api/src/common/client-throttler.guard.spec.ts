import { PROXY_HEADERS } from '@newpick/shared';
import { clientKey } from './client-throttler.guard';

describe('요청 횟수 제한을 누가 보냈는지로 센다', () => {
	const req = (headers: Record<string, string | string[]> = {}, user?: unknown) =>
		({ headers, ip: '172.18.0.5', user }) as never;

	it('로그인한 요청은 사용자 id로 (터널 IP 하나로 모두가 묶이지 않게)', () => {
		expect(clientKey(req({ 'cf-connecting-ip': '203.0.113.7' }, { id: 12 }))).toBe('user:12');
	});

	it('로그인하지 않은 요청은 Cloudflare가 넣은 접속자 IP로', () => {
		expect(clientKey(req({ 'cf-connecting-ip': ' 203.0.113.7 ' }))).toBe('ip:203.0.113.7');
		expect(clientKey(req({ 'cf-connecting-ip': ['198.51.100.2'] }))).toBe('ip:198.51.100.2');
	});

	it('다른 사람은 다른 열쇠 (예전에는 모두 터널 컨테이너 IP 하나)', () => {
		const a = clientKey(req({ 'cf-connecting-ip': '203.0.113.7' }));
		const b = clientKey(req({ 'cf-connecting-ip': '203.0.113.8' }));
		expect(a).not.toBe(b);
	});

	it('Cloudflare 머리글이 없으면(로컬) req.ip', () => {
		expect(clientKey(req())).toBe('ip:172.18.0.5');
	});

	it('X-Forwarded-For는 믿지 않는다 (접속자가 마음대로 넣을 수 있어서)', () => {
		expect(clientKey(req({ 'x-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '203.0.113.7' }))).toBe('ip:203.0.113.7');
		expect(clientKey(req({ 'x-forwarded-for': '1.1.1.1' }))).toBe('ip:172.18.0.5');
	});
});

describe('웹 /api 프록시를 거친 요청 (#343)', () => {
	const VERCEL = '76.76.21.9';
	const req = (headers: Record<string, string>, user?: unknown) =>
		({ headers: { 'cf-connecting-ip': VERCEL, ...headers }, ip: '172.18.0.5', user }) as never;
	const proxied = (secret: string, clientIp = '203.0.113.7') => ({
		[PROXY_HEADERS.secret]: secret,
		[PROXY_HEADERS.clientIp]: clientIp,
	});

	afterEach(() => {
		delete process.env.PROXY_SECRET;
	});

	it('비밀 값이 맞으면 프록시가 알려 준 접속자 IP로 (Vercel IP가 아니라)', () => {
		process.env.PROXY_SECRET = 'proxy-secret';
		expect(clientKey(req(proxied('proxy-secret')))).toBe('ip:203.0.113.7');
		expect(clientKey(req(proxied('proxy-secret', '203.0.113.8')))).toBe('ip:203.0.113.8');
	});

	it('비밀 값이 다르거나 · 없거나 · 길이가 다르면 지금처럼 CF-Connecting-IP로 (api 주소로 바로 보내며 꾸며도 안 통함)', () => {
		process.env.PROXY_SECRET = 'proxy-secret';
		expect(clientKey(req(proxied('proxy-secreT')))).toBe(`ip:${VERCEL}`);
		expect(clientKey(req(proxied('x')))).toBe(`ip:${VERCEL}`);
		expect(clientKey(req({ [PROXY_HEADERS.clientIp]: '203.0.113.7' }))).toBe(`ip:${VERCEL}`);
	});

	it('api에 PROXY_SECRET이 없으면 머리글을 보지 않는다 (빈 비밀 값끼리 맞는 것으로 치지 않게)', () => {
		expect(clientKey(req(proxied('')))).toBe(`ip:${VERCEL}`);
		expect(clientKey(req(proxied('anything')))).toBe(`ip:${VERCEL}`);
	});

	it('비밀 값은 맞는데 접속자 IP가 비었으면 CF-Connecting-IP로', () => {
		process.env.PROXY_SECRET = 'proxy-secret';
		expect(clientKey(req(proxied('proxy-secret', ' ')))).toBe(`ip:${VERCEL}`);
	});

	it('로그인한 요청은 프록시를 거쳐도 사용자 id로', () => {
		process.env.PROXY_SECRET = 'proxy-secret';
		expect(clientKey(req(proxied('proxy-secret'), { id: 12 }))).toBe('user:12');
	});
});
