import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ITEMS_PER_PAGE } from '@/constants/numbers';
import ListSection from './ListSection';

let query = 'q=%EA%B2%BD%EC%A0%9C';
vi.mock('next/navigation', () => ({
	useRouter: () => ({ replace: vi.fn() }),
	useSearchParams: () => new URLSearchParams(query),
}));
const search = vi.fn();
vi.mock('@/api/article', () => ({ fetchSearchNewsletters: (q: string) => search(q) }));
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
// 카드 안은 이 시험과 상관없다: 제목만
vi.mock('@/components/common/Card', () => ({
	default: ({ data }: { data: { main: { title: string } } }) => <article>{data.main.title}</article>,
}));
vi.mock('@/components/common/icons/BookmarkIcon', () => ({ default: () => null }));
vi.mock('./TagFollowButton', () => ({ default: () => null }));
// jsdom에는 없다
vi.stubGlobal(
	'IntersectionObserver',
	class {
		observe() {}
		unobserve() {}
		disconnect() {}
	},
);
afterEach(() => {
	cleanup();
	search.mockReset();
	query = 'q=%EA%B2%BD%EC%A0%9C';
});

const item = (id: number) =>
	({
		id,
		title: `뉴스레터 ${id}`,
		content: '',
		categoryId: 1,
		viewcount: 0,
		createdAt: '2026-12-10T00:00:00Z',
	}) as never;
const items = (n: number) => Array.from({ length: n }, (_, i) => item(i + 1));

describe('뉴스레터 목록 · 검색 결과', () => {
	it('서버가 넣어 준 첫 묶음은 다시 받지 않고 바로 그린다 (여분 1개는 보이지 않고, 다음 묶음이 있다는 표시)', async () => {
		render(<ListSection initial={{ items: items(ITEMS_PER_PAGE + 1), total: 42 }} />);
		expect(screen.getAllByRole('article')).toHaveLength(ITEMS_PER_PAGE);
		expect(screen.getByText('42건')).toBeTruthy();
		await new Promise((r) => setTimeout(r, 0));
		expect(search).not.toHaveBeenCalled();
	});

	it('서버가 0건을 넣어 주면 바로 빈 결과 안내 (불러오는 중을 거치지 않음)', () => {
		render(<ListSection initial={{ items: [], total: 0 }} />);
		expect(screen.getByText('조건 지우기')).toBeTruthy();
		expect(search).not.toHaveBeenCalled();
	});

	it('서버가 받는 동안의 자리는 요청하지 않는다', async () => {
		render(<ListSection pending />);
		await new Promise((r) => setTimeout(r, 0));
		expect(search).not.toHaveBeenCalled();
		expect(screen.queryAllByRole('article')).toHaveLength(0);
	});

	it('서버가 못 받았으면(initial 없음) 예전처럼 브라우저가 첫 묶음을 받는다', async () => {
		search.mockResolvedValue({ items: items(3), total: 3 });
		render(<ListSection />);
		await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(3));
		expect(search).toHaveBeenCalledTimes(1);
		expect(search.mock.calls[0][0]).toContain('offset=0');
	});

	// #340: 첫 묶음부터 실패하면 알림만 뜨고 빈 칸이 남았다. 목록 자리에 안내를 두고, '다시 시도'를 눌렀을 때만 한 번 더
	it('브라우저가 받은 첫 묶음이 실패하면 목록 자리에 안내하고, 다시 시도를 눌러야 한 번 더 받는다', async () => {
		search.mockRejectedValue(Object.assign(new Error('e2e'), { status: 500 }));
		render(<ListSection />);
		await screen.findByRole('heading', { name: '일시적인 오류가 발생했습니다' });
		expect(search).toHaveBeenCalledTimes(1);

		search.mockResolvedValue({ items: items(2), total: 2 });
		fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
		await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(2));
		expect(search).toHaveBeenCalledTimes(2);
	});
});
