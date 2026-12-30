'use strict';
// Ingenieur : voix, micro, musique.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const fs = require('fs');
const path = require('path');
const { send, fail, serveFile, readBody } = require('../../core/http');
const { CFG, store } = require('../etat');
const { ENG, engLog, champFacts, playerFirstName, MICSTT } = require('../ingenieur');

module.exports = async function (req, res, url) {
  const p = url.pathname;
  if (p === '/api/voices') return require('../../voice').listVoices(list => {
    let used = '';
    try { const m = fs.readFileSync(path.join(require('../../voice').voiceDir(CFG.acRoot), 'index.ini'), 'utf8').match(/^VOICE=[\d.]+\|(.*)$/m); used = m ? m[1].trim() : ''; } catch (e) { /* */ }
    send(res, 200, { list, used, natural: list.some(v => /natural|neural/i.test(v.name) && /^fr/i.test(v.culture)) });
  });
  if (p === '/api/voice-sample') {
    const f = await ENG.sample(url.searchParams.get('voice'), !!url.searchParams.get('commentateur'));
    if (!f) return fail(res, 'Voix indisponible (Internet ? Python ?)', 503);
    return serveFile(res, f, req);
  }
  if (p === '/api/engineer' && req.method === 'POST') {
    const b = await readBody(req);
    const gs = store.settings() || {};
    engLog('question ' + JSON.stringify(String(b.q || '').slice(0, 200)));
    const prof0 = store.profile() || {};
    try { const rr = await ENG.ask(b.q, String(b.facts || '') + (b.race ? '\n' + champFacts(b.order, !!b.final) : ''), { player: { name: playerFirstName(), number: prof0.number || '' }, mate: b.voice === 'mate', mode: b.mode === 'local' ? 'local' : 'auto', cfg: gs.engineerApiUrl ? { url: gs.engineerApiUrl, key: gs.engineerApiKey, model: gs.engineerApiModel } : null }); engLog('reponse ' + JSON.stringify(rr).slice(0, 400)); return send(res, 200, rr); }
    catch (e) { engLog('erreur IA ' + String(e && e.message || e).slice(0, 400)); return send(res, 200, { error: String(e && e.message || e) }); }
  }
  // micro de l'ingenieur (Whisper) : start / stop -> texte
  if (p === '/api/say' && req.method === 'POST') { const b = await readBody(req); const v = await ENG.say(String(b.text || '').slice(0, 400), !!b.mate, !!b.sansSecours); engLog('voix simple ' + (v ? 'ok' : 'echec')); return send(res, 200, v || { error: 'voix indisponible' }); }
  if (p === '/api/commentaire' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, { voix: await ENG.commentaire(b.textes, store.settings().voixCommentateur) }); }
  if (p === '/api/presentation/jeu' && req.method === 'POST') return send(res, 200, require('../../grilleenjeu').jeu(await readBody(req)));
  if (p === '/api/presentation/launcher' && req.method === 'POST') return send(res, 200, require('../../grilleenjeu').launcher(await readBody(req)));
  if (p === '/api/voix/preparer' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, ENG.words(b.texts)); }
  if (p === '/api/mic/start' && req.method === 'POST') { const r = Object.assign(await MICSTT.start(), MICSTT.state()); engLog('micro start ' + JSON.stringify(r)); return send(res, 200, r); }
  if (p === '/api/mic/stop' && req.method === 'POST') { const b = await readBody(req); const r = await MICSTT.stop(b.prompt); engLog('micro stop ' + JSON.stringify(r)); return send(res, 200, r); }
  if (p === '/api/mic/state') { return send(res, 200, MICSTT.state()); }
  // touches multimedia (musique suivante / precedente / pause) : marche avec Apple Music, Spotify, etc.
  if (p === '/api/media' && req.method === 'POST') {
    const b = await readBody(req);
    const vk = { next: 0xB0, prev: 0xB1, playpause: 0xB3 }[b.action];
    if (!vk) return send(res, 400, { error: 'action inconnue' });
    if (process.platform !== 'win32') return send(res, 200, { ok: false, error: 'Windows uniquement' });
    const ps = "Add-Type -Namespace W -Name K -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte v, byte s, int f, int e);';[W.K]::keybd_event([byte]" + vk + ",0,0,0);Start-Sleep -Milliseconds 40;[W.K]::keybd_event([byte]" + vk + ",0,2,0)";
    const c = require('child_process').spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true });
    let done = false; const fin = ok => { if (!done) { done = true; try { send(res, 200, { ok }); } catch (e) { /* */ } } };
    engLog('musique ' + b.action);
    c.on('error', () => fin(false)); c.on('exit', code => { engLog('musique ' + b.action + ' -> ' + code); fin(code === 0); }); setTimeout(() => { try { c.kill(); } catch (e) { /* */ } fin(false); }, 8000);
    return;
  }
  if (p === '/api/musique/titre' && req.method === 'POST') return send(res, 200, require('../../lecteur').titre()); // morceau en cours (lecteur.lua)
  // son de l'appli de musique seule (lecteur.lua) : source = nom donne par Windows, pas = points en plus ou en moins, 0 = lire
  if (p === '/api/musique/volume' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, await require('../../lecteur').volume(b.source, b.pas)); }
  return false;
};
