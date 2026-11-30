import { Module } from '@nestjs/common';
import { AiModule } from 'src/ai/ai.module';
import { CrawledNewsModule } from 'src/crawling/crawled-news.module';
import { PipelineController } from './pipeline.controller';
import { PipelineLiveService } from './pipeline-live.service';

/** 홈 실시간 뉴스: 최근 모은 기사 · 수집 과정 */
@Module({
	imports: [AiModule, CrawledNewsModule],
	controllers: [PipelineController],
	providers: [PipelineLiveService],
	exports: [PipelineLiveService],
})
export class PipelineModule {}
