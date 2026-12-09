import type { ApplicationListRecord, PublishedApplication, TimelineConfig } from '../types';
import { isDirectoryReleased, type DirectoryStage } from '../../functions/src/publicationPolicy';

export function decodePublishedRow(id: string, value: unknown, stage: DirectoryStage): PublishedApplication | null {
  if (!/^[0-9a-f]{64}$/.test(id) || !value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  if (source.id !== id || typeof source.fullName !== 'string' || typeof source.department !== 'string' || typeof source.studyYear !== 'string' || typeof source.academicYear !== 'string') return null;
  const result: PublishedApplication = {
    id, fullName: source.fullName, department: source.department, studyYear: source.studyYear,
    academicYear: source.academicYear, status: stage === 'interview' ? 'eligible_for_interview' : 'awarded',
  };
  if (stage === 'awards') {
    if (typeof source.awardedAmount === 'number' && Number.isFinite(source.awardedAmount) && source.awardedAmount >= 0) result.awardedAmount = source.awardedAmount;
    if (typeof source.finalRank === 'number' && Number.isSafeInteger(source.finalRank) && source.finalRank > 0) result.finalRank = source.finalRank;
  }
  return result;
}

export function publicStageRows(applications: ApplicationListRecord[], config: TimelineConfig | undefined, stage: DirectoryStage): PublishedApplication[] {
  if (!config || !isDirectoryReleased(config, config.academicYear, stage)) return [];
  const rows = new Map<string, PublishedApplication>();
  for (const source of applications) {
    if (source.academicYear !== config.academicYear || !['eligible_for_interview', 'interviewed', 'awarded'].includes(source.status) || (stage === 'awards' && source.status !== 'awarded')) continue;
    const row = decodePublishedRow(source.id, source, stage);
    if (row) rows.set(row.id, row);
  }
  return [...rows.values()].sort((a, b) => {
    if (stage === 'awards' && a.finalRank !== b.finalRank) return (a.finalRank ?? Infinity) - (b.finalRank ?? Infinity);
    return a.fullName.localeCompare(b.fullName, 'th') || a.department.localeCompare(b.department, 'th') || a.id.localeCompare(b.id);
  });
}
