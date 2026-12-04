import type { JobEndpoint } from '@newpick/shared';
/** 백엔드 주소. 서버(SSR, middleware, next.config rewrites)에서만 사용합니다. */
export const BACK_URL = process.env.API_URL || 'http://localhost:3001';

/** /api 프록시가 api에 접속자 IP를 알릴 때 붙이는 비밀 값 (middleware). 서버에서만, 읽을 때마다 지금 값 */
export const proxySecret = () => process.env.PROXY_SECRET || undefined;

/**
 * 사진 줄이기 주소 (api GET /images, utils/imageLoader.ts). 브라우저가 api에서 바로 받는다.
 * next.config가 빌드할 때 API_URL을 넣어 준다 (Vercel 환경 변수를 따로 두지 않게)
 */
export const IMAGE_URL = process.env.NEXT_PUBLIC_IMAGE_URL || 'http://localhost:3001';

/**
 * 브라우저는 /api(Next rewrites 프록시)를 거쳐 백엔드에 요청합니다.
 * 같은 도메인으로 요청하므로 인증 쿠키가 프론트 도메인에 저장되고, 별도 CORS·쿠키 도메인 설정이 필요 없습니다.
 */
const API_URL = typeof window === 'undefined' ? BACK_URL : '/api';

export const API_ENDPOINTS = {
	AUTH: {
		LOGIN: () => `${API_URL}/auth/google`,
		LOGOUT: () => `${API_URL}/auth/logout`,
		/** 다른 Google 계정으로 바꾸기 (로그인 연결 · 이메일 함께) */
		GOOGLE_LINK: () => `${API_URL}/auth/google/link`,
		REFRESH: () => `${API_URL}/auth/refresh`,
		/** 로그인한 기기: 목록 · 하나 로그아웃 · 이 기기만 남기기 */
		SESSIONS: () => `${API_URL}/auth/sessions`,
		SESSION: (id: number) => `${API_URL}/auth/sessions/${id}`,
		LOGOUT_OTHERS: () => `${API_URL}/auth/sessions/logout-others`,
	},
	ADMIN: {
		/** 사이트 캐시 비우기 (#73) */
		SITE_CACHE_REFRESH: () => `${API_URL}/admin/site-cache/refresh`,
		/** CMS (#31): 사용자 · 구독자 · 관심사 현황 · 뉴스레터 고치기 */
		USERS: (query: string) => `${API_URL}/admin/users${query ? `?${query}` : ''}`,
		USER: (id: number) => `${API_URL}/admin/users/${id}`,
		SUBSCRIBERS: (query: string) => `${API_URL}/admin/subscribers${query ? `?${query}` : ''}`,
		CATEGORIES: () => `${API_URL}/admin/categories`,
		NEWSLETTER: (id: number) => `${API_URL}/newsletters/${id}`,
		NEWSLETTER_RESET_VIEWS: (id: number) => `${API_URL}/newsletters/reset-viewcount/${id}`,
		/** 태그 정돈 (#20): 규칙 목록 · 합치기 · 지우기 · 규칙 지우기 */
		TAG_RULES: () => `${API_URL}/admin/tags/rules`,
		TAG_RULE: (id: number) => `${API_URL}/admin/tags/rules/${id}`,
		TAG_MERGE: () => `${API_URL}/admin/tags/merge`,
		TAG_REMOVE: () => `${API_URL}/admin/tags/remove`,
		/** 속보: 목록 · 보내지 않기 · 지금 바로 보내기 · 자동 발송 켜기 · 끄기 */
		BREAKING: () => `${API_URL}/admin/breaking`,
		BREAKING_DECIDE: (id: number, decision: 'cancel' | 'send') => `${API_URL}/admin/breaking/${id}/${decision}`,
		BREAKING_AUTO: () => `${API_URL}/admin/breaking/auto`,
		/** 관리자 대시보드: 스케줄러 · 수집 · 발행 · AI 요약 기록 · 발송 (#21) */
		DASHBOARD: () => `${API_URL}/scheduler/dashboard`,
		/** 상세 목록 (기간 · 쪽 등 쿼리스트링을 붙여 부른다) */
		LIST: (kind: 'newsletters' | 'mails' | 'ai-logs' | 'job-runs' | 'articles', query: string) =>
			`${API_URL}/scheduler/dashboard/${kind}?${query}`,
		/** 통계 (#122): 구독자 · AI 비용 · 발송 (쿼리 from · to) */
		STATS: (kind: 'subscribers' | 'cost' | 'delivery' | 'traffic' | 'page' | 'taste', query: string) =>
			`${API_URL}/scheduler/stats/${kind}?${query}`,
		/** 예약 작업 시간 (GET 보기 · PUT 바꾸기) */
		SCHEDULE: () => `${API_URL}/scheduler/schedule`,
		/** 그날 메일을 받은 사람 */
		MAIL_RECIPIENTS: (date: string) => `${API_URL}/scheduler/dashboard/mail?date=${date}`,
		/** 스케줄러 켜기 · 끄기 (본문 { enable }) */
		TOGGLE: (job: JobEndpoint) => `${API_URL}/scheduler/toggle/${job}`,
		/** 지금 실행 (응답은 바로 오고 작업은 서버에서 계속) */
		RUN_NOW: (job: JobEndpoint) => `${API_URL}/scheduler/manual/${job}`,
	},
	MY: {
		PROFILE: () => `${API_URL}/mypage/profile`,
		/** 태그 팔로우 (#123): 목록 (GET) · 팔로우 (POST { tag }) · 끊기 (DELETE 태그) */
		TAG_FOLLOWS: () => `${API_URL}/mypage/tag-follows`,
		TAG_FOLLOW: (tag: string) => `${API_URL}/mypage/tag-follows/${encodeURIComponent(tag)}`,
		/** 맞춤 메일 켜짐 여부 (GET) · 켜기 · 끄기 (PUT { enabled }) */
		PERSONAL_MAIL: () => `${API_URL}/mypage/personal-mail`,
		/** 속보 메일 설정 (GET) · 바꾸기 (PUT { enabled?, night? }) */
		BREAKING_MAIL: () => `${API_URL}/mypage/breaking-mail`,
		BOOKMARKS: () => `${API_URL}/mypage/bookmarks`,
		/** 내가 실제로 받은 메일 (보낸 시각별 한 통씩) */
		MAILS: (offset: number, limit: number, filters = '') =>
			`${API_URL}/mypage/mails?offset=${offset}&limit=${limit}${filters ? `&${filters}` : ''}`,
		/** 받은 메일 한 통을 받은 그대로 (sentAt: 목록의 값 그대로) */
		MAIL: (sentAt: string) => `${API_URL}/mypage/mails/view?sentAt=${encodeURIComponent(sentAt)}`,
		/** 회원 탈퇴 (#65) */
		ACCOUNT: () => `${API_URL}/mypage/account`,
		/** 후속 지켜보기: 목록 · 안 본 수 · 봤음 · 이 뉴스레터에서 지켜보는 소식 · 시작 · 끄기 */
		FOLLOWS: () => `${API_URL}/mypage/follows`,
		FOLLOWS_UNSEEN: () => `${API_URL}/mypage/follows/unseen`,
		FOLLOWS_SEEN: () => `${API_URL}/mypage/follows/seen`,
		FOLLOWS_OF: (newsletterId: number) => `${API_URL}/mypage/follows/newsletter/${newsletterId}`,
		FOLLOW_UPDATES_IN: (newsletterId: number) => `${API_URL}/mypage/follows/newsletter/${newsletterId}/updates`,
		FOLLOW: (id: number) => `${API_URL}/mypage/follows/${id}`,
		FOLLOW_KEEP: (id: number) => `${API_URL}/mypage/follows/${id}/keep`,
		/** 이메일 바꾸기: 새 주소로 인증 코드 → 코드 확인 */
		EMAIL_CODE: () => `${API_URL}/mypage/email/code`,
		EMAIL_VERIFY: () => `${API_URL}/mypage/email/verify`,
		/** 스크랩 · 메모 (#123). newsletterId를 주면 그 뉴스레터 것만 */
		/** 마이페이지 스크랩 · 북마크 한 쪽 (query: offset · limit · folder · filter / categoryId · sort) */
		HIGHLIGHTS_PAGE: (query: string) => `${API_URL}/mypage/highlights/page?${query}`,
		BOOKMARKS_PAGE: (query: string) => `${API_URL}/mypage/bookmarks/page?${query}`,
		HIGHLIGHTS: (newsletterId?: number) =>
			`${API_URL}/mypage/highlights${newsletterId ? `?newsletterId=${newsletterId}` : ''}`,
		HIGHLIGHT: (id: number) => `${API_URL}/mypage/highlights/${id}`,
		/** 선택한 스크랩 한꺼번에: 폴더로 옮기기 · 중요 표시 · 중요 해제 (POST { ids, action, folderId? }) */
		HIGHLIGHTS_BULK: () => `${API_URL}/mypage/highlights/bulk`,
		/** 폴더: 스크랩 · 북마크 · 받은 메일 공통 (GET 목록 · POST 만들기) */
		FOLDERS: () => `${API_URL}/mypage/folders`,
		/** 폴더 하나 (PATCH 이름 바꾸기 · DELETE 지우기) */
		FOLDER: (id: number, query = '') => `${API_URL}/mypage/folders/${id}${query ? `?${query}` : ''}`,
		/** 받은 메일 한 통 표시: 중요 · 폴더 (PATCH { sentAt, starred?, folderId? }) */
		MAIL_MARK: () => `${API_URL}/mypage/mails/mark`,
		/** 북마크 폴더 옮기기 (POST { newsletterIds, folderId }) */
		BOOKMARKS_MOVE: () => `${API_URL}/mypage/bookmarks/move`,
		/** 선택한 스크랩 지우기 (POST { ids }) */
		HIGHLIGHTS_DELETE: () => `${API_URL}/mypage/highlights/delete`,
		/** 내 취향 점수 (#123 2단계): 북마크 · 스크랩 · 메모로 모은 태그 · 관심사 */
		TASTE: () => `${API_URL}/mypage/taste`,
	},
	SUBSCRIBERS: {
		STATUS: () => `${API_URL}/subscribers/status`,
		INTERESTS: () => `${API_URL}/mypage/interests`,
		START: () => `${API_URL}/subscribers/start`,
		PAUSE: () => `${API_URL}/subscribers/pause`,
		CANCEL: () => `${API_URL}/subscribers/cancel`,
		/** 메일의 원클릭 수신 거부 (#18). 로그인 없이 토큰으로 */
		UNSUBSCRIBE: (token: string) => `${API_URL}/subscribers/unsubscribe?token=${encodeURIComponent(token)}`,
	},
	/** 서비스 문의처 (구독 메일 발송 주소) */
	CONTACT: () => `${API_URL}/contact`,
	EDITION: {
		/** 고른 분야로 엮은 구독 메일 미리보기 (#55). 생성 없음 */
		PREVIEW: (categoryIds: number[]) => `${API_URL}/edition/preview?categories=${categoryIds.join(',')}`,
		/** 홈 '오늘' 묶음: 3줄 · 트렌드 · 흐름 · 뜨는 태그 · 많이 읽은 · 많이 스크랩한 (AI 호출 없음) */
		TODAY: `${API_URL}/edition/today`,
	},
	NEWSLETTER: {
		BASE: `${API_URL}/newsletters`,
		/** 홈 속보 띠: 나간 속보 가운데 가장 최근 것 (없으면 null). 누구나 */
		BREAKING_LATEST: `${API_URL}/breaking/latest`,
		/** 지난 속보: 나간 속보 목록 · 하나 (누구나) */
		BREAKING_ARCHIVE: `${API_URL}/breaking`,
		/** 홈 실시간 뉴스: 최근 사건과 수집 과정 (누구나) */
		PIPELINE_LIVE: `${API_URL}/pipeline/live`,
		BREAKING_ITEM: (id: number | string) => `${API_URL}/breaking/${id}`,
		/** 메일의 '속보만 받지 않기' (로그인 없이 token으로): GET 대상 확인 · POST 끄기 */
		BREAKING_OFF: (token: string) => `${API_URL}/breaking/off?token=${encodeURIComponent(token)}`,
		/** 뉴스레터 발행 시각 (매일 AI 요약을 시작하는 시각, KST). 누구나 */
		PUBLISH_TIME: `${API_URL}/schedule/publish-time`,
		VIEW_COUNT: (newsletterId: number) => `${API_URL}/newsletters/viewcount/${newsletterId}`,
		LIST: (limit: number, offset: number, popular?: boolean) =>
			popular
				? `${API_URL}/newsletters?limit=${limit}&offset=${offset}&popular=${popular}`
				: `${API_URL}/newsletters?limit=${limit}&offset=${offset}`,
		CATEGORY: (category: number, limit: number, offset: number) =>
			`${API_URL}/newsletters/category/${category}?limit=${limit}&offset=${offset}`,
		/** 지난 뉴스레터 검색 · 필터 (#20). 쿼리스트링은 utils/newsletterSearch가 만든다 */
		/** 최근 자주 나온 키워드(태그) (#20) */
		KEYWORDS: (categoryId?: number) =>
			`${API_URL}/newsletters/keywords?days=30&limit=12` + (categoryId ? `&categoryId=${categoryId}` : ''),
		/** 태그 전체 (태그 화면 /tags) */
		ALL_KEYWORDS: (categoryId?: number) =>
			`${API_URL}/newsletters/keywords/all` + (categoryId ? `?categoryId=${categoryId}` : ''),
		SEARCH: (query: string) => `${API_URL}/newsletters/search${query ? `?${query}` : ''}`,
		TRENDS: (category?: number) => `${API_URL}/newsletters/trends` + (category ? `?categoryId=${category}` : ''),
		POPULAR: (limit: number, offset: number, trend: boolean) =>
			`${API_URL}/newsletters?limit=${limit}&offset=${offset}&trend=${trend}`,
		DATE: (limit: number, offset: number, startDate?: string, endDate?: string) =>
			`${API_URL}/newsletters?limit=${limit}&offset=${offset}&startDate=${startDate}&endDate=${endDate}`,
	},
	FEEDBACK: {
		BOOKMARK: `${API_URL}/feedback/bookmark`,
	},
	NEWS: {
		RELATED: (link: string) => `${API_URL}/crawling/link?link=${link}`,
	},
};
