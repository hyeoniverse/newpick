import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';

/**
 * 요청마다 한 줄: 방법 · 경로 · 상태 · 걸린 시간만 남긴다.
 * 느린 요청을 찾는 데는 이것으로 충분하다 (docs/performance.md "api 응답 시간"). 요청 본문 · 주소 뒤 값(query) · 경로 값(params) ·
 * 브라우저 정보는 남기지 않는다: 로그가 커지고, 사용자가 보낸 내용을 서버 로그에 쌓을 까닭이 없다.
 * 경로(req.path)에는 주소 뒤 값이 들어 있지 않다
 */
@Injectable()
export class ConfigLoggerMiddleware implements NestMiddleware {
	private readonly logger = new Logger('ConfigModule');

	use(req: Request, res: Response, next: NextFunction) {
		const start = Date.now();
		res.on('finish', () => {
			this.logger.log({
				method: req.method,
				path: req.path,
				status: res.statusCode,
				duration: Date.now() - start,
			});
		});

		next();
	}
}
