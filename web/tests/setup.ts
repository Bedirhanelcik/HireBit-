/**
 * Test environment defaults.
 *
 * Fake but well-formed values for the variables `lib/env.ts` validates, so a
 * unit test that imports a module which touches config does not need a real
 * project. Tests that genuinely talk to Supabase read `.env.test.local`
 * instead and skip themselves when it is absent.
 */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= "http://localhost:54321";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||= "test-anon-key";
process.env.NEXT_PUBLIC_SITE_URL ||= "http://localhost:3000";
