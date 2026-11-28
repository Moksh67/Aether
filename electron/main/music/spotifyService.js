// Optional Spotify integration architecture (local-first music remains completely independent).
// Uses official OAuth 2.0 PKCE + Web API boundaries only — never scrapes Spotify/YouTube Music
// and never bypasses Spotify Premium playback restrictions.

export function createSpotifyArchitectureService() {
  let clientConfig = {
    clientId: null,
    connected: false,
    accountDisplayName: null,
  };

  function getStatus() {
    return {
      configured: Boolean(clientConfig.clientId),
      connected: clientConfig.connected,
      accountDisplayName: clientConfig.accountDisplayName,
      mode: 'local_first',
      supportedCapabilities: [
        'Official OAuth 2.0 PKCE architecture ready (no password storage)',
        'Supported Spotify Web API scopes: user-read-private, playlist-read-private, user-read-playback-state',
      ],
      limitations: [
        'Local MP3/WAV/OGG/M4A playback works independently without a Spotify account.',
        'Spotify remote playback control requires an active Spotify Premium account and official OAuth Client ID.',
        'Scraping Spotify or YouTube Music is intentionally disallowed.',
      ],
    };
  }

  function configureClient({ clientId }) {
    if (typeof clientId !== 'string' || !clientId.trim()) {
      return { ok: false, error: 'Spotify Client ID cannot be empty.' };
    }
    clientConfig = {
      ...clientConfig,
      clientId: clientId.trim(),
    };
    return { ok: true, status: getStatus() };
  }

  function disconnect() {
    clientConfig = {
      clientId: null,
      connected: false,
      accountDisplayName: null,
    };
    return { ok: true, status: getStatus() };
  }

  return {
    getStatus,
    configureClient,
    disconnect,
  };
}
