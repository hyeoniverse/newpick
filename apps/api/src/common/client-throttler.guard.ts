import { timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { PROXY_HEADERS } from '@newpick/shared';
import type { Request } from 'express';
import { env } from 'src/config/env';

/**
 * 요청 횟수 제한을 '누가' 보냈는지로 센다 (기본 ThrottlerGuard는 req.ip).
 * api는 Cloudflare Tunnel 뒤에 있어 req.ip가 늘 터널(cloudflared) 컨테이너 하나라, 기본값이면 'IP당' 제한이
 * 사실상 '모든 사용자 합쳐서'였다: 한 사람이 많이 보내면 모두가 막히고, 인증 코드 '1분 5회'도 전체가 나눠 썼다.
 * - 로그인한 요청: 사용자 id (JwtAuthGuard가 먼저 돌아 req.user를 채운다. app.module의 가드 순서)
 * - 웹의 /api 프록시를 거친 요청: 프록시가 알려 준 접속자 IP. 브라우저 요청은 Vercel 서버가 대신 보내
 *   CF-Connecting-IP가 Vercel의 IP라서다. 비밀 값(PROXY_SECRET)이 맞을 때만 믿는다 (api 주소로 바로 보내며
 *   머리글을 꾸며도 통하지 않게)
 * - 그 밖: Cloudflare가 넣는 CF-Connecting-IP. 운영 서버는 인바운드 포트가 없어 모든 요청이 Cloudflare를 거치고,
 *   Cloudflare는 이 머리글을 덮어써 접속자가 꾸밀 수 없다. 없으면(로컬) req.ip
 */
@Injectable()
export class ClientThrottlerGuard extends ThrottlerGuard {
	protected getTracker(req: Record<string, unknown>): Promise<string> {
		return Promise.resolve(clientKey(req as unknown as Request));
	}
}

/** 요청을 보낸 쪽을 가르는 열쇠: 'user:12' 또는 'ip:1.2.3.4' */
export function clientKey(req: Pick<Request, 'headers' | 'ip'> & { user?: unknown }): string {
	const userId = (req.user as { id?: unknown } | undefined)?.id;
	if (typeof userId === 'number') return `user:${userId}`;
	const ip = proxiedClientIp(req) ?? header(req, 'cf-connecting-ip') ?? req.ip ?? 'unknown';
	return `ip:${ip}`;
}

/** 웹 프록시가 비밀 값과 함께 알려 준 접속자 IP. 비밀 값이 없거나 · 다르거나 · IP가 비었으면 undefined */
function proxiedClientIp(req: Pick<Request, 'headers'>): string | undefined {
	const secret = env.proxySecret;
	if (!secret || !sameSecret(secret, header(req, PROXY_HEADERS.secret))) return undefined;
	return header(req, PROXY_HEADERS.clientIp);
}

function header(req: Pick<Request, 'headers'>, name: string): string | undefined {
	const value = req.headers[name];
	return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}

/** 길이가 다르면 timingSafeEqual이 던지므로 먼저 본다 */
function sameSecret(expected: string, provided: string | undefined): boolean {
	if (!provided) return false;
	const a = Buffer.from(expected);
	const b = Buffer.from(provided);
	return a.length === b.length && timingSafeEqual(a, b);
}
