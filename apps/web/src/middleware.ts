import { NextRequest, NextResponse } from 'next/server';
import { PROXY_HEADERS } from '@newpick/shared';
import { BACK_URL, proxySecret } from '@/constants/api';
import { isProtectedPath } from '@/constants/routes';
import { COOKIES } from '@/constants/storage';

/**
 * 페이지를 렌더링하기 전에 인증 상태를 맞춥니다.
 * 1. access token 쿠키가 만료돼 없고 refresh token이 있으면 백엔드에서 새 토큰을 받아
 *    브라우저에 쿠키를 내려주고, 이번 요청에도 바로 반영합니다. (서버 컴포넌트는 쿠키를 쓸 수 없으므로 여기서 처리)
 * 2. 로그인이 필요한 경로인데 토큰이 없으면 홈으로 보냅니다.
 * 3. 로그인 표시 쿠키를 토큰 상태에 맞춥니다. 갱신에 실패하면 지우고,
 *    토큰은 있는데 표시 쿠키가 없으면(이 쿠키가 생기기 전에 로그인한 경우) 채웁니다.
 * 4. api에 닿지 못했거나(시간 초과 · 네트워크) 5xx면 로그인이 끝났는지 알 수 없으므로 아무것도 지우지 않고 그대로
 *    보낸다 (#340: 예전에는 잠깐의 장애에도 표시 쿠키를 지우고 홈으로 보내 로그아웃된 것처럼 보였다).
 *    화면은 브라우저에서 다시 토큰을 갱신해 그린다
 */
export async function middleware(request: NextRequest) {
	if (isApiProxy(request.nextUrl.pathname)) return withClientIp(request);

	const hasAccess = request.cookies.has(COOKIES.access);
	const refreshToken = request.cookies.get(COOKIES.refresh)?.value;

	let response: NextResponse | null = null;
	let authenticated = hasAccess;
	// 갱신 실패 응답의 Set-Cookie (api가 표시 쿠키를 자신의 쿠키 옵션으로 지웁니다)
	let failedSetCookies: string[] = [];

	if (!hasAccess && refreshToken) {
		const result = await refreshSession(request, refreshToken);
		if (result.ok === 'unknown') return NextResponse.next();
		if (result.ok) response = result.response;
		else failedSetCookies = result.setCookies;
		authenticated = result.ok;
	}

	const clearHint = !authenticated && request.cookies.has(COOKIES.sessionHint);

	const { pathname } = request.nextUrl;
	const isProtected = isProtectedPath(pathname);
	if (isProtected && !authenticated) {
		const url = request.nextUrl.clone();
		url.pathname = '/';
		url.search = '?login=required';
		return withClearedHint(NextResponse.redirect(url), clearHint, failedSetCookies);
	}

	if (hasAccess && !request.cookies.has(COOKIES.sessionHint)) {
		response ??= NextResponse.next();
		response.cookies.set(COOKIES.sessionHint, '1', { path: '/', secure: true, sameSite: 'lax' });
	}

	return response ?? withClearedHint(NextResponse.next(), clearHint, failedSetCookies);
}

const isApiProxy = (pathname: string) => pathname === '/api' || pathname.startsWith('/api/');

/**
 * /api 프록시(next.config rewrites)로 api에 넘어가는 요청에 접속자 IP와 비밀 값을 붙인다 (#343).
 * 브라우저 요청은 이 웹 서버가 대신 보내 api가 보는 IP가 Vercel의 것이라, 이것이 없으면 로그인하지 않은 요청의
 * 요청 수 제한이 접속자별로 걸리지 않는다. api는 PROXY_SECRET이 맞을 때만 이 IP를 믿는다.
 * - 접속자 IP는 Vercel이 넣는 x-real-ip (Vercel이 덮어써 접속자가 꾸밀 수 없다). 없으면 x-forwarded-for의 첫 값
 * - 접속자가 같은 이름의 머리글을 보내도 먼저 지운다. PROXY_SECRET이 없으면(로컬) 지우기만 한다
 */
function withClientIp(request: NextRequest) {
	const headers = new Headers(request.headers);
	headers.delete(PROXY_HEADERS.secret);
	headers.delete(PROXY_HEADERS.clientIp);
	const secret = proxySecret();
	const clientIp =
		request.headers.get('x-real-ip')?.trim() || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
	if (secret && clientIp) {
		headers.set(PROXY_HEADERS.secret, secret);
		headers.set(PROXY_HEADERS.clientIp, clientIp);
	}
	return NextResponse.next({ request: { headers } });
}

function withClearedHint(response: NextResponse, clearHint: boolean, setCookies: string[]) {
	if (!clearHint) return response;
	if (setCookies.some((cookie) => cookie.startsWith(`${COOKIES.sessionHint}=`))) {
		setCookies.forEach((cookie) => response.headers.append('Set-Cookie', cookie));
	} else {
		// api에 닿지 못했거나 refresh token이 아예 없는 경우
		response.cookies.delete(COOKIES.sessionHint);
	}
	return response;
}

/** api가 토큰 갱신을 기다리는 최대 시간 */
const REFRESH_TIMEOUT_MS = 3000;

type RefreshResult =
	| { ok: true; response: NextResponse }
	| { ok: false; setCookies: string[] }
	/** api에 닿지 못함 · 5xx: 로그인이 끝났는지 모름 */
	| { ok: 'unknown' };

async function refreshSession(request: NextRequest, refreshToken: string): Promise<RefreshResult> {
	try {
		const result = await fetch(`${BACK_URL}/auth/refresh`, {
			// 로그인한 기기 목록이 웹 서버가 아니라 사용자 브라우저를 보이게
			headers: { Cookie: `${COOKIES.refresh}=${refreshToken}`, 'User-Agent': request.headers.get('user-agent') ?? '' },
			cache: 'no-store',
			signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
		});
		if (result.status >= 500) return { ok: 'unknown' };
		const setCookies = result.headers.getSetCookie();
		if (!result.ok) return { ok: false, setCookies };

		const accessToken = setCookies
			.map((cookie) => cookie.match(new RegExp(`^${COOKIES.access}=([^;]+)`))?.[1])
			.find(Boolean);
		if (!accessToken) return { ok: false, setCookies: [] };

		// 이번 요청을 처리하는 서버 컴포넌트도 새 토큰을 보도록 요청 쿠키를 바꿉니다.
		request.cookies.set(COOKIES.access, accessToken);
		const response = NextResponse.next({ request: { headers: request.headers } });
		setCookies.forEach((cookie) => response.headers.append('Set-Cookie', cookie));
		return { ok: true, response };
	} catch {
		return { ok: 'unknown' };
	}
}

export const config = {
	// Next 내부 파일, 정적 파일은 제외. /api는 프록시 머리글만 붙인다 (withClientIp)
	matcher: [
		'/((?!_next/static|_next/image|favicon|icons|img|fonts|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|ttf|js|css)$).*)',
	],
};
