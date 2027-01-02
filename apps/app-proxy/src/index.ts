import { iosAppNavigation } from '../../shared/ios-app-navigation.mjs';
import { appLinkResponse, type AppLinkEnvironment } from "./app-links";
/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npm run deploy` to publish your worker
 *
 * Bind resources to your worker in `wrangler.json`. After adding bindings, a type definition for the
 * `Env` object can be regenerated with `npm run cf-typegen`.
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */

import { fetchOgData, HeadMeta, isHtmlResponse, StripMeta } from './html-rewriter';
import { isMobileRequest, proxyHomepage } from './homepage';
import { proxyLandingAsset } from './landing-assets';

const metadata = {
	redirect_uris: ['https://rocksky.app/oauth/callback'],
	response_types: ['code'],
	grant_types: ['authorization_code', 'refresh_token'],
	// Must stay in sync with SCOPES in apps/api/src/auth/client.ts — this is the
	// metadata the PDS actually reads, so a collection missing here is rejected
	// at write time even though the API asked for it.
	scope:
		'atproto repo:app.rocksky.album repo:app.rocksky.artist repo:app.rocksky.graph.follow repo:app.rocksky.like repo:app.rocksky.playlist repo:app.rocksky.playlist.song repo:app.rocksky.scrobble repo:app.rocksky.shout repo:app.rocksky.song repo:app.rocksky.feed.generator repo:fm.teal.feed.play repo:fm.teal.actor.status repo:fm.teal.alpha.feed.play repo:fm.teal.alpha.actor.status repo:app.rocksky.actor.status repo:app.rocksky.actor.profile repo:app.rocksky.rockbox.audio.settings repo:app.rocksky.equalizer repo:community.lexicon.calendar.rsvp repo:community.lexicon.calendar.event?action=create&action=delete repo:app.rocksky.event.music?action=create&action=delete blob:image/jpeg space:app.rocksky.listeningHistory?authority=self&skey=self&manage=create&collection=app.rocksky.listeningHistory&action=read_self&action=create&action=update&action=delete space:app.rocksky.privatePlaylist?authority=self&skey=self&manage=create&collection=app.rocksky.privatePlaylist&action=read_self&action=create&action=update&action=delete',
	token_endpoint_auth_method: 'private_key_jwt',
	token_endpoint_auth_signing_alg: 'ES256',
	jwks_uri: 'https://rocksky.app/jwks.json',
	application_type: 'web',
	client_id: 'https://rocksky.app/oauth-client-metadata.json',
	client_name: 'Rocksky',
	client_uri: 'https://rocksky.app',
	dpop_bound_access_tokens: true,
};

const jwks = {
	keys: [
		{
			kty: 'EC',
			use: 'sig',
			alg: 'ES256',
			kid: '2dfa3fd9-57b3-4738-ac27-9e6dadec13b7',
			crv: 'P-256',
			x: 'V_00KDnoEPsNqbt0y2Ke8v27Mv9WP70JylDUD5rvIek',
			y: 'HAyjaQeA2DU6wjZO0ggTadUS6ij1rmiYTxzmWeBKfRc',
		},
		{
			kty: 'EC',
			use: 'sig',
			alg: 'ES256',
			kid: '5e816ff2-6bff-4177-b1c0-67ad3cd3e7cd',
			crv: 'P-256',
			x: 'YwEY5NsoYQVB_G7xPYMl9sUtxRbcPFNffnZcTS5nbPQ',
			y: '5n5mybPvISyYAnRv1Ii1geqKfXv2GA8p9Xemwx2a8CM',
		},
		{
			kty: 'EC',
			use: 'sig',
			kid: 'a1067a48-a54a-43a0-9758-4d55b51fdd8b',
			crv: 'P-256',
			x: 'yq17Nd2DGcjP1i9I0NN3RBmgSbLQUZOtG6ec5GaqzmU',
			y: 'ieIU9mcfaZwAW5b3WgJkIRgddymG_ckcZ0n1XjbEIvc',
		},
	],
};

const ALLOWED_ORIGINS = new Set(['https://m.rocksky.app', 'https://rocksky.app']);

function corsHeaders(origin: string | null): Record<string, string> {
	const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://m.rocksky.app';
	return {
		'Access-Control-Allow-Origin': allowed,
		'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
		'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
		'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
		'Access-Control-Max-Age': '86400',
	};
}

// Hashed build assets. The Pages projects answer a missing file with the SPA
// index as a 200, and a service worker precaching that stores the HTML as the
// stylesheet for good (the browser cache being cleared does not touch it). An
// asset that comes back as HTML is a miss and must say so.
const ASSET_PATH = /\.(css|js|mjs|map|json|wasm|woff2?|ttf|png|jpe?g|gif|svg|ico|webmanifest)$/i;

function assetMissAs404(request: Request, response: Response): Response {
	const pathname = new URL(request.url).pathname;
	if (!ASSET_PATH.test(pathname) || !isHtmlResponse(response)) return response;
	return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
}

function withCors(response: Response, origin: string | null): Response {
	const headers = new Headers(response.headers);
	for (const [k, v] of Object.entries(corsHeaders(origin))) headers.set(k, v);
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const proxy = {
	async fetch(request, env, ctx): Promise<Response> {
		const url = new URL(request.url);
		const origin = request.headers.get('Origin');
		const association = appLinkResponse(url.pathname, env as AppLinkEnvironment);
		if (association) return association;
		let redirectToApi = false;

		// Handle CORS preflight
		if (request.method === 'OPTIONS') {
			return new Response(null, { status: 204, headers: corsHeaders(origin) });
		}

		const landingAsset = await proxyLandingAsset(request);
		if (landingAsset) return landingAsset;

		// /privacy is a real page in web and web-mobile, so it is NOT redirected.
		// Only the alternate spelling is, for links that guessed the other name.
		if (url.pathname === '/privacy-policy') {
			const privacy = new URL(request.url);
			privacy.pathname = '/privacy';
			return Response.redirect(privacy.toString(), 301);
		}

		// Serve rockbox-wasm runtime assets (audio worklet + decoder worker + the
		// wasm-embedded core) from the web deployment, where the Vite build ships
		// them at /rockbox/*. The current package is single-threaded with the wasm
		// embedded (Emscripten SINGLE_FILE), so it needs NO SharedArrayBuffer and
		// NO COOP/COEP — and the assets are versioned with the app rather than a
		// separately-maintained CDN/R2 bucket. Match the /rockbox/ path prefix
		// only (not any path merely containing "rockbox", e.g. the
		// app.rocksky.rockbox.* XRPC endpoints).
		if (url.pathname.startsWith('/rockbox/')) {
			const assetUrl = new URL(request.url);
			assetUrl.host = 'rocksky.pages.dev';
			assetUrl.hostname = 'rocksky.pages.dev';
			const assetRes = await fetch(assetUrl, request);
			const headers = new Headers(assetRes.headers);
			headers.set('Access-Control-Allow-Origin', '*');
			return new Response(assetRes.body, { status: assetRes.status, headers });
		}

		const API_ROUTES = ['/login', '/profile', '/token', '/now-playing', '/ws', '/oauth-client-metadata.json', '/jwks.json'];

		console.log('Request URL:', url.pathname, url.pathname === '/client-metadata.json');

		if (url.pathname === '/oauth-client-metadata.json') {
			return Response.json(metadata);
		}

		if (url.pathname === '/jwks.json') {
			return Response.json(jwks);
		}

		if (
			API_ROUTES.includes(url.pathname) ||
			url.pathname.startsWith('/personal-spaces/') ||
			url.pathname.startsWith('/actor-profile/') ||
			url.pathname.startsWith('/oauth/callback') ||
			url.pathname.startsWith('/users') ||
			url.pathname.startsWith('/albums') ||
			url.pathname.startsWith('/artists') ||
			url.pathname.startsWith('/tracks') ||
			url.pathname.startsWith('/scrobbles') ||
			url.pathname.startsWith('/likes') ||
			url.pathname.startsWith('/spotify') ||
			url.pathname.startsWith('/dropbox/oauth/callback') ||
			url.pathname.startsWith('/googledrive/oauth/callback') ||
			url.pathname.startsWith('/dropbox/files') ||
			url.pathname.startsWith('/dropbox/file') ||
			url.pathname.startsWith('/googledrive/files') ||
			url.pathname.startsWith('/dropbox/login') ||
			url.pathname.startsWith('/googledrive/login') ||
			url.pathname.startsWith('/dropbox/join') ||
			url.pathname.startsWith('/googledrive/join') ||
			url.pathname.startsWith('/search') ||
			url.pathname.startsWith('/public/scrobbles') ||
			url.pathname.startsWith('/notifications') ||
			url.pathname.startsWith('/uploads')
		) {
			redirectToApi = true;
		}

		if (redirectToApi) {
			const proxyUrl = new URL(request.url);
			proxyUrl.host = 'api.rocksky.app';
			proxyUrl.hostname = 'api.rocksky.app';
			// Bypass the Cloudflare edge cache for API-proxied routes (OAuth
			// callbacks, tokens, dynamic data) so a stale response — e.g. a 404
			// from before a deploy — is never served.
			const apiRes = await fetch(new Request(proxyUrl, request), { cf: { cacheTtl: 0, cacheEverything: false } });
			const res = withCors(apiRes, origin);
			// Also tell the browser/intermediaries not to store the response.
			res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
			res.headers.delete('Expires');
			res.headers.delete('ETag');
			return res;
		}

		const homepage = await proxyHomepage(request);
		if (homepage) return homepage;

		if (isMobileRequest(request)) {
			const mobileUrl = new URL(request.url);
			mobileUrl.host = 'm.rocksky.app';
			mobileUrl.hostname = 'm.rocksky.app';
			const htmlRes = assetMissAs404(request, await fetch(mobileUrl, request));
			if (!htmlRes.ok || !isHtmlResponse(htmlRes)) {
				return withCors(htmlRes, origin);
			}

			const og = await fetchOgData(url, request);
			if (!og) return htmlRes;
			const headers = new Headers(htmlRes.headers);
			headers.set('cache-control', 'public, max-age=300');

			const rewritten = new HTMLRewriter()
				.on('head title', new StripMeta())
				.on('meta[name="description"]', new StripMeta())
				.on('meta[property^="og:"]', new StripMeta())
				.on('meta[name^="twitter:"]', new StripMeta())
				.on('head', new HeadMeta(og))
				.transform(htmlRes);

			return new Response(rewritten.body, { status: htmlRes.status, headers });
		}

		const proxyUrl = new URL(request.url);
		proxyUrl.host = 'rocksky.pages.dev';
		proxyUrl.hostname = 'rocksky.pages.dev';
		const htmlRes = assetMissAs404(request, await fetch(proxyUrl, request));
		if (!htmlRes.ok || !isHtmlResponse(htmlRes)) {
			return withCors(htmlRes, origin);
		}

		const og = await fetchOgData(url, request);
		if (!og) return htmlRes;

		const headers = new Headers(htmlRes.headers);
		headers.set('cache-control', 'public, max-age=300');

		const rewritten = new HTMLRewriter()
			.on('head title', new StripMeta())
			.on('meta[name="description"]', new StripMeta())
			.on('meta[property^="og:"]', new StripMeta())
			.on('meta[name^="twitter:"]', new StripMeta())
			.on('head', new HeadMeta(og))
			.transform(htmlRes);

		return new Response(rewritten.body, { status: htmlRes.status, headers });
	},
} satisfies ExportedHandler<Env>;

export default {
	async fetch(request, env, ctx) {
		return iosAppNavigation(request, await proxy.fetch(request, env, ctx));
	},
} satisfies ExportedHandler<Env>;
