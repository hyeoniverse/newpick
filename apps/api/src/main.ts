import './instruments';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import cookieParser from 'cookie-parser'; // 쿠키파서 추가(리프레시토큰용)
import { Logger, ValidationPipe } from '@nestjs/common';
import { env } from 'src/config/env';

async function bootstrap() {
	const app = await NestFactory.create<NestExpressApplication>(AppModule);
	// 응답에 서버 종류(X-Powered-By: Express)를 알리지 않는다 (나머지 보안 헤더는 middleware/coop.middleware.ts)
	app.disable('x-powered-by');
	// 환경 변수 및 기본값 (config/env.ts)
	const frontendUrl = env.frontendUrl;
	const port = env.port;

	// 쿠키 파서 미들웨어 적용
	app.use(cookieParser());

	// CORS 설정
	app.enableCors({
		origin: frontendUrl,
		methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
		allowedHeaders: ['Content-Type', 'Authorization', 'Cookie'],
		exposedHeaders: ['Set-Cookie'],
		credentials: true,
	});

	app.useGlobalPipes(
		new ValidationPipe({
			transform: true,
			whitelist: true,
			forbidNonWhitelisted: true,
			transformOptions: {
				enableImplicitConversion: true,
			},
		}),
	);

	// 서버 실행
	await app.listen(port, '0.0.0.0'); // 0.0.0.0으로 외부 네트워크 수신 허용
	new Logger('Bootstrap').log(`서버 작동 on http://0.0.0.0:${port}`);
}
// 시작에 실패하면 프로세스를 종료해, 포트를 열지 못한 채 살아 있는 상태가 되지 않게 합니다.
bootstrap().catch((error) => {
	console.error('서버 시작 실패:', error);
	process.exit(1);
});
