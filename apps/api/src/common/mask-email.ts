/**
 * 가린 메일 주소: 앞 두 글자만 남긴다 (hy***@gmail.com).
 * 확인 화면(수신 거부 · 속보만 받지 않기)과 로그에 쓴다: 로그에는 누구인지 알 만큼만, 주소 그대로는 남기지 않는다
 */
export function maskEmail(email: string) {
	const [name, domain] = email.split('@');
	if (!domain) return '***';
	return `${name.slice(0, 2)}${'*'.repeat(Math.max(3, name.length - 2))}@${domain}`;
}
