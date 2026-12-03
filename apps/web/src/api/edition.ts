import { API_ENDPOINTS } from '@/constants/api';
import type { BreakingArchiveItem, BreakingNotice, HomeToday, PipelineLive } from '@newpick/shared';
import { ApiError, apiFetch } from '@/api/client';

export type EditionPreview = { date: string; subject: string; html: string };

/** 고른 분야로 받게 될 구독 메일 (#55). 그 분야 발행본이 아직 없으면 null */
export const fetchEditionPreview = async (categoryIds: number[]) => {
	try {
		const preview = await apiFetch<{ data: EditionPreview }>(API_ENDPOINTS.EDITION.PREVIEW(categoryIds));
		return preview.data;
	} catch (error) {
		if (error instanceof ApiError && error.status === 404) return null;
		throw error;
	}
};

/** 홈 '오늘' 묶음 (서버에서, 홈 ISR과 함께 10분마다). 편집본이 아직 없으면 null */
export const fetchHomeToday = async () => {
	try {
		const today = await apiFetch<{ data: HomeToday }>(API_ENDPOINTS.EDITION.TODAY);
		return today.data;
	} catch (error) {
		if (error instanceof ApiError && error.status === 404) return null;
		throw error;
	}
};

/** 홈 속보 띠: 나간 속보 가운데 가장 최근 것 (없으면 null). 브라우저에서 1분마다 부른다 */
export const fetchBreakingLatest = async () =>
	(await apiFetch<{ data: BreakingNotice | null }>(API_ENDPOINTS.NEWSLETTER.BREAKING_LATEST)).data;

/**
 * 속보 띠를 첫 HTML에 넣으려고 서버(루트 레이아웃)에서 받는다 (1분 캐시). 브라우저가 JS를 다 돌린 뒤 받아 끼워 넣으면
 * 본문이 띠 높이만큼 밀렸다(CLS, #342). 받지 못하면 null: 예전처럼 브라우저가 받아 그린다
 */
export const fetchBreakingLatestOnServer = async () => {
	try {
		return (
			await apiFetch<{ data: BreakingNotice | null }>(API_ENDPOINTS.NEWSLETTER.BREAKING_LATEST, {
				next: { revalidate: 60 },
			})
		).data;
	} catch (error) {
		console.error(error);
		return null;
	}
};

/** 지난 속보 (서버에서, 1분마다 새로) */
export const fetchBreakingArchive = async () =>
	(
		await apiFetch<{ data: BreakingArchiveItem[] }>(API_ENDPOINTS.NEWSLETTER.BREAKING_ARCHIVE, {
			next: { revalidate: 60 },
		})
	).data;

/** 속보 하나. 없거나 아직 나가지 않았으면 null */
export const fetchBreakingItem = async (id: string) => {
	try {
		return (
			await apiFetch<{ data: BreakingArchiveItem }>(API_ENDPOINTS.NEWSLETTER.BREAKING_ITEM(id), {
				next: { revalidate: 60 },
			})
		).data;
	} catch (error) {
		if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
		throw error;
	}
};

/** 홈 실시간 뉴스: 최근 사건과 마지막(또는 지금 도는) 수집 (브라우저에서, 수집 중에는 몇 초마다) */
export const fetchPipelineLive = async () =>
	(await apiFetch<{ data: PipelineLive }>(API_ENDPOINTS.NEWSLETTER.PIPELINE_LIVE)).data;
