import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (see .env.example)');
}

// `npm run demo`: talk to an in-browser fake Supabase with seeded data instead of the network.
// The condition is a build-time constant, so production never includes the demo code.
const demoFetch = import.meta.env.VITE_DEMO === '1' ? (await import('../demo/fakeFetch')).fakeFetch : undefined;

// Demo only: `?as=saumi` keeps this tab's sign-in apart, so two tabs can be the two of you.
const tab = demoFetch ? (new URLSearchParams(location.search).get('as') ?? sessionStorage.getItem('demo-as')) : null;
if (tab) sessionStorage.setItem('demo-as', tab);

export const supabase = createClient(
  url,
  key,
  demoFetch ? { global: { fetch: demoFetch }, auth: tab ? { storageKey: `demo-auth-${tab}` } : undefined } : undefined,
);
