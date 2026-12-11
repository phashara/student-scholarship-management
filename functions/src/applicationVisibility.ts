import { createHash } from 'node:crypto';
import { readPublicationConfig, type DirectoryStage } from './publicationPolicy.js';
export { readPublicationConfig, isDirectoryReleased } from './publicationPolicy.js';

const statuses = new Set(['submitted', 'eligible_for_interview', 'interviewed', 'awarded', 'not_selected']);
const text = (value: unknown, limit: number) => typeof value === 'string' ? value.slice(0, limit) : '';
const validAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;

export function publicApplicationId(privateId: string): string {
  return createHash('sha256').update(`scholarship-directory-v1:${privateId}`).digest('hex');
}

export function statusProjection(application: Record<string, unknown>, value: unknown): Record<string, unknown> | null {
  const config = readPublicationConfig(value);
  if (!config || application.academicYear !== config.academicYear) return null;
  const stored = statuses.has(String(application.status)) ? String(application.status) : 'submitted';
  let status = stored;
  if (config.systemPhase !== 'awarded' && stored !== 'submitted') {
    if (config.systemPhase !== 'interview_announced' || !['eligible_for_interview', 'interviewed'].includes(stored)) status = 'pending_announcement';
  }
  const result: Record<string, unknown> = {
    academicYear: config.academicYear,
    department: text(application.department, 100),
    studyYear: text(application.studyYear, 50),
    status,
  };
  if (config.systemPhase === 'awarded' && stored === 'awarded' && validAmount(application.awardedAmount)) result.awardedAmount = application.awardedAmount;
  return result;
}

export function directoryEntry(publicId: string, application: Record<string, unknown>, stage: DirectoryStage): Record<string, unknown> {
  const result: Record<string, unknown> = {
    id: publicId, fullName: text(application.fullName, 200),
    department: text(application.department, 100), studyYear: text(application.studyYear, 50),
    academicYear: text(application.academicYear, 10), status: stage === 'interview' ? 'eligible_for_interview' : 'awarded',
  };
  if (stage === 'awards') {
    if (validAmount(application.awardedAmount)) result.awardedAmount = application.awardedAmount;
    if (Number.isSafeInteger(application.finalRank) && Number(application.finalRank) > 0) result.finalRank = application.finalRank;
  }
  return result;
}

export function directoryProjection(privateId: string, application: Record<string, unknown>, stage: DirectoryStage): Record<string, unknown> {
  return directoryEntry(publicApplicationId(privateId), application, stage);
}
