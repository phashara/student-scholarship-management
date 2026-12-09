// Pure publication contract shared with browser consumers; no server SDKs.
export type PublicationPhase = 'open' | 'closed_screening' | 'interview_announced' | 'awarded';
export type DirectoryStage = 'interview' | 'awards';
export interface PublicationConfig { academicYear: string; systemPhase: PublicationPhase }
const phases = new Set(['open', 'closed_screening', 'interview_announced', 'awarded']);
export function readPublicationConfig(value: unknown): PublicationConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const config = value as Record<string, unknown>;
  if (typeof config.academicYear !== 'string' || !/^[0-9]{4,10}$/.test(config.academicYear) ||
      typeof config.systemPhase !== 'string' || !phases.has(config.systemPhase)) return null;
  return { academicYear: config.academicYear, systemPhase: config.systemPhase as PublicationPhase };
}
export function isDirectoryReleased(value: unknown, academicYear: string, stage: DirectoryStage): boolean {
  const config = readPublicationConfig(value);
  return !!config && config.academicYear === academicYear &&
    (stage === 'interview' ? ['interview_announced', 'awarded'].includes(config.systemPhase) : stage === 'awards' && config.systemPhase === 'awarded');
}
