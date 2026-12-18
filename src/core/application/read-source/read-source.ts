import type { IndexerSource } from '@/libs/runtime-config/runtime-config.schema';
import type { Pubky } from '@/models/models.types';
import { type ReadReason, type ReadSourceChoice, ReadSourceService } from '@/services/read-source/read-source';

export class ReadSourceApplication {
  private constructor() {}

  static sources(): readonly IndexerSource[] {
    return ReadSourceService.sources();
  }

  static reason(): ReadReason {
    return ReadSourceService.reason();
  }

  static failoverOffered(): boolean {
    return ReadSourceService.failoverOffered();
  }

  static keptElsewhere(): boolean {
    return ReadSourceService.keptElsewhere();
  }

  static setKeptElsewhere(owner: Pubky, elsewhere: boolean): void {
    ReadSourceService.setKeptElsewhere(owner, elsewhere);
  }

  static choice(): ReadSourceChoice {
    return ReadSourceService.choice();
  }

  static setOwner(owner: Pubky | null): void {
    ReadSourceService.setOwner(owner);
  }

  static setUseNexus(useNexus: boolean): void {
    ReadSourceService.setUseNexus(useNexus);
  }

  static answerFailover(accepted: boolean): void {
    ReadSourceService.answerFailover(accepted);
  }

  static generation(): number {
    return ReadSourceService.generation();
  }

  static subscribe(listener: () => void): () => void {
    return ReadSourceService.subscribe(listener);
  }
}
