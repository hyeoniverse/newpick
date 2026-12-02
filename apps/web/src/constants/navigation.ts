import { ROUTES } from '@/constants/routes';
import { Navigation as INavigation } from '@/types/navigation';

export const NAVIGATION: INavigation[] = [
	{
		id: 0,
		title: '시작하기',
		link: ROUTES.about,
	},
	{
		id: 1,
		title: '뉴스레터',
		link: ROUTES.articles,
	},
	{
		id: 2,
		title: '속보',
		link: ROUTES.breakingArchive,
	},
];

export const MYPAGE_NAVIGATION: INavigation[] = [
	{
		id: 0,
		title: `내 뉴스레터`,
		link: `subscriptions`,
	},
	{
		id: 1,
		title: `북마크`,
		link: `bookmarks`,
	},
	{
		id: 2,
		title: `스크랩`,
		link: `highlights`,
	},
	{
		id: 3,
		title: `지켜보기`,
		link: `follows`,
	},
	{
		id: 4,
		title: `구독 설정`,
		link: `settings`,
	},
];
