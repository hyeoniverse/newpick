import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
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
 * 모듈과 그 모듈이 가져오는 모듈들의 컨트롤러를 모두 모은다 (AppModule에서 시작).
 * 손으로 적은 목록은 새 컨트롤러를 빠뜨려도 검사를 지나가, 등록된 것을 그대로 읽는다.
 * 동적 모듈({ module, controllers })과 forwardRef도 따라간다
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export function collectControllers(root: unknown): Function[] {
	// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
	const found = new Set<Function>();
	const seen = new Set<unknown>();
	const visit = (entry: unknown) => {
		if (!entry) return;
		const ref = entry as { forwardRef?: () => unknown; module?: unknown; controllers?: unknown[]; imports?: unknown[] };
		if (typeof ref.forwardRef === 'function') return visit(ref.forwardRef());
		if (seen.has(entry)) return;
		seen.add(entry);
		// 동적 모듈: 객체에 적힌 것 + 바탕 모듈 클래스의 것
		if (typeof entry === 'object') {
			(ref.controllers ?? []).forEach((c) => found.add(c as Function)); // eslint-disable-line @typescript-eslint/no-unsafe-function-type
			(ref.imports ?? []).forEach(visit);
			return visit(ref.module);
		}
		(Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, entry as object) ?? []).forEach((c: Function) => found.add(c)); // eslint-disable-line @typescript-eslint/no-unsafe-function-type
		(Reflect.getMetadata(MODULE_METADATA.IMPORTS, entry as object) ?? []).forEach(visit);
	};
	visit(root);
	return [...found];
}
