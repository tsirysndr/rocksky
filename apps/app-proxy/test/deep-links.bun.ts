import { afterEach, expect, mock, test } from 'bun:test';
import worker from '../src/index';

const originalFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = originalFetch;
});

test('keeps encoded scrobble links in the app for guests and signed-in visitors', async () => {
	const path = '/did%3Aplc%3A4ogq4k7a6bzpqabiwnleelq4/scrobble/3mwgvxu5dys22';
	for (const cookie of ['', 'rocksky_session_hint=1']) {
		for (const agent of ['Chrome', 'Android Chrome']) {
			const appOrigin = agent.includes('Android') ? 'https://m.rocksky.app' : 'https://rocksky.pages.dev';
			const requested: string[] = [];
			globalThis.fetch = mock(async (input: URL | RequestInfo) => {
				const url = String(input);
				requested.push(url);
				if (url === `${appOrigin}${path}`) {
					return new Response('<html>app shell</html>', { headers: { 'Content-Type': 'text/html' } });
				}
				if (url.startsWith('https://api.rocksky.app/public/og?')) {
					// Missing preview metadata must not redirect the navigation.
					return new Response(null, { status: 404 });
				}
				throw new Error(`Unexpected upstream: ${url}`);
			}) as typeof fetch;
			const response = await worker.fetch(
				new Request(`https://rocksky.app${path}`, { headers: { Cookie: cookie, 'User-Agent': agent } }),
				{} as Env,
				{} as ExecutionContext,
			);
			expect(response.status).toBe(200);
			expect(response.headers.has('Location')).toBe(false);
			expect(await response.text()).toBe('<html>app shell</html>');
			expect(requested[0]).toBe(`${appOrigin}${path}`);
			expect(requested).toHaveLength(2);
		}
	}
});

test('forwards personal library writes to the API without caching them', async () => {
	let forwarded: Request | undefined;
	globalThis.fetch = mock(async (input: RequestInfo | URL) => {
		forwarded = new Request(input);
		return Response.json({ enabled: true });
	}) as typeof fetch;
	const result = await worker.fetch(
		new Request('https://rocksky.app/personal-spaces/settings', {
			method: 'PUT',
			headers: { authorization: 'Bearer user', 'content-type': 'application/json' },
			body: JSON.stringify({ enabled: true }),
		}),
		{} as Env,
		{} as ExecutionContext,
	);
	expect(forwarded?.url).toBe('https://api.rocksky.app/personal-spaces/settings');
	expect(forwarded?.method).toBe('PUT');
	expect(forwarded?.headers.get('authorization')).toBe('Bearer user');
	expect(result.headers.get('cache-control')).toContain('no-store');
});

test('renders event cards in the initial desktop and mobile HTML', async () => {
	const path = '/p/rocksky.app/e/3n63zcjyxqi2l';
	const card = {
		title: 'Rock & Roll on Rocksky',
		description: 'Jan 2, 2027 · The "Beach" Hotel',
		url: 'https://rocksky.app' + path,
		image: 'https://cdn.example.com/poster.jpg',
	};
	globalThis.fetch = mock(async (input: URL | RequestInfo) => {
		const url = new URL(String(input));
		if (url.pathname === '/public/og' && url.searchParams.get('path') === path) return Response.json(card);
		if (url.pathname !== path) throw new Error('Unexpected upstream ' + url);
		return new Response('<html><head><title>Rocksky</title><meta name="description" content="generic"></head></html>', {
			headers: { 'Content-Type': 'text/html' },
		});
	}) as typeof fetch;
	for (const agent of ['Twitterbot/1.0', 'Android Chrome']) {
		const response = await worker.fetch(
			new Request(card.url + '?ref=social', { headers: { 'User-Agent': agent } }),
			{} as Env,
			{} as ExecutionContext,
		);
		const html = await response.text();
		expect(html).not.toContain('generic');
		expect(html.match(/<title>/g)).toHaveLength(1);
		expect(html).toContain('property="og:title" content="Rock &amp; Roll on Rocksky"');
		expect(html).toContain('property="og:description" content="Jan 2, 2027 · The &quot;Beach&quot; Hotel"');
		expect(html).toContain(`property="og:url" content="${card.url}"`);
		expect(html).toContain(`property="og:image" content="${card.image}"`);
		expect(html).toContain('name="twitter:card" content="summary_large_image"');
		expect(html).toContain(`name="twitter:image" content="${card.image}"`);
	}
});
