import { RequestMethod } from '@nestjs/common';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC_KEY } from '../decorators/auth.decorators';
import { AdminGuard } from '../guards/admin.guard';

export type Policy = 'public' | 'auth' | 'admin' | 'public+admin';

/** 컨트롤러의 라우트별 접근 정책을 데코레이터 메타데이터에서 읽어 냅니다. */
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export function readRoutePolicies(controllers: Function[]) {
	const result: Record<string, Policy> = {};
	for (const controller of controllers) {
		const base = normalize(Reflect.getMetadata(PATH_METADATA, controller));
		const classPublic = Reflect.getMetadata(IS_PUBLIC_KEY, controller);
		const classGuards = Reflect.getMetadata(GUARDS_METADATA, controller) ?? [];

		const proto = controller.prototype;
		for (const name of Object.getOwnPropertyNames(proto)) {
			const handler = proto[name];
			if (typeof handler !== 'function') continue;
			const path = Reflect.getMetadata(PATH_METADATA, handler);
			if (path === undefined || name === 'constructor') continue;

			const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler)];
			const guards = [...classGuards, ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? [])];
			const isPublic = Reflect.getMetadata(IS_PUBLIC_KEY, handler) ?? classPublic;
			const isAdmin = guards.includes(AdminGuard);

			const key = `${method} ${[base, normalize(path)].filter(Boolean).join('/') || '/'}`;
			result[key] = isPublic && isAdmin ? 'public+admin' : isPublic ? 'public' : isAdmin ? 'admin' : 'auth';
		}
	}
	return result;
}

function normalize(path: string | undefined) {
	return (path ?? '').replace(/^\/+|\/+$/g, '');
}

/**
 * src 아래에서 @Controller가 붙은 클래스를 모두 모은다.
 * 손으로 적은 목록은 새 컨트롤러를 빠뜨려도 검사를 지나가, 파일에서 그대로 찾는다.
 * AppModule을 가져오지 않는다: ConfigModule.forRoot가 가져오는 순간 환경 변수를 검사해, .env가 없는 CI에서 멈춘다
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export function collectControllers(srcDir: string): Function[] {
	const files = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
		.filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts') && !file.includes('__tests__'))
		.map((file) => join(srcDir, file))
		.filter((file) => readFileSync(file, 'utf8').includes('@Controller('));
	// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
	const found = new Set<Function>();
	for (const file of files) {
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		for (const value of Object.values(require(file) as Record<string, unknown>)) {
			if (typeof value === 'function' && Reflect.getMetadata(PATH_METADATA, value) !== undefined) found.add(value);
		}
	}
	return [...found];
}
