import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Trial from './Trial';

// 응답이 오지 않는 동안 (불러오는 중)
vi.mock('@/api/edition', () => ({ fetchEditionPreview: () => new Promise(() => {}) }));
vi.mock('@/hooks/useOpenSubscribe', () => ({ useOpenSubscribe: () => vi.fn() }));
afterEach(cleanup);

describe('내 뉴스레터 미리보기 (체험하기 창)', () => {
	it('불러오는 동안은 메일 칸 안에 맞는 메일 모양 자리를 두고, 넘치는 것은 잘라 창 안이 스크롤되지 않게 한다 (목록용 카드 4장을 쓰지 않음)', () => {
		render(
			<QueryClientProvider client={new QueryClient()}>
				<Trial />
			</QueryClientProvider>,
		);
		const loading = screen.getByTestId('trial-loading');
		expect(loading.closest('[aria-busy="true"]')).toBeTruthy();
		expect(loading.className).toContain('overflow-hidden');
		expect(loading.className).toContain('min-h-0');
		// 막대는 눌려 납작해지지 않게
		expect([...loading.querySelectorAll('.bg-neutral')].every((el) => el.className.includes('shrink-0'))).toBe(true);
		expect(document.querySelectorAll('.h-\\[180px\\]')).toHaveLength(0);
	});
});
