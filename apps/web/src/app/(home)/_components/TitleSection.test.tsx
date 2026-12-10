import { cleanup, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { coverProgress } from '@/hooks/useStackPanel';
import TitleSection, { FLY_SLIDES, LCP_FLY, flyFrom } from './TitleSection';

vi.mock('@/components/common/Image', () => ({ default: () => null }));
// 띠가 비어 오면 브라우저에서 받는 목록
const list = vi.fn();
vi.mock('@/api/article', () => ({ fetchArticleList: (...args: unknown[]) => list(...args) }));
const render = (ui: React.ReactElement) =>
	rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const article = (id: number) => ({ id, title: `기사 ${id}`, imageUrl: '' }) as never;
// jsdom에는 없다
vi.stubGlobal(
	'ResizeObserver',
	class {
		observe() {}
		disconnect() {}
	},
);
afterEach(() => {
	cleanup();
	list.mockReset();
});

describe('홈 첫 화면 패널', () => {
	it('아래 판이 덮은 정도: 판이 패널 위 끝까지 올라오면 1, 그 사이는 비율, 넘으면 1에서 멈춘다', () => {
		expect(coverProgress(0, 600)).toBe(0);
		expect(coverProgress(150, 600)).toBe(0.25);
		expect(coverProgress(900, 600)).toBe(1);
		expect(coverProgress(-20, 600)).toBe(0);
		expect(coverProgress(100, 0)).toBe(0);
	});

	it("시작 애니메이션: 로고는 글자마다 나뉘어 있고(N · P가 'NP'에서 펼쳐진다), 패널은 제자리에 멈춘다", () => {
		const { container } = render(<TitleSection firstArticles={[]} secondArticles={[]} />);
		const logo = screen.getByRole('img', { name: 'NewPick' });
		expect([...logo.querySelectorAll('[data-letter]')].map((p) => p.getAttribute('data-letter'))).toEqual([
			'k',
			'c',
			'i',
			'P',
			'w',
			'e',
			'N',
		]);
		const panel = container.querySelector('[data-track-section="home-title"]')!;
		expect(panel.className).toContain('np-intro');
		expect(panel.className).toContain('sticky');
	});

	it(`사진: 앞쪽 ${FLY_SLIDES}칸만 로고에서 퍼져 나와 날아가고, 기울기 · 차례는 순번으로 정해져 늘 같다 (줄마다 기울기가 다름)`, () => {
		const { container } = render(
			<TitleSection
				firstArticles={Array.from({ length: 20 }, (_, i) => article(i + 1))}
				secondArticles={Array.from({ length: 20 }, (_, i) => article(i + 21))}
			/>,
		);
		const firstRows = container.querySelectorAll('.np-marquee .row:first-child');
		expect([...firstRows].map((row) => row.querySelectorAll('[data-fly]').length)).toEqual([FLY_SLIDES, FLY_SLIDES]);
		// LCP로 일찍 잡힐 사진은 첫 줄 맨 앞 한 칸뿐 (기다리는 동안 제 크기). 사본 줄은 CSS가 .row:first-child만 날린다
		expect(
			[...firstRows].map((row) => [...row.querySelectorAll('a')].findIndex((a) => a.dataset.fly === LCP_FLY)),
		).toEqual([0, -1]);
		expect(flyFrom(3, 0)).toEqual(flyFrom(3, 0));
		expect(flyFrom(3, 0)).not.toEqual(flyFrom(3, 1));
		expect(Object.keys(flyFrom(0, 0))).toEqual(['--fr', '--i']);
		// 서버가 넘겨준 것이 있으면 브라우저에서 다시 받지 않는다
		expect(list).not.toHaveBeenCalled();
	});

	it('서버가 빈 띠를 넘기면(배포 직후 빌드 때 api를 못 읽음) 브라우저에서 40편을 받아 두 줄로 채운다: 새로고침하지 않아도 띠가 보인다', async () => {
		list.mockResolvedValue({ data: Array.from({ length: 40 }, (_, i) => article(i + 1)) });
		const { container } = render(<TitleSection firstArticles={[]} secondArticles={[]} />);
		await waitFor(() =>
			expect(
				[...container.querySelectorAll('.np-marquee')].map((m) => m.querySelector('.row')?.children.length),
			).toEqual([20, 20]),
		);
		expect(list).toHaveBeenCalledWith(40, 0);
		const firstRow = container.querySelector('.np-marquee .row')!;
		expect(firstRow.querySelector('a')?.getAttribute('href')).toBe('/articles/detail/1');
		expect(container.querySelectorAll('.np-marquee')[1].querySelector('a')?.getAttribute('href')).toBe(
			'/articles/detail/21',
		);
	});
});
