/**
 * 화면 경로를 한 곳에서 만든다. 링크 · router.push · 메타데이터 주소는 문자열을 직접 적지 않고 여기 값을 쓴다.
 * (api 주소는 constants/api.ts)
 */

/** 마이페이지 탭 (?tab=) */
export type MypageTab = 'subscriptions' | 'bookmarks' | 'highlights' | 'follows' | 'settings';

export const ROUTES = {
	home: '/',
	about: '/about',
	/** 뉴스레터 목록 · 검색 */
	articles: '/articles',
	articlesByCategory: (categoryId: number) => `/articles?categoryId=${categoryId}`,
	articlesByKeyword: (keyword: string) => `/articles?keyword=${encodeURIComponent(keyword)}`,
	/** 뉴스레터 상세 */
	article: (id: number | string) => `/articles/detail/${id}`,
	tags: '/tags',
	terms: '/terms',
	privacy: '/privacy',
	unsubscribe: '/unsubscribe',
	/** 지난 속보 · 속보 하나 (메일의 '뉴픽에서 보기') */
	breakingArchive: '/breaking',
	breaking: (id: number | string) => `/breaking/${id}`,
	/** 메일의 '속보만 받지 않기' (?token=) */
	breakingOff: '/breaking/off',
	loginPopup: '/login-popup',
	mypage: (tab?: MypageTab) => (tab ? `/mypage?tab=${tab}` : '/mypage'),
	admin: {
		home: '/admin',
		stats: '/admin/stats',
		/** 한 화면의 히트맵 (query: route · from · to) */
		statsHeatmap: (query: string) => `/admin/stats/heatmap?${query}`,
		newsletters: '/admin/newsletters',
		newsletter: (id: number) => `/admin/newsletters/${id}`,
		articles: '/admin/articles',
		aiLogs: '/admin/ai-logs',
		mail: '/admin/mail',
		jobRuns: '/admin/job-runs',
		users: '/admin/users',
		subscribers: '/admin/subscribers',
		categories: '/admin/categories',
		tags: '/admin/tags',
		breaking: '/admin/breaking',
		ui: '/admin/ui',
	},
} as const;

/** 로그인이 필요한 경로 (middleware · 로그아웃할 때 확인). 그 아래 경로도 포함 */
const PROTECTED_ROUTES = [ROUTES.mypage(), ROUTES.admin.home];
export const isProtectedPath = (pathname: string) =>
	PROTECTED_ROUTES.some((path) => pathname === path || pathname.startsWith(`${path}/`));

/**
 * 홈인가. Next가 홈을 다시 만들 때(ISR, 속보 때문에 1분마다) 서버의 usePathname()이 '/'가 아니라 '/index'를 돌려준다
 * (운영 HTML의 RSC 데이터 "c":["","index"]). 그러면 서버와 브라우저('/')가 다르게 그려 하이드레이션이 깨지고(React #418)
 * React가 main 아래를 통째로 다시 그려, 홈 LCP가 하이드레이션 때(약 5초)로 밀리고 사진 띠가 CLS를 냈다 (#342)
 */
export const isHomePath = (pathname: string) => pathname === ROUTES.home || pathname === '/index';
