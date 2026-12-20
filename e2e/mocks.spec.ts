import { test, expect } from './fixtures/test';

test('opens and resumes the ready paper without entering setup or changing the mock', async ({ page }) => {
  const summary = {
    id: 'november',
    title: 'November Geography',
    student_subject_id: 'geography',
    version: 1,
    in_progress: false,
  };
  const papers = [
    { id: 'one', name: 'Paper 1', minutes: 45, totalMarks: 30, selected: [] },
    { id: 'two', name: 'Paper 2', minutes: 45, totalMarks: 1, selected: ['urban'] },
  ];
  const changes: unknown[] = [];
  let deadline = 0;
  let syllabusRequests = 0;
  await page.route('**/api/mocks*', async (route) => {
    const request = route.request();
    const params = new URL(request.url()).searchParams;
    if (request.method() === 'POST') {
      changes.push(request.postDataJSON());
      summary.in_progress = true;
      summary.version++;
      deadline = Date.now() + 45 * 60000;
    } else if (params.has('subject')) {
      syllabusRequests++;
      return route.fulfill({ json: [] });
    } else if (!params.has('id')) {
      return route.fulfill({ json: [summary] });
    }
    const run = {
      id: 'attempt',
      marks: 1,
      questionMarks: [1],
      source: '',
      deadline,
      state: deadline ? 'live' : 'ready',
      answers: deadline ? [''] : [],
      questions: deadline
        ? [{ question: 'Choose a city.', questionType: 'mcq', options: ['London', 'Asia'], marks: 1 }]
        : [],
    };
    return route.fulfill({ json: { ...summary, papers, runs: { two: run }, now: Date.now() } });
  });

  const manage = page.getByRole('button', { name: /^(Edit|Delete)$/ });
  await page.goto('/dashboard/mocks');
  await expect(manage).toHaveCount(2);
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('heading', { name: summary.title })).toBeVisible();
  await expect(manage).toHaveCount(0);
  await expect(page.getByLabel('Mock name')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Start timed mock' }).click();
  await expect(page.getByText('Choose a city.')).toBeVisible();
  await expect(manage).toHaveCount(0);

  await page.goto('/dashboard/mocks');
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
  await expect(manage).toHaveCount(0);
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(page.getByText('Choose a city.')).toBeVisible();
  expect(syllabusRequests).toBe(0);
  expect(changes).toEqual([{ action: 'start', id: summary.id, version: 1, paperId: 'two', runId: 'attempt' }]);
});
