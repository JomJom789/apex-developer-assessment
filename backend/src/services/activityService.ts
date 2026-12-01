import type { ActivityItem, AppKey, EntityType } from '@apex/shared';
import type { Repository } from '../repositories';

export class ActivityService {
  constructor(private readonly repo: Repository) {}

  log(params: {
    app: AppKey | 'platform';
    entityType: EntityType;
    entityId: string;
    unitId: string | null;
    message: string;
    actor: string;
  }): Promise<ActivityItem> {
    return this.repo.addActivity(params);
  }

  list(filter?: { unitId?: string; limit?: number }) {
    return this.repo.listActivity(filter);
  }
}
