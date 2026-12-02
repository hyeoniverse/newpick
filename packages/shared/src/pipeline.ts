/**
 * 홈 실시간 뉴스 (GET /pipeline/live): 매시 수집이 기사를 모아(수집) 분야별로 나누고(분류) 같은 사건끼리 묶는(뉴스) 과정.
 * 뉴스레터는 아침 한 번이라 그사이 이슈를 메운다. 기사는 제목 · 언론사 · 분야 · 시각만, 누르면 원문 (본문 · 사진은 담지 않는다)
 */

/** crawl 매시 수집 */
export type PipelineKind = 'crawl';

export type PipelineState =
  'waiting' | 'running' | 'done' | 'failed' | 'skipped';

export interface PipelineStep {
  key: string;
  label: string;
  state: PipelineState;
  /** 이 단계에서 센 수 (새 기사 · 묶음 · 속보 등) */
  count?: number;
  /** 진행: [끝낸 수, 전체] (분야 6개 중 몇 개 등) */
  progress?: [number, number];
}

export interface PipelineCategory {
  name: string;
  /** 기사 수 */
  count: number;
}

export interface PipelineRun {
  kind: PipelineKind;
  status: 'running' | 'done' | 'failed';
  /** ISO 시각 */
  startedAt: string;
  finishedAt: string | null;
  steps: PipelineStep[];
  categories: PipelineCategory[];
}

/** 사건 안의 기사 한 건 (제목 · 언론사 · 시각만, 누르면 원문) */
export interface PipelineArticle {
  title: string;
  link: string;
  source: string;
  /** 보도 시각 (ISO) */
  at: string;
}

/**
 * 실시간 사건: 같은 사건을 다룬 기사 묶음 (제목이 비슷하거나 뜻이 비슷한 기사). 한 곳만 다뤘으면 기사 한 건짜리.
 * articles는 가장 먼저 보도한 기사부터 (첫 기사가 대표)
 */
export interface PipelineEvent {
  /** 바뀌지 않는 이름 (대표 기사 링크) */
  id: string;
  category: string;
  /** 가장 최근 보도 시각 (ISO) */
  at: string;
  /** 보도한 언론사 수 */
  outlets: number;
  articles: PipelineArticle[];
}

export interface PipelineLive {
  /** 최근 사건 (여러 곳이 다룬 사건이 먼저, 그 안에서는 최근 보도 순). 수집이 도는 동안은 분야를 읽을 때마다 늘어난다 */
  events: PipelineEvent[];
  /** 오늘(KST) 모은 기사 수 (수집 중이면 아직 저장 전인 것도 더한다) */
  today: number;
  /** 최근 24시간, 한 시간마다 모은 기사 수를 분야별로 ({ 정치: 12, … }, 오래된 것부터, 마지막이 지금이 든 시간. 수집 중이면 아직 저장 전인 것도 더한다) */
  hourly: Record<string, number>[];
  /** 수집이 도는 동안 이번에 들어온 기사 (새것부터, 저장 전). 수집 중이 아니면 빈 목록 */
  arrivals: (PipelineArticle & { category: string })[];
  /** 마지막(또는 지금 도는) 수집. 아직 한 번도 돌지 않았으면 null */
  crawl: PipelineRun | null;
  /** 다음 수집 시각 (ISO). 예약 작업이 꺼져 있으면 null */
  next: { crawl: string | null };
}
