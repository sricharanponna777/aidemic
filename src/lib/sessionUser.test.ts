import { describe, expect, it, vi } from 'vitest';
import { getSessionUser } from './sessionUser';

const client = (reply: unknown) => {
  const auth = { getClaims: vi.fn(async () => reply), getUser: vi.fn() };
  return { auth, supabase: { auth } as never };
};

describe('getSessionUser', () => {
  it('reads the user from verified claims without a round trip to the Auth server', async () => {
    const { auth, supabase } = client({ data: { claims: { sub: 'user-1' } }, error: null });
    await expect(getSessionUser(supabase)).resolves.toEqual({ data: { user: { id: 'user-1' } }, error: null });
    expect(auth.getUser).not.toHaveBeenCalled();
  });

  it('is signed out with no session, a rejected token, or no usable subject', async () => {
    for (const reply of [
      { data: null, error: null },
      { data: null, error: { message: 'Invalid JWT signature' } },
      { data: { claims: { sub: '' } }, error: null },
      { data: { claims: { sub: 42 } }, error: null },
    ]) {
      const result = await getSessionUser(client(reply).supabase);
      expect(result.data.user).toBeNull();
      expect(result.error).toBeTruthy();
    }
  });
});
