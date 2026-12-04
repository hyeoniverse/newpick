import { maskEmail } from './mask-email';

describe('가린 메일 주소', () => {
	it('앞 두 글자만 남기고 가린다 (짧아도 별 세 개), 주소 모양이 아니면 모두 가린다', () => {
		expect(maskEmail('reader.name@example.com')).toBe('re*********@example.com');
		expect(maskEmail('ab@x.com')).toBe('ab***@x.com');
		expect(maskEmail('not-an-email')).toBe('***');
	});
});
