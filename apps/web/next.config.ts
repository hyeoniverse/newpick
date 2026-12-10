import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
	// distDir 제거
	// distDir: 'build', <- 이 부분이 문제가 될 수 있습니다

	// 사진 줄이기는 api 서버에서 (src/utils/imageLoader.ts). 브라우저가 쓸 api 주소는 빌드할 때 API_URL에서
	env: {
		NEXT_PUBLIC_IMAGE_URL: process.env.NEXT_PUBLIC_IMAGE_URL ?? process.env.API_URL ?? 'http://localhost:3001',
	},
	// 이미지 설정
	images: {
		loader: 'custom',
		loaderFile: './src/utils/imageLoader.ts',
		remotePatterns: [
			{
				protocol: 'https',
				hostname: 'picsum.photos',
				pathname: '/**',
			},
			{
				protocol: 'https',
				hostname: 'imgnews.pstatic.net',
				pathname: '/**',
			},
			{
				protocol: 'https',
				hostname: 'lh3.googleusercontent.com',
				pathname: '/**',
			},
			{
				protocol: 'https',
				hostname: 'avatars.githubusercontent.com',
				pathname: '/**',
			},
			// 소식 사진 (#49): 원출처가 없으면 Pexels · Unsplash에서 찾은 사진. 마이페이지 스크랩 블록이 next/image로 보여 준다
			{
				protocol: 'https',
				hostname: 'images.pexels.com',
				pathname: '/**',
			},
			{
				protocol: 'https',
				hostname: 'images.unsplash.com',
				pathname: '/**',
			},
		],
	},
	/**
	 * 다른 사이트 안(iframe)에 넣는 것은 hyeoniverse.com 계열에서만 허용한다.
	 * 그 밖의 사이트가 화면을 덮어 클릭을 가로채는 것(클릭재킹)을 막는다. 로그인은 iframe 안에서 팝업으로 연다 (utils/loginPopup.ts)
	 */
	async headers() {
		return [
			{
				source: '/:path*',
				headers: [
					{
						key: 'Content-Security-Policy',
						// 개발 중에는 다른 포트의 테스트 페이지에 넣어 볼 수 있게 localhost도 허용
						value: `frame-ancestors 'self' https://hyeoniverse.com https://*.hyeoniverse.com${
							process.env.NODE_ENV === 'production' ? '' : ' http://localhost:*'
						}`,
					},
					// 브라우저가 응답 종류를 짐작해 다르게 읽지 않게 (api와 같게)
					{ key: 'X-Content-Type-Options', value: 'nosniff' },
					// 다른 사이트로 갈 때는 출처만 보낸다 (주소의 경로 · 검색어는 보내지 않음)
					{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
				],
			},
			{
				/*
				 * Pretendard 조각(public/fonts/pretendard, 92개)을 1년 동안 다시 묻지 않게 (#342).
				 * public 파일은 기본이 max-age=0이라, 페이지를 새로 열 때마다 화면에 쓰인 조각 14~17개가 바뀌었는지 다시 물었다.
				 * 파일 이름에 해시가 없으므로 글꼴을 바꿀 때는 폴더 이름을 바꾼다 (예: pretendard-1.3.10, styles/pretendard.css의 주소도)
				 */
				source: '/fonts/:path*',
				headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
			},
		];
	},
	// API 프록시 설정
	async rewrites() {
		return [
			{
				source: '/api/:path*',
				// 서버에서만 읽는 값. 4단계에서 클라이언트 요청을 이 프록시로 통일합니다.
				destination: `${process.env.API_URL ?? 'http://localhost:3001'}/:path*`,
			},
		];
	},
	experimental: {
		// 서버 컴포넌트에서 쿠키 사용 허용
		serverActions: {
			bodySizeLimit: '2mb',
		},
	},
};

export default nextConfig;
