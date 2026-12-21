'use client';

import useSWR from 'swr';
import { useAuth } from '@/hooks/useAuth';
import { createClient } from '@/lib/supabase-client';
import type { UserSubject } from '@/lib/ai/subjectConfig';
import { mapStudentSubjectRow, STUDENT_SUBJECT_SELECT, type StudentSubjectRow } from '@/lib/ai/studentSubjects';

const fetchUserSubjects = async (userId: string): Promise<UserSubject[]> => {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('student_subjects')
    .select(STUDENT_SUBJECT_SELECT)
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Failed to load user subjects', error);
    throw error;
  }
  return ((data as unknown as StudentSubjectRow[]) ?? []).map(mapStudentSubjectRow);
};

// One empty array for every render without data. A fresh `[]` each time was a new
// dependency for every effect keyed on the subjects, so a failed query re-ran them in a loop.
const NO_SUBJECTS: UserSubject[] = [];

/** `enabled: false` fetches nothing -- the shell uses it for the subject count
 *  badge, which only students have. */
export function useUserSubjects({ enabled = true }: { enabled?: boolean } = {}) {
  const { session } = useAuth();
  const userId = session?.user?.id;

  const { data, error, isLoading } = useSWR(
    enabled && userId ? ['student-subjects', userId] : null,
    () => fetchUserSubjects(userId as string)
  );

  return {
    subjects: data ?? NO_SUBJECTS,
    isLoading,
    error: error ? 'Could not load your saved subjects.' : null,
  };
}
