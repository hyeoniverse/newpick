const KST = 'Asia/Seoul';

/** '11월 24일 오후 3:12' (KST): 지난 속보 화면 */
export const kstDateTime = (iso: string) =>
	new Intl.DateTimeFormat('ko-KR', {
		timeZone: KST,
		month: 'long',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
	}).format(new Date(iso));

/** '오후 3:12' (KST): 날짜 제목 아래의 속보 */
export const kstTime = (iso: string) =>
	new Intl.DateTimeFormat('ko-KR', { timeZone: KST, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/** '2026-12-03' (KST): 같은 날인지 견주는 열쇠 */
export const kstDayKey = (iso: string) =>
	new Intl.DateTimeFormat('en-CA', { timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
		new Date(iso),
	);

/** '12월 3일 수요일' (KST): 지난 속보의 날짜 제목 */
export const kstDayLabel = (iso: string) =>
	new Intl.DateTimeFormat('ko-KR', { timeZone: KST, month: 'long', day: 'numeric', weekday: 'long' }).format(
		new Date(iso),
	);
