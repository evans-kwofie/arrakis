import { loadSpotifySdk, spotifyUri, type SpotifyPlayback, type SpotifyPlayer, type SpotifySDK } from './spotifySdk';
export type SpotifyProfile = { id: string; name: string; premium: boolean | null };
export type SpotifyPlaylist = { id: string; name: string; uri: string };
type AccountStatus = { profile: SpotifyProfile | null; remembered: boolean };
type PlaylistPage = { items: SpotifyPlaylist[]; more: boolean; offset: number };
export type SpotifySnapshot = {
  profile: SpotifyProfile | null; remembered: boolean; connecting: boolean; restoring: boolean;
  playerStatus: 'idle' | 'loading' | 'ready' | 'unavailable'; playback: SpotifyPlayback | null;
  playlists: SpotifyPlaylist[]; morePlaylists: boolean; loadingPlaylists: boolean; busy: boolean; volume: number; error: string;
};
type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const initial = (): SpotifySnapshot => ({ profile: null, remembered: false, connecting: false, restoring: false, playerStatus: 'idle', playback: null, playlists: [], morePlaylists: false, loadingPlaylists: false, busy: false, volume: .35, error: '' });
const message = (error: unknown) => error instanceof Error ? error.message : typeof error === 'string' ? error : 'Spotify couldn’t complete that action. Try again.';

// Owns one SDK device per reader. UI collapse never creates or disconnects it.
export class SpotifyController {
  snapshot = initial();
  private disposed = false;
  private player?: SpotifyPlayer;
  private deviceId?: string;
  private generation = 0;
  private accountGeneration = 0;
  private offset = 0;
  private readinessTimer?: ReturnType<typeof setTimeout>;
  constructor(private clientId: string, private invoke: Invoke, private update: (snapshot: SpotifySnapshot) => void, private loadSDK: () => Promise<SpotifySDK> = loadSpotifySdk) {}
  private patch(patch: Partial<SpotifySnapshot>) { if (!this.disposed) { this.snapshot = { ...this.snapshot, ...patch }; this.update(this.snapshot); } }
  private args(extra = {}) { return { clientId: this.clientId, ...extra }; }
  private stopDevice() {
    this.generation++; clearTimeout(this.readinessTimer);
    this.player?.disconnect(); this.player = undefined; this.deviceId = undefined;
  }
  async restore() {
    const generation = ++this.accountGeneration;
    this.patch({ restoring: true, error: '' });
    try { const status = await this.invoke<AccountStatus>('spotify_status', this.args()); if (!this.disposed && generation === this.accountGeneration) await this.accept(status); }
    catch (error) { if (generation === this.accountGeneration) this.patch({ error: message(error) }); }
    finally { if (generation === this.accountGeneration) this.patch({ restoring: false }); }
  }
  private async accept(status: AccountStatus) {
    this.stopDevice(); this.offset = 0;
    this.patch({ ...status, playlists: [], morePlaylists: false, playback: null, playerStatus: 'idle' });
    if (status.profile && status.profile.premium !== false) { void this.loadPlaylists(); await this.startPlayer(); }
  }
  async connect() {
    if (this.snapshot.connecting) return;
    const generation = ++this.accountGeneration;
    this.patch({ connecting: true, restoring: false, error: '' });
    try { const status = await this.invoke<AccountStatus>('spotify_connect', this.args()); if (!this.disposed && generation === this.accountGeneration) await this.accept(status); }
    catch (error) { if (generation === this.accountGeneration) this.patch({ error: message(error) }); }
    finally { if (generation === this.accountGeneration) this.patch({ connecting: false }); }
  }
  async cancel() {
    this.accountGeneration++;
    this.patch({ connecting: false });
    try { await this.invoke('spotify_cancel'); } catch (error) { this.patch({ error: message(error) }); }
  }
  async disconnect() {
    this.accountGeneration++; this.stopDevice(); this.offset = 0;
    this.patch({ ...initial(), busy: true });
    try { await this.invoke('spotify_disconnect', this.args()); }
    catch (error) { this.patch({ error: message(error) }); }
    finally { this.patch({ busy: false }); }
  }
  async startPlayer() {
    if (!this.snapshot.profile || this.snapshot.profile.premium === false) return;
    this.stopDevice(); const generation = this.generation;
    const current = () => !this.disposed && generation === this.generation;
    this.patch({ playerStatus: 'loading', busy: false, error: '' });
    try {
      const sdk = await this.loadSDK(); if (!current()) return;
      const player = new sdk.Player({ name: 'Arrakis Reading Radio', volume: this.snapshot.volume, getOAuthToken: (callback) => {
        void this.invoke<string>('spotify_access_token', this.args()).then((token) => { if (current()) callback(token); }).catch((error) => { if (current()) { this.patch({ error: message(error), playerStatus: 'unavailable', busy: false }); this.stopDevice(); } });
      }});
      this.player = player;
      const fail = (error: string) => { if (current()) { this.patch({ playerStatus: 'unavailable', busy: false, error }); this.stopDevice(); } };
      player.addListener('ready', ({ device_id }) => { if (current()) { clearTimeout(this.readinessTimer); this.deviceId = device_id; this.patch({ playerStatus: 'ready', error: '', profile: this.snapshot.profile ? { ...this.snapshot.profile, premium: true } : null }); } });
      player.addListener('not_ready', () => fail('Spotify lost this player’s connection. Reconnect the player to continue.'));
      player.addListener('player_state_changed', (playback) => { if (current()) this.patch({ playback }); });
      player.addListener('initialization_error', () => fail('Spotify is connected, but this device’s playback engine cannot play protected Spotify audio inside Arrakis.'));
      player.addListener('authentication_error', () => fail('Spotify couldn’t authorize this player. Disconnect and connect your account again.'));
      player.addListener('account_error', () => { if (current() && this.snapshot.profile) this.patch({ profile: { ...this.snapshot.profile, premium: false } }); fail('Spotify Premium is required for music playback in Arrakis.'); });
      player.addListener('playback_error', () => { if (current()) this.patch({ error: 'Spotify couldn’t play this selection. Try another track or playlist.' }); });
      player.addListener('autoplay_failed', () => { if (current()) this.patch({ error: 'Press Play to allow Spotify audio on this device.' }); });
      this.readinessTimer = setTimeout(() => fail('Spotify’s player did not become ready. Check your connection and reconnect the player.'), 20000);
      const connected = await player.connect();
      if (!current()) { player.disconnect(); return; }
      if (!connected) fail('Spotify’s player could not connect on this device.');
    } catch (error) { if (current()) { this.patch({ playerStatus: 'unavailable', busy: false, error: message(error) }); this.stopDevice(); } }
  }
  async loadPlaylists(more = false) {
    if (this.snapshot.loadingPlaylists || !this.snapshot.profile || this.snapshot.profile.premium === false) return;
    const generation = this.accountGeneration;
    this.patch({ loadingPlaylists: true });
    try {
      const page = await this.invoke<PlaylistPage>('spotify_playlists', this.args({ offset: more ? this.offset : 0 }));
      if (generation !== this.accountGeneration || this.disposed) return;
      this.offset = page.offset;
      const items = more ? [...this.snapshot.playlists, ...page.items] : page.items;
      this.patch({ playlists: [...new Map(items.map(item => [item.id, item])).values()], morePlaylists: page.more });
    } catch (error) { if (generation === this.accountGeneration) this.patch({ error: message(error) }); }
    finally { if (generation === this.accountGeneration) this.patch({ loadingPlaylists: false }); }
  }
  async play(uri: string): Promise<boolean> {
    const valid = spotifyUri(uri);
    if (!valid) { this.patch({ error: 'Paste a Spotify track, album or playlist link.' }); return false; }
    const player = this.player; const deviceId = this.deviceId; const generation = this.generation;
    if (!player || !deviceId || this.snapshot.playerStatus !== 'ready') { this.patch({ error: 'Wait for Spotify’s player to connect, then try again.' }); return false; }
    if (this.snapshot.busy) return false;
    this.patch({ busy: true, error: '' });
    try {
      await player.activateElement();
      if (generation !== this.generation || this.disposed) return false;
      await this.invoke('spotify_play', this.args({ deviceId, uri: valid }));
      return generation === this.generation && !this.disposed;
    } catch (error) { if (generation === this.generation) this.patch({ error: message(error) }); return false; }
    finally { if (generation === this.generation) this.patch({ busy: false }); }
  }
  async control(action: 'toggle' | 'pause' | 'next' | 'previous' | 'seek' | 'volume', value = 0) {
    const player = this.player; const generation = this.generation;
    if (!player || !this.deviceId || this.snapshot.busy) return;
    try {
      if (action === 'toggle') { await player.activateElement(); if (generation !== this.generation) return; await player.togglePlay(); }
      if (action === 'pause') await player.pause();
      if (action === 'next') await player.nextTrack();
      if (action === 'previous') await player.previousTrack();
      if (action === 'seek') await player.seek(Math.max(0, Math.min(value, this.snapshot.playback?.duration ?? 0)));
      if (action === 'volume') { const volume = Math.max(0, Math.min(value, 1)); this.patch({ volume }); await player.setVolume(volume); }
    } catch { if (generation === this.generation) this.patch({ error: 'Spotify couldn’t update playback. Try again.' }); }
  }
  async pauseForExternalAudio() {
    const player = this.player, generation = this.generation;
    if (!player) return;
    this.patch({ busy: true });
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([player.pause(), new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('Pause timed out')), 2000); })]);
      if (generation === this.generation && this.snapshot.playback) this.patch({ playback: { ...this.snapshot.playback, paused: true } });
    } catch {
      // Disconnect as a fallback so an SDK failure cannot leave music playing.
      if (generation === this.generation) this.stopPlayback();
    } finally {
      clearTimeout(timeout);
      if (generation === this.generation) this.patch({ busy: false });
    }
  }
  stopPlayback() { this.stopDevice(); this.patch({ playerStatus: 'idle', playback: null, busy: false }); }
  dispose() {
    if (this.snapshot.connecting) void this.invoke('spotify_cancel').catch(() => {});
    this.disposed = true; this.accountGeneration++; this.stopDevice();
  }
}
