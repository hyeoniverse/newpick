'use client';

import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import type { BreakingNotice } from '@newpick/shared';
import { ArticleSummary as IArticleSummary } from '@/types/article';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/useAuthStore';
import { TRENDS_QUERY_KEY } from '@/hooks/useTrends';
import { COOKIES } from '@/constants/storage';
import { AppThemeProvider } from '@/components/providers/AppThemeProvider';

interface Props {
	children: React.ReactNode;
	initialTrends: IArticleSummary[];
	/** 서버에서 받은 속보 (없으면 null, 못 받았으면 undefined) */
	initialBreaking?: BreakingNotice | null;
}

export default function Providers({ children, initialTrends, initialBreaking }: Props) {
	const [queryClient] = useState(() => {
		const client = new QueryClient({
			defaultOptions: {
				queries: {
					// 없는 글·권한 없음 같은 4xx는 다시 물어도 같으므로 바로 오류 화면으로. 서버 오류만 두 번 더
					retry: (failureCount, error) => !(error instanceof ApiError && error.status < 500) && failureCount < 2,
				},
			},
		});
		// 서버에서 받은 트렌드로 캐시를 채워 첫 렌더링부터 보여 줍니다.
		if (initialTrends.length > 0) client.setQueryData(TRENDS_QUERY_KEY, initialTrends);
		// 속보 띠도 첫 렌더링부터 (본문이 밀리지 않게). 페이지 HTML은 1분까지 묵을 수 있어, 오래된 것으로 표시해 바로 다시 확인한다
		if (initialBreaking !== undefined) client.setQueryData(queryKeys.breakingLatest, initialBreaking, { updatedAt: 0 });
		return client;
	});
	const setSession = useAuthStore((state) => state.setSession);

	// 페이지는 정적으로 만들어지므로 로그인 여부는 브라우저에서 표시 쿠키로 판단합니다.
	useEffect(() => {
		const hasSession = document.cookie.split('; ').includes(`${COOKIES.sessionHint}=1`);
		setSession(hasSession ? 'in' : 'out');
	}, [setSession]);

	// 화면이 다 붙었다(하이드레이션) 표시. 그 전에 누른 단추 · Enter는 사라질 수 있어 E2E가 이 표시를 기다린다
	// (networkidle은 Next 링크 미리 받기가 Chrome에서 30초 가까이 열려 있어 믿을 수 없었다)
	useEffect(() => {
		document.documentElement.dataset.hydrated = '';
	}, []);

	return (
		<AppThemeProvider>
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		</AppThemeProvider>
	);
}
