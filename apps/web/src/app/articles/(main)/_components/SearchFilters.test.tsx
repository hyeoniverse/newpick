import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SearchFilters from './SearchFilters';

vi.mock('next/navigation', () => ({
	useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
	useSearchParams: () => new URLSearchParams('q=%EA%B2%BD%EC%A0%9C'),
}));
const popular = vi.fn();
vi.mock('@/api/article', () => ({ fetchPopularKeywords: (categoryId?: number) => popular(categoryId) }));
afterEach(() => {
	cleanup();
	popular.mockReset();
});

const show = (props: Parameters<typeof SearchFilters>[0]) => {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	render(
		<QueryClientProvider client={client}>
			<SearchFilters {...props} />
		</QueryClientProvider>,
	);
};

// #342: 태그 줄을 하이드레이션 뒤 브라우저가 받으면 줄이 늦게 생겨 아래 목록 전체가 밀렸다
describe('목록 위 자주 나온 태그 줄', () => {
	it('서버가 넣어 준 태그는 처음부터 그리고, 브라우저가 다시 받지 않는다', async () => {
		show({ initialKeywords: [{ keyword: '엔비디아', count: 55 }] });
		expect(screen.getByRole('button', { name: '#엔비디아' })).toBeTruthy();
		await new Promise((r) => setTimeout(r, 0));
		expect(popular).not.toHaveBeenCalled();
	});

	it('서버가 0개를 넣어 주면 줄이 없고, 다시 받지 않는다', async () => {
		show({ initialKeywords: [] });
		expect(screen.queryByRole('group', { name: /자주 나온 태그/ })).toBeNull();
		await new Promise((r) => setTimeout(r, 0));
		expect(popular).not.toHaveBeenCalled();
	});

	it('서버가 못 받았으면 예전처럼 브라우저가 받는다', async () => {
		popular.mockResolvedValue([{ keyword: '코스피', count: 3 }]);
		show({});
		await screen.findByRole('button', { name: '#코스피' });
		expect(popular).toHaveBeenCalledTimes(1);
	});
});
