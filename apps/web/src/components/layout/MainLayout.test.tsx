import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pathname = vi.hoisted(() => ({ value: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.value }));
vi.mock('@/hooks/useHeader', () => ({ useHeader: () => ({ headerHeight: '3rem' }) }));
vi.mock('@/components/common/Breaking', () => ({ default: () => <div data-testid="layout-band" /> }));
vi.mock('@/components/layout/Header', () => ({ default: () => null }));
vi.mock('@/components/layout/Footer', () => ({ default: () => null }));
vi.mock('@/components/common/ScrollButtons', () => ({ default: () => null }));
vi.mock('@/components/common/auth/LoginParamNotice', () => ({ default: () => null }));
vi.mock('@/components/common/auth/LoginPopupBridge', () => ({ default: () => null }));

import Layout from '@/components/layout/MainLayout';

describe('MainLayout: 레이아웃의 속보 띠', () => {
	beforeEach(() => {
		pathname.value = '/';
	});
	afterEach(cleanup);

	it.each(['/', '/index'])(
		"홈(%s)에는 그리지 않는다: 홈은 page.tsx가 띠를 따로 둔다. '/index'는 Next가 홈을 다시 만들 때 서버에서 주는 경로라, 여기서 띠를 그리면 브라우저('/')와 달라 하이드레이션이 깨졌다 (#342)",
		(path) => {
			pathname.value = path;
			render(<Layout>본문</Layout>);
			expect(screen.queryByTestId('layout-band')).toBeNull();
		},
	);

	it('다른 화면에는 그리고, 관리자 화면에는 그리지 않는다', () => {
		pathname.value = '/articles';
		render(<Layout>본문</Layout>);
		expect(screen.getByTestId('layout-band')).toBeTruthy();
		cleanup();
		pathname.value = '/admin/stats';
		render(<Layout>본문</Layout>);
		expect(screen.queryByTestId('layout-band')).toBeNull();
	});
});
