import { describe, expect, it } from 'vitest';
import { isHomePath } from '@/constants/routes';

describe('isHomePath', () => {
	it("홈은 '/'와, Next가 홈을 다시 만들 때 서버에서 주는 '/index' (#342)", () => {
		expect(isHomePath('/')).toBe(true);
		expect(isHomePath('/index')).toBe(true);
	});

	it('다른 화면은 홈이 아니다', () => {
		expect(isHomePath('/articles')).toBe(false);
		expect(isHomePath('/index/x')).toBe(false);
		expect(isHomePath('/about')).toBe(false);
	});
});
