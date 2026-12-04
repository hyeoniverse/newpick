/**
 * 웹의 /api 프록시가 api에 접속자를 알려 주는 머리글 (#343).
 * 브라우저 요청은 Vercel 서버가 대신 보내 api가 보는 IP(CF-Connecting-IP)가 Vercel의 것이라, 웹 middleware가
 * 접속자 IP와 공유 비밀 값(PROXY_SECRET)을 붙이고 api는 비밀 값이 맞을 때만 그 IP로 요청 수를 센다.
 */
export const PROXY_HEADERS = {
  /** 웹 · api의 PROXY_SECRET과 같은 값 */
  secret: 'x-newpick-proxy-secret',
  /** 접속자 IP (Vercel이 넣는 x-real-ip) */
  clientIp: 'x-newpick-client-ip',
} as const;
