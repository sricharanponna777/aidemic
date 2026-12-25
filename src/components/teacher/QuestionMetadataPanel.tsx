import type { QuestionMetadata } from '@/types';

const STATUS_LABELS: Record<QuestionMetadata['validationStatus'], string> = {
  unreviewed: 'Not reviewed yet',
  checked: 'Topic checked',
  approved: 'Approved',
};

/** What a question assesses, for a teacher deciding whether to publish it. */
export function QuestionMetadataPanel({ metadata }: { metadata: QuestionMetadata }) {
  const fields: [label: string, value: string][] = [
    ['Exam board', metadata.examBoard],
    ['Specification', metadata.specification],
    ['Subject', metadata.subject],
    ['Tier', metadata.tier],
    ['Paper', metadata.paper],
    ['Topic', metadata.topic],
    ['Spec reference (AI, unchecked)', metadata.specificationReference],
    ['Assessment objective', metadata.assessmentObjective],
    ['Skill', metadata.skill],
    ['Question type', metadata.questionType],
    ['Difficulty', metadata.difficulty],
    ['Estimated time', `${metadata.estimatedMinutes} min`],
    ['Required practical', metadata.requiredPractical],
    ['Status', STATUS_LABELS[metadata.validationStatus]],
  ];
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-subtle bg-surface-sunken p-3 sm:grid-cols-3 lg:grid-cols-4 dark:bg-surface/3">
      {fields.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-content-subtle">{label}</dt>
          <dd className="wrap-break-word text-sm text-content">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
