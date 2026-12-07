import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';
const transpile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const sdkUrl = moduleUrl(transpile(await readFile(new URL('../src/reader/spotify/spotifySdk.ts', import.meta.url), 'utf8')));
const source = transpile(await readFile(new URL('../src/reader/spotify/SpotifyController.ts', import.meta.url), 'utf8')).replace(/(['"])\.\/spotifySdk\1/g, JSON.stringify(sdkUrl));
const { SpotifyController } = await import(moduleUrl(source));
const { spotifyUri } = await import(sdkUrl);
const id = '11dFghVXANMlKmJXsNCbNl', uri = `spotify:track:${id}`;
const account = premium => ({ profile: { id: 'account', name: 'Reader', premium }, remembered: true });
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => {resolve=a;reject=b;});return {promise,resolve,reject}; };
const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture({ status = account(true), native, load } = {}) {
  const calls=[], players=[];
  class Player {
    constructor(options){this.options=options;this.events={};this.paused=true;this.position=45000;this.disconnects=0;players.push(this);}
    addListener(name,callback){this.events[name]=callback;return true;}
    emit(name,data){this.events[name]?.(data);}
    async connect(){this.emit('ready',{device_id:'device_1'});return true;}
    disconnect(){this.disconnects++;}
    async activateElement(){calls.push(['activate']);}
    state(){return {paused:this.paused,position:this.position,duration:180000,track_window:{current_track:{uri,name:'Quiet track',artists:[{name:'Artist'}],album:{name:'Album',images:[]}}}};}
    async pause(){this.paused=true;this.emit('player_state_changed',this.state());}
    async togglePlay(){this.paused=!this.paused;this.emit('player_state_changed',this.state());}
    async nextTrack(){calls.push(['next']);}
    async previousTrack(){calls.push(['previous']);}
    async seek(value){this.position=value;this.emit('player_state_changed',this.state());}
    async setVolume(value){calls.push(['volume',value]);}
  }
  const sdk = {Player};
  const invoke = async(command,args)=>{
    calls.push([command,args]);
    const custom = native?.(command,args); if(custom!==undefined) return custom;
    if(command==='spotify_status'||command==='spotify_connect')return status;
    if(command==='spotify_playlists')return {items:[{id,name:'Reading',uri:`spotify:playlist:${id}`}],more:false,offset:50};
    if(command==='spotify_access_token')return 'test-access-token';
    if(command==='spotify_play'){players.at(-1).paused=false;players.at(-1).emit('player_state_changed',players.at(-1).state());}
  };
  const client = new SpotifyController('a'.repeat(32),invoke,()=>{},load??(async()=>sdk));
  return {client,calls,players,sdk};
}
test('Spotify input accepts official content URLs and rejects unrelated links',()=>{
  assert.equal(spotifyUri(`https://open.spotify.com/intl-en/track/${id}?si=123`),uri);
  assert.equal(spotifyUri(`https://open.spotify.com/embed/track/${id}`),uri);
  assert.equal(spotifyUri(uri),uri);
  for(const input of [`https://open.spotify.com.evil.example/track/${id}`,`javascript:spotify:track:${id}`,'spotify:track:short'])assert.equal(spotifyUri(input),undefined);
});
test('no saved login does not load a playback device',async()=>{const f=fixture({status:{profile:null,remembered:false}});try{await f.client.restore();assert.equal(f.players.length,0);assert.equal(f.client.snapshot.profile,null);}finally{f.client.dispose();}});
test('missing deprecated product field is verified by the SDK rather than rejecting the user',async()=>{const f=fixture({status:account(null)});try{await f.client.restore();assert.equal(f.client.snapshot.profile.premium,true);assert.equal(f.client.snapshot.playerStatus,'ready');}finally{f.client.dispose();}});
test('known free accounts do not attempt music playback',async()=>{const f=fixture({status:account(false)});try{await f.client.restore();assert.equal(f.players.length,0);assert.equal(await f.client.play(uri),false);}finally{f.client.dispose();}});
test('SDK access-token callback requests a fresh native token each time',async()=>{const f=fixture();try{await f.client.restore();let tokens=[];f.players[0].options.getOAuthToken(t=>tokens.push(t));await settle();f.players[0].options.getOAuthToken(t=>tokens.push(t));await settle();assert.equal(tokens.length,2);assert.equal(f.calls.filter(c=>c[0]==='spotify_access_token').length,2);}finally{f.client.dispose();}});
test('play activates the same device; pause/resume and seeking preserve its identity and position',async()=>{const f=fixture();try{await f.client.restore();assert.equal(await f.client.play(uri),true);assert(f.calls.findIndex(c=>c[0]==='activate')<f.calls.findIndex(c=>c[0]==='spotify_play'));const play=f.calls.find(c=>c[0]==='spotify_play');assert.equal(play[1].uri,uri);assert.equal(play[1].deviceId,'device_1');await f.client.control('pause');await f.client.control('toggle');assert.equal(f.client.snapshot.playback.position,45000);assert.equal(f.client.snapshot.playback.paused,false);await f.client.control('seek',60000);assert.equal(f.client.snapshot.playback.position,60000);assert.equal(f.players.length,1);assert.equal(f.players[0].disconnects,0);}finally{f.client.dispose();}});
test('device failure is explicit and never represented as connected playback',async()=>{const f=fixture();try{await f.client.restore();f.players[0].emit('initialization_error',{message:'DRM failure'});assert.equal(f.client.snapshot.playerStatus,'unavailable');assert.match(f.client.snapshot.error,/cannot play protected/);assert(f.client.snapshot.profile);assert.equal(f.players[0].disconnects,1);}finally{f.client.dispose();}});
test('SDK account rejection updates Premium eligibility',async()=>{const f=fixture();try{await f.client.restore();f.players[0].emit('account_error',{message:'Premium required'});assert.equal(f.client.snapshot.profile.premium,false);assert.equal(f.client.snapshot.playerStatus,'unavailable');}finally{f.client.dispose();}});
test('cancelled sign-in ignores a late authorization result',async()=>{const pending=deferred();const f=fixture({native:command=>command==='spotify_connect'?pending.promise:undefined});try{const connecting=f.client.connect();await f.client.cancel();pending.resolve(account(true));await connecting;assert.equal(f.client.snapshot.profile,null);assert.equal(f.players.length,0);assert.equal(f.client.snapshot.connecting,false);}finally{f.client.dispose();}});
test('disposed reader cannot create a late-loading SDK player',async()=>{const pending=deferred();const f=fixture({load:()=>pending.promise});const restoring=f.client.restore();await settle();f.client.dispose();pending.resolve(f.sdk);await restoring;assert.equal(f.players.length,0);});
test('disconnect clears local state and ignores pending playlist responses',async()=>{const pending=deferred();const f=fixture({native:command=>command==='spotify_playlists'?pending.promise:undefined});try{await f.client.restore();await f.client.disconnect();pending.resolve({items:[{id,name:'stale',uri}],more:false,offset:50});await settle();assert.equal(f.client.snapshot.profile,null);assert.deepEqual(f.client.snapshot.playlists,[]);assert(f.calls.some(c=>c[0]==='spotify_disconnect'));assert.equal(f.players[0].disconnects,1);}finally{f.client.dispose();}});
test('switching to YouTube stops the Spotify device and reconnect can create a new one',async()=>{const f=fixture();try{await f.client.restore();await f.client.play(uri);f.client.stopPlayback();assert.equal(f.players[0].disconnects,1);assert.equal(f.client.snapshot.playerStatus,'idle');await f.client.startPlayer();assert.equal(f.players.length,2);f.players[0].emit('ready',{device_id:'stale'});await f.client.play(uri);assert.equal(f.calls.filter(c=>c[0]==='spotify_play').at(-1)[1].deviceId,'device_1');}finally{f.client.dispose();}});
test('SDK load failures can be retried',async()=>{let attempts=0;let f;f=fixture({load:async()=>{if(!attempts++)throw Error('offline');return f.sdk;}});try{await f.client.restore();assert.equal(f.client.snapshot.playerStatus,'unavailable');await f.client.startPlayer();assert.equal(f.client.snapshot.playerStatus,'ready');}finally{f.client.dispose();}});
test('native errors are surfaced without falsely reporting success',async()=>{const f=fixture({native:command=>command==='spotify_play'?Promise.reject('Spotify denied playback.'):undefined});try{await f.client.restore();assert.equal(await f.client.play(uri),false);assert.equal(f.client.snapshot.busy,false);assert.match(f.client.snapshot.error,/denied playback/);}finally{f.client.dispose();}});

test('external audio pauses Spotify without disconnecting or resetting position',async()=>{
  const f=fixture();try{await f.client.restore();await f.client.play(uri);const player=f.players[0];await f.client.pauseForExternalAudio();assert.equal(player.paused,true);assert.equal(player.position,45000);assert.equal(player.disconnects,0);assert.equal(f.client.snapshot.busy,false);await f.client.control('toggle');assert.equal(player.paused,false);}finally{f.client.dispose();}
});
test('external audio disconnects Spotify if pausing fails',async()=>{
  const f=fixture();try{await f.client.restore();await f.client.play(uri);const player=f.players[0];player.pause=async()=>{throw Error('device lost');};await f.client.pauseForExternalAudio();assert.equal(player.disconnects,1);assert.equal(f.client.snapshot.playerStatus,'idle');assert.equal(f.client.snapshot.busy,false);}finally{f.client.dispose();}
});
