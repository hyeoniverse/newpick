import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';

/**
 * 모든 응답에 붙이는 보안 헤더 (docs/security.md "8. 브라우저 보호").
 * - Cross-Origin-Opener-Policy: iframe 안에서 로그인 팝업만 허용
 * - X-Content-Type-Options: nosniff — 브라우저가 응답 종류(JSON · 사진)를 짐작해 다르게 읽지 않게
 * - Referrer-Policy: 다른 사이트로 갈 때는 주소의 경로 · 값 없이 출처만 (웹과 같게)
 */
@Injectable()
export class CoopMiddleware implements NestMiddleware {
	use(req: Request, res: Response, next: NextFunction) {
		res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
		res.setHeader('X-Content-Type-Options', 'nosniff');
		res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
		next();
	}
}
