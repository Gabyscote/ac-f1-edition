'use strict';
// Reglages des apps CSP liees aux regles F1 (DRS, VSC, Safety Car) + diagnostic de l'installation
const fs = require('fs');
const path = require('path');
const U = require('./util');
const P = require('./partage'); // chaque fichier corrige garde sa version d'origine pour les courses lancees hors du launcher

function patchVar(file, re, value) {
  if (!U.exists(file)) return { ok: false, reason: 'absent' };
  const txt = P.lire(file);
  if (!re.test(txt)) return { ok: false, reason: 'variable introuvable' };
  const out = txt.replace(re, (m, a, b) => a + value);
  if (out === txt) return { ok: true, changed: false };
  const bak = file + '.bak_f1e';
  if (!U.exists(bak)) fs.writeFileSync(bak, txt, 'utf8');
  P.ecrire(file, out);
  return { ok: true, changed: true };
}

// Regles F1 de l'epoque -> apps de Nuzzi
function applyF1Rules(acRoot, rules) {
  const lua = path.join(acRoot, 'apps', 'lua');
  const res = {};
  try { res.scFix = patchFiaApp(acRoot); } catch (e) { res.scFix = { ok: false, reason: e.message }; }
  try { res.redFix = patchFiaRed(acRoot); } catch (e) { res.redFix = { ok: false, reason: e.message }; }
  try { res.dcFix = patchFiaDirection(acRoot); } catch (e) { res.dcFix = { ok: false, reason: e.message }; }
  try { res.drsFix = patchDrsApp(acRoot); } catch (e) { res.drsFix = { ok: false, reason: e.message }; }
  try { res.cmrt = patchCmrt(acRoot); } catch (e) { res.cmrt = { ok: false, reason: e.message }; }
  try { res.ers = patchBatteryApp(acRoot); } catch (e) { res.ers = { ok: false, reason: e.message }; }
  if (rules.drsLap != null) {
    res.drs = patchVar(path.join(lua, 'Nuzzis_FIA_DRS_App', 'Nuzzis_FIA_DRS_App.lua'), /(local\s+lapDrsBecomesEnabledOn\s*=\s*)(\d+)/, String(Math.max(1, Math.round(rules.drsLap))));
  }
  if (rules.vsc != null) {
    res.vsc = patchVar(path.join(lua, 'Nuzzis_FIA_App', 'Nuzzis_FIA_App.lua'), /(local\s+virtualSafetyCarEnabled\s*=\s*)(true|false)/, rules.vsc ? 'true' : 'false');
  }
  if (rules.sc != null) {
    res.sc = patchVar(path.join(lua, 'Nuzzis_FIA_App', 'Nuzzis_FIA_App.lua'), /(local\s+safetyCarEnabled\s*=\s*)(true|false)/, rules.sc ? 'true' : 'false');
  }
  return res;
}


// ERS des IA : gere par Gaby_Strategie_IA (ers.lua). La gestion de Nuzzis AI Battery Control App est coupee (le KERS a bouton
// des anciennes voitures reste a Nuzzi) : elle laissait les IA a 1-10 % de batterie toute la course.
function patchBatteryApp(acRoot) {
  const file = path.join(acRoot, 'apps', 'lua', 'Nuzzis_AI_Battery_Control_App', 'Nuzzis_AI_Battery_Control_App.lua');
  const own = path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'ers.lua');
  if (!U.exists(file)) return { ok: false, reason: 'absent' };
  let t = P.lire(file);
  if (/F1E : ERS des IA/.test(t)) return { ok: true, changed: false };
  if (!U.exists(own)) return { ok: false, reason: 'ers.lua absent' };
  const re = /^([ \t]*)ManageAllAiErs\(dt\)[ \t]*(\r?)$/m;
  if (!re.test(t)) return { ok: false, reason: 'bloc introuvable' };
  const bak = file + '.bak_f1e';
  if (!U.exists(bak)) fs.writeFileSync(bak, t, 'utf8');
  t = t.replace(re, '$1-- F1E : ERS des IA gere par Gaby_Strategie_IA (ers.lua)$2\n$1-- ManageAllAiErs(dt)$2');
  P.ecrire(file, t);
  return { ok: true, changed: true };
}

// ------------------------------------------------------------------ CMRT HUD : toutes les modifications AC F1 Edition
// Chaque fichier est reconstruit a partir de son original (.bak_f1e) avec la version courante des corrections : une mise a jour
// du HUD ou de ces corrections s'applique proprement. Si un bloc n'est plus trouve (HUD mis a jour), ce fichier est laisse tel quel.
const CMRT_VER = 'F1E_CMRT_V23';
const CMRT_SNIP = n => fs.readFileSync(path.join(__dirname, 'cmrt', n), 'utf8').replace(/\r?\n/g, '\n');
function cmrtFile(acRoot, rel, transform) {
  const file = path.join(acRoot, 'apps', 'lua', 'CMRT-Complete-HUD', ...rel.split('/'));
  if (!U.exists(file)) return 'absent';
  const bak = file + '.bak_f1e';
  let cur = P.lire(file);
  if (cur.includes(CMRT_VER)) return 'ok';
  if (!U.exists(bak) || !P.MARQUES.test(cur)) fs.writeFileSync(bak, cur, 'utf8'); // sans marque : HUD neuf ou mis a jour par le joueur
  const orig = fs.readFileSync(bak, 'utf8');
  const nl = orig.includes('\r\n') ? '\r\n' : '\n';
  const out = transform(orig, nl);
  if (!out) return 'introuvable';
  P.ecrire(file, out);
  return 'modifié';
}
function patchCmrt(acRoot) {
  const r = {};
  const rep = (txt, re, by) => (re.test(txt) ? txt.replace(re, by) : null);
  // feux de depart : ceux du jeu s'affichaient derriere ceux du HUD ; on garde ceux du HUD (s'ils sont coupes dans ses reglages, ceux du jeu reviennent)
  r.feux = cmrtFile(acRoot, 'fullscreen/first.lua', (t, nl) => rep(t, /(local function race_startup_animation\(\)\r?\n)/, [
    'local f1eFeux = nil -- ' + CMRT_VER + ' : etat des feux du jeu',
    '$1    local f1eVoulu = SemaphoresEnabled ~= false',
    '    if f1eFeux ~= f1eVoulu then f1eFeux = f1eVoulu; pcall(ac.disableExtraHUDElements, \'startingLights\', f1eVoulu) end', ''].join(nl))
    // depart apres le tour de formation : la seance n'est pas relancee, le compte a rebours vient de notre appli (formation.lua)
    ?.replace(/(local function race_startup_animation\(\)[^]*?\n)([ \t]*)local sim_info = ac\.getSim\(\)/, (m, a, sp) => a + sp + 'local sim_info = { raceSessionType = ac.getSim().raceSessionType, timeToSessionStart = (F1E_FEUX or function(s) return s.timeToSessionStart end)(ac.getSim()) } -- ' + CMRT_VER + ' : depart du tour de formation' + nl
      + sp + 'if F1E_FEUX_NOUS then ac.store(\'gabyStrat.feuxVus\', 1) end')
    // ses sons (feux et depart) sont coupes par defaut : toujours joues pour ce depart-la
    .replace(/\bAudio_SemaphoresOnEnabled\b(?!\s*=[^=])/g, '(Audio_SemaphoresOnEnabled or F1E_FEUX_NOUS)'));
  // 1) fausse penalite d'entree des stands
  r.pit = cmrtFile(acRoot, 'pit/first.lua', (t, nl) => rep(t, /local fake_penalty_active = are_tyres_worn_for_pit_widget\(\)[^\r\n]*/,
    'local fake_penalty_active = false -- ' + CMRT_VER + ' : fausse penalite d\'entree des stands coupee par AC F1 Edition'));
  // 2) annonces vocales -> ingenieur F1 Edition (en francais)
  r.voice = cmrtFile(acRoot, 'common/audio_queue.lua', (t, nl) => rep(t, /(function audio_queue\.enqueue\(name, volume, priority\)\r?\n)/, '$1' + [
    '    -- ' + CMRT_VER + ' : l\'ingenieur AC F1 Edition dit cette annonce en francais (sinon, son anglais habituel)',
    '    if true then -- F1E : voix CMRT (Bono) coupee',
    '        audio_queue._f1e = (audio_queue._f1e or 0) + 1',
    '        audio_queue._f1eLog = audio_queue._f1eLog or {}',
    '        table.insert(audio_queue._f1eLog, audio_queue._f1e .. \':\' .. tostring(name))',
    '        if #audio_queue._f1eLog > 6 then table.remove(audio_queue._f1eLog, 1) end',
    '        ac.store(\'gabyStrat.cmrt\', table.concat(audio_queue._f1eLog, \';\'))',
    '        return',
    '    end', ''].join(nl)));
  // 3) classement : bandeau SAFETY CAR / VSC (Nuzzi) ; le bandeau « TOUR PRIS » a ete retire
  r.leaderboard = cmrtFile(acRoot, 'leaderboard/first.lua', (t, nl) => lbF1Tv(rep(t, /(\r?\n)(    if flag_text == '' then\r?\n        show_banner = false)/, '$1' + [
    '    -- ' + CMRT_VER + ' : safety car / VSC de Nuzzi (ce ne sont pas des drapeaux d\'AC)',
    '    do',
    '        local f1eSc = ac.load and tonumber(ac.load(\'gabyStrat.sc\') or 0) or 0',
    '        if tonumber(ac.load and ac.load(\'gabyStrat.grille\') or 0) == 1 then flag_text = \'\' end -- mise en grille : pas de « drapeau vert »',
    '        if f1eSc > 0 and flagtype ~= ac.FlagType.Finished then',
    '            flag_text = f1eSc == 2 and \'VIRTUAL SAFETY CAR\' or \'SAFETY CAR\'; flag_background = colors.YELLOW; flagtext_color = colors.BLACK',
    '        end',
    '    end', ''].join(nl) + '$2')
    // tour de formation : l'en-tete l'ecrit a la place du numero de tour (demande de gaby)
    ?.replace(/( *)local lap_text = "Lap:"/, '$1local f1eForm = tonumber(ac.load(\'gabyStrat.formation\') or 0) == 1 -- ' + CMRT_VER + nl + '$1local lap_text = f1eForm and "Tour de formation" or "Lap:"')
    .replace(/( *)local race_lap_string = string\.format\("%d \/ %d"[^\r\n]*/, (m, sp) => m + nl + sp + 'if f1eForm then race_lap_string = "" end'), nl));
  // 4) drapeaux : la safety car / VSC de Nuzzi s'affiche en drapeau jaune
  r.flags = cmrtFile(acRoot, 'flags/first.lua', (t, nl) => rep(t, /elseif race_flag == ac\.FlagType\.Caution then/,
    'elseif race_flag == ac.FlagType.Caution or (ac.load and tonumber(ac.load(\'gabyStrat.sc\') or 0) or 0) > 0 then -- ' + CMRT_VER)
    ?.replace(/elseif race_flag == ac\.FlagType\.Start then/, 'elseif race_flag == ac.FlagType.Start and tonumber(ac.load and ac.load(\'gabyStrat.grille\') or 0) ~= 1 then')
    // debut de seance : la bande verte attend le vrai depart quand il y a un tour de formation
    ?.replace(/if session_started and not prev_session_started then/, 'if session_started and not prev_session_started and tonumber(ac.load and ac.load(\'gabyStrat.grille\') or 0) ~= 1 then')
    // le gong du depart suit le meme compte a rebours, et resonne aussi pour ce depart-la
    ?.replace(/local time_to_start = sim\.timeToSessionStart/, 'local time_to_start = (F1E_FEUX or function(s) return s.timeToSessionStart end)(sim)').replace(/if not race_start_sound_played then/, 'if not race_start_sound_played or F1E_FEUX_NOUS then'));
  // drapeau rouge decide par l'appli Strategie IA : ajoute au fichier en place (les retouches faites a la main sont gardees)
  try {
    const ff = path.join(acRoot, 'apps', 'lua', 'CMRT-Complete-HUD', 'flags', 'first.lua');
    if (U.exists(ff)) {
      const tx = P.lire(ff);
      const anchor = 'elseif race_flag == ac.FlagType.Caution or (ac.load and tonumber(ac.load(\'gabyStrat.sc\')';
      if (!tx.includes('gabyStrat.red') && tx.includes(anchor)) {
        const nl2 = tx.includes('\r\n') ? '\r\n' : '\n';
        P.ecrire(ff, tx.replace(anchor, 'elseif (ac.load and tonumber(ac.load(\'gabyStrat.red\') or 0) or 0) > 0 then -- F1E_RED' + nl2 + '        desired_primary = FLAG_RED' + nl2 + '    ' + anchor));
        r.red = 'modifié';
      } else r.red = tx.includes('gabyStrat.red') ? 'ok' : 'introuvable';
    }
  } catch (e) { r.red = 'erreur ' + e.message; }
  r.direction = patchCmrtDirection(acRoot);
  r.heure = patchCmrtHeure(acRoot);
  r.arrivee = patchCmrtArrivee(acRoot);
  r.meilleur = patchCmrtMeilleur(acRoot);
  r.limites = patchCmrtLimites(acRoot);
  r.tableau = patchCmrtTableau(acRoot);
  r.noms = patchCmrtNoms(acRoot);
  // 5) DRS : memes regles que l'appli DRS (tour d'activation de la saison, pas de DRS sous safety car Nuzzi, ni avant 2011)
  r.drs = cmrtFile(acRoot, 'drs/first.lua', (t, nl) => {
    let x = rep(t, /local is_first_lap = is_race_session and player_lapcount < 1/,
      'local f1eDrsLap = ac.load and tonumber(ac.load(\'gabyStrat.drsLap\') or 0) or 0 -- ' + CMRT_VER + nl +
      '    local is_first_lap = is_race_session and (f1eDrsLap >= 900 or player_lapcount < (f1eDrsLap > 0 and f1eDrsLap - 1 or 1))');
    if (!x) return null;
    return rep(x, /local currently_under_sc = sim\.raceFlagType == ac\.FlagType\.Caution/,
      'local currently_under_sc = sim.raceFlagType == ac.FlagType.Caution or (ac.load and tonumber(ac.load(\'gabyStrat.sc\') or 0) or 0) > 0');
  });
  // 6) penalites : celles du launcher (avertissements de limites de piste, puis +10 s)
  r.penalty = cmrtFile(acRoot, 'penalty/first.lua', (t, nl) => {
    const fix = x => x.replace(/\n/g, nl);
    let x = rep(t, /    local penalty_time = RareData\.timePenalty\[my_car\.index\] or 0\r?\n/, () => fix(CMRT_SNIP('pen_main.lua')));
    x = x && rep(x, /function mod\.main\(\)\r?\n/, m => fix(CMRT_SNIP('pen_text.lua')) + m);
    return x && rep(x, /(\r?\n)(    -- Assuming APPNAMES)/, (m, a, b) => a + fix(CMRT_SNIP('pen_place.lua')) + b);
  });
  // 6a) Penalites + Radio dans la liste des fenetres connues du HUD : sinon le verrou (clic droit) et le placement auto ne marchent pas
  r.common = cmrtFile(acRoot, 'common/settings.lua', (t, nl) => rep(t, /(    APPNAMES\.draggy,\r?\n)/, () => '    APPNAMES.penalty, -- ' + CMRT_VER + ' (Dragy, absent pendant une partie, faisait croire a CMRT qu\'une fenetre manquait)' + nl +  '    APPNAMES.f1menu,' + nl));
  // 6b) mode placement : quand la fenetre « CMRT Settings » est ouverte, les widgets caches (penalites, radio) s'affichent pour etre deplaces
  r.settings = cmrtFile(acRoot, 'settings/first.lua', (t, nl) => rep(t, /(\r?\nfunction mod\.main\(\)\r?\n)/, (m, a) => a + '    F1E_SETTINGS_SEEN = Time -- ' + CMRT_VER + ' : mode placement des widgets AC F1 Edition' + nl + '    ac.store(\'gabyStrat.placement\', Time) -- lu par l\'appli Strategie IA (place.lua)' + nl));
  // 8) radio de l'ingenieur dans le HUD CMRT (fenetre « CMRT Radio », style CMRT)
  r.radio = cmrtRadio(acRoot);
  return r;
}

// Bandeau du classement : texte de la direction de course (« DRAPEAU JAUNE · SECTEUR 3 · VIRAGE 10 », « VIRTUAL SAFETY CAR · 150 KM/H »).
// Ajoute dans le fichier en place, comme le drapeau rouge : les retouches faites a la main sont gardees.
function patchCmrtDirection(acRoot) {
  const file = path.join(acRoot, 'apps', 'lua', 'CMRT-Complete-HUD', 'leaderboard', 'first.lua');
  try {
    if (!U.exists(file)) return 'absent';
    const tx = P.lire(file);
    if (tx.includes('F1E_DC')) return 'ok';
    const nl = tx.includes('\r\n') ? '\r\n' : '\n';
    const re = /( *)flag_text = f1eSc == 2 and 'VIRTUAL SAFETY CAR' or 'SAFETY CAR'; (flag_background = colors\.YELLOW; flagtext_color = colors\.BLACK)\r?\n/;
    if (!re.test(tx)) return 'introuvable';
    const out = tx.replace(re, (m, sp, col) => [
      sp + "local dc = ac.load('gabyStrat.dcText') -- F1E_DC : texte de la direction de course",
      sp + "flag_text = f1eSc == 2 and (type(dc) == 'string' and dc ~= '' and dc or 'VIRTUAL SAFETY CAR') or 'SAFETY CAR'; " + col,
      sp.slice(4) + "elseif ac.load and type(ac.load('gabyStrat.dcText')) == 'string' and ac.load('gabyStrat.dcText') ~= '' and flagtype ~= ac.FlagType.Finished and flagtype ~= ac.FlagType.FasterCar then",
      sp + "flag_text = ac.load('gabyStrat.dcText'); " + col, ''].join(nl));
    P.ecrire(file, out);
    return 'modifié';
  } catch (e) { return 'erreur ' + e.message; }
}

// En-tete du classement CMRT : le texte de la direction de course (« DRAPEAU JAUNE · SECTEUR 3 · VIRAGE 10 ») partage sa ligne avec
// l'heure du jeu. Trop long, il est abrege (« JAUNE · S3 · V10 »), puis reduit : il ne passe plus jamais par-dessus l'heure.
// Le grand bandeau sous le classement garde le texte entier.
function patchCmrtHeure(acRoot) {
  const file = path.join(acRoot, 'apps', 'lua', 'CMRT-Complete-HUD', 'leaderboard', 'first.lua');
  try {
    if (!U.exists(file)) return 'absent';
    const tx = P.lire(file);
    if (tx.includes('F1E_HEURE')) return 'ok';
    const nl = tx.includes('\r\n') ? '\r\n' : '\n';
    const re = /^([ \t]*)ui\.dwriteDrawText\(real_flag_text, flag_textsize, flag_text_pos, flagtext_color\)[ \t]*\r?$/m;
    if (!re.test(tx)) return 'introuvable';
    const out = tx.replace(re, (m, sp) => [
      'do -- F1E_HEURE : le texte du drapeau laisse la place a l\'heure du jeu, sur la meme ligne',
      '    local txt, size = real_flag_text, flag_textsize',
      '    local room = info_width - 20 * LeaderboardScale - ui.measureDWriteText(\'00:00\', flag_textsize).x',
      '    if ui.measureDWriteText(txt, size).x > room then',
      '        txt = txt:gsub(\'DRAPEAU JAUNE\', \'JAUNE\'):gsub(\'SECTEUR \', \'S\'):gsub(\'VIRAGE \', \'V\'):gsub(\'VIRTUAL SAFETY CAR\', \'VSC\'):gsub(\'FULL COURSE YELLOW\', \'FCY\')',
      '        if ui.measureDWriteText(txt, size).x * 0.7 > room then txt = txt:match(\'^(.- · S%d) · \') or txt end',
      '        size = size * math.min(1, room / math.max(1, ui.measureDWriteText(txt, size).x))',
      '    end',
      '    ui.dwriteDrawText(txt, size, flag_text_pos + vec2(0, (flag_textsize - size) * 0.6), flagtext_color)',
      'end'].map(l => sp + l).join(nl) + (nl === '\r\n' ? '\r' : ''));
    P.ecrire(file, out);
    return 'modifié';
  } catch (e) { return 'erreur ' + e.message; }
}

// Tour de cooldown : le classement du HUD reste celui de l'arrivee (ordre fige par l'enregistreur, gabyStrat.fin « voiture:place;... »),
// et le widget des limites de piste n'annonce plus de tour invalide.
function cmrtEnPlace(acRoot, rel, transforme, marque = 'F1E_FIN_COURSE') {
  const file = path.join(acRoot, 'apps', 'lua', 'CMRT-Complete-HUD', ...rel.split('/'));
  try {
    if (!U.exists(file)) return 'absent';
    const tx = P.lire(file);
    if (tx.includes(marque)) return 'ok';
    const nl = tx.includes('\r\n') ? '\r\n' : '\n', out = transforme(tx.replace(/\r\n/g, '\n'));
    if (!out) return 'introuvable';
    P.ecrire(file, out.replace(/\n/g, nl));
    return 'modifié';
  } catch (e) { return 'erreur ' + e.message; }
}
function patchCmrtArrivee(acRoot) {
  return cmrtEnPlace(acRoot, 'common/players.lua', t => {
    const tri = /return a\.car\.racePosition < b\.car\.racePosition/g, place = /return leaderboard_info\.car\.racePosition/, tete = 'local function sort_table(to_sort)\n';
    if ((t.match(tri) || []).length !== 2 || !place.test(t) || !t.includes(tete)) return null;
    return t.replace(tri, 'return f1ePlace(a.car) < f1ePlace(b.car)').replace(place, 'return f1ePlace(leaderboard_info.car)').replace(tete, () => [
      '-- F1E_FIN_COURSE : des qu\'une voiture a passe l\'arrivee, l\'ordre est celui de la course (AC F1 Edition)',
      'local f1eFin, f1ePlaces = \'\', {}',
      'local function f1ePlace(car)',
      '    local f = ac.load and ac.load(\'gabyStrat.fin\')',
      '    if type(f) ~= \'string\' then f = \'\' end',
      '    if f ~= f1eFin then',
      '        f1eFin, f1ePlaces = f, {}',
      '        for a, b in f:gmatch(\'(%d+):(%d+)\') do f1ePlaces[tonumber(a)] = tonumber(b) end',
      '    end',
      '    return f1ePlaces[car.index] or car.racePosition',
      'end', '', tete].join('\n'));
  });
}
// Tour de formation : le classement du HUD passe par tour.lua, et un temps retire (0) ne devient plus « meilleur tour »
function patchCmrtMeilleur(acRoot) {
  return cmrtEnPlace(acRoot, 'common/players.lua', t => {
    // l'ordre du jeu (session.leaderboard) donne les voitures telles quelles : memes cases, voitures vues par tour.lua
    const jeu = 'leaderboard_to_return = simple_sort(session.leaderboard)', tete = 'local function sort_table(to_sort)\n';
    const lu = /t\.car = c\n( *)t\.bestLapTimeMs = c\.bestLapTimeMs\n/, record = /if car_data\.isLastLapValid then(\n *local old_best = )/;
    if (!lu.test(t) || !record.test(t)) return null;
    if (t.includes(jeu) && t.includes(tete)) t = t.replace(jeu, 'leaderboard_to_return = f1eTour(simple_sort(session.leaderboard))').replace(tete, () => [
      'local function f1eTour(list)',
      '    if type(list) ~= \'table\' or tostring(ac.load(\'gabyStrat.tour\') or \'0\'):sub(1, 1) ~= \'1\' then return list end',
      '    local out = {}',
      '    for k, e in pairs(list) do',
      '        local c = e.car and ac.getCar(e.car.index)',
      '        out[k] = c and setmetatable({ car = c, bestLapTimeMs = c.bestLapTimeMs }, { __index = e }) or e',
      '    end',
      '    return setmetatable(out, getmetatable(list)) -- longueur comptee a partir de 0, comme simple_sort',
      'end', '', tete].join('\n'));
    return t.replace(lu, 't.car = ac.getCar(c.index) or c -- F1E_TOUR_CHRONO\n$1t.bestLapTimeMs = t.car.bestLapTimeMs\n')
      .replace(record, 'if car_data.isLastLapValid and car_data.previousLapTimeMs > 0 then$1');
  }, 'F1E_TOUR_CHRONO');
}
function patchCmrtLimites(acRoot) {
  return cmrtEnPlace(acRoot, 'limits/first.lua', t => {
    const re = /\n( *)-- Layout: shift main element down when info bar is visible\n/;
    return re.test(t) ? t.replace(re, (m, sp) => '\n' + sp + 'if is_race and my_car.isRaceFinished then show_info_bar = false end -- F1E_FIN_COURSE' + m) : null;
  });
}

// Tour de cooldown : le classement laisse sa place au panneau de fin de course (tableau.lua), qui se pose au meme endroit.
function patchCmrtTableau(acRoot) {
  return cmrtEnPlace(acRoot, 'leaderboard/first.lua', t => {
    const tete = 'function module.main()\n';
    return t.includes(tete) ? t.replace(tete, () => tete + [
      '    do -- F1E_TABLEAU : panneau du tour de cooldown d\'AC F1 Edition',
      '        local p = ui.windowPos()',
      '        local at = math.floor(p.x) .. \'|\' .. math.floor(p.y + 22)',
      '        if at ~= F1E_lbAt then F1E_lbAt = at; ac.store(\'gabyStrat.lb\', at) end',
      '        if tonumber(ac.load(\'gabyStrat.tableau\') or 0) == 1 then return end',
      '    end', ''].join('\n')) : null;
  }, 'F1E_TABLEAU');
}

// Noms trop longs dans le classement et les secteurs (equipages d'endurance surtout : trois noms a la suite) : premier pilote, prenom
// reduit a l'initiale, puis coupe. Les noms courts ne changent pas.
const CMRT_NOMS = [
  '-- F1E_NOMS : nom raccourci (AC F1 Edition)',
  'local f1eNoms = {}',
  'local function f1eNom(nom)',
  '    nom = nom or \'\'',
  '    local court = f1eNoms[nom]',
  '    if court then return court end',
  '    local function lettres(s) return select(2, s:gsub(\'[^\\128-\\191]\', \'\')) end',
  '    local MAX = 16',
  '    court = nom:match(\'^%s*([^,;/]-)%s*[,;/]\') or nom',
  '    if court == \'\' then court = nom end',
  '    if lettres(court) > MAX then',
  '        local ini, reste = court:match(\'^([%z\\1-\\127\\194-\\244][\\128-\\191]*)%S*%s+(.+)$\')',
  '        if ini then court = ini .. \'. \' .. reste end',
  '    end',
  '    if lettres(court) > MAX then',
  '        local n, t = 0, {}',
  '        for c in court:gmatch(\'[%z\\1-\\127\\194-\\244][\\128-\\191]*\') do',
  '            n = n + 1',
  '            if n >= MAX then break end',
  '            t[n] = c',
  '        end',
  '        court = table.concat(t):gsub(\'%s+$\', \'\') .. \'…\'',
  '    end',
  '    f1eNoms[nom] = court',
  '    return court',
  'end', ''].join('\n');
function patchCmrtNoms(acRoot) {
  // classement : le prenom entier et rien de coupe, le nom trop long glisse dans sa case (lbF1Tv)
  const poser = (tete, lignes, noms = CMRT_NOMS) => t => {
    if (!t.includes(tete) || lignes.some(l => !l.test(t))) return null;
    return lignes.reduce((x, l) => x.replace(new RegExp(l.source, 'g'), '$1f1eNom($2)'), t).replace(tete, () => noms + tete);
  };
  return {
    classement: cmrtEnPlace(acRoot, 'leaderboard/first.lua', poser('local module = {}\n', [
      /(playername = )(ac\.get(?:Driver|Car)Name\(leaderboard\[i\]\.car\.index\))/, /(line_text = )(ac\.get(?:Driver|Car)Name\(data_to_draw\.car_index\))/], CMRT_NOMS.replace('MAX = 16', 'MAX = 99')), 'F1E_NOMS'),
    secteurs: cmrtEnPlace(acRoot, 'sectors/first.lua', poser('local sectors = {}\n', [/(name_of_person_with_best_lap = )(ac\.getDriverName\(car_index\))/]), 'F1E_NOMS'),
  };
}

// Classement CMRT facon F1 TV (pneus + arrets, couleur d'ecurie, coequipier surligne, tag +10 s)
function lbF1Tv(t, nl) {
  if (!t) return null;
  const fix = x => x.replace(/\n/g, nl);
  const steps = [
    [/(\r?\n)(function module\.main\(\)\r?\n)/, () => '$1' + fix(CMRT_SNIP('lb_helpers.lua')) + '$2    pcall(f1eUpdate, ac.getSim())' + nl],
    [/(\r?\n)(    if Leaderboard_ShowTyres then\r?\n        max_leftside_width)/, () => '$1    if F1E_TYRES then longest_compound_shortname = normal_fontsize * 2.2 end -- ' + CMRT_VER + nl + '    if Leaderboard_ShowTyres or F1E_TYRES then' + nl + '        max_leftside_width'],
    [/(\r?\n)            if Leaderboard_ShowTyres then(\r?\n                local tire_shortname = nil)/, () => '$1' + fix(CMRT_SNIP('lb_tyre.lua')).replace(/\r?\n$/, '') + '$2'],
    [/(\r?\n)(            local mouse_in_line = settings\.is_inside\()/, () => '$1' + fix(CMRT_SNIP('lb_team.lua')) + '$2'],
    // une case pour le nom (il glisse s'il est trop long), puis une colonne pour les penalites
    [/(\r?\n *)(local textsize_L = ui\.measureDWriteText\('L', normal_fontsize\)\r?\n)/, () => '$1$2    f1ePenalites(normal_fontsize)' + nl],
    [/(\r?\n *)(local max_leftside_width = rect_size\.x [^\r\n]*)max_space_for_drivernames \+/, () => '$1max_space_for_drivernames = longest_playername_width > 0 and math.min(longest_playername_width, 118 * LeaderboardScale) or 118 * LeaderboardScale -- ' + CMRT_VER + '$1$2max_space_for_drivernames + F1E.penW +'],
    [/(\r?\n *if scroll_timer == nil) or Leaderboard_ScrollLongNames == false then/, () => '$1 then'],
    [/(ui\.endGradientShade\([^\r\n]*\r?\n                end\r?\n)(            end\r?\n            ui\.popDWriteFont\(\))/, () => '$1' + fix(CMRT_SNIP('lb_pen.lua')) + '$2'],
  ];
  for (const [re, mk] of steps) {
    if (!re.test(t)) return null;
    const by = mk();
    t = t.replace(re, (...m) => by.replace(/\$(\d)/g, (_, k) => m[+k]));
  }
  return t;
}

// Fenetre « CMRT Radio » : module ajoute au HUD + declaration dans le script principal et les 3 manifestes
// Fenetres ajoutees au HUD CMRT par AC F1 Edition : « CMRT Radio » (ingenieur) et « CMRT Menu F1 » (menu au volant)
const F1E_WINDOWS = [
  { key: 'f1menu', name: 'CMRT Menu F1', dir: 'f1menu', snip: 'menu_first.lua', v: 'f1e_menu', fn: 'f1eMenu', size: '340, 400', what: 'menu au volant AC F1 Edition' },
];
function cmrtRadio(acRoot) {
  const base = path.join(acRoot, 'apps', 'lua', 'CMRT-Complete-HUD');
  if (!U.exists(base)) return 'absent';
  const res = {};
  for (const W of F1E_WINDOWS) {
    fs.mkdirSync(path.join(base, W.dir), { recursive: true });
    const mod = path.join(base, W.dir, 'first.lua');
    const want = CMRT_SNIP(W.snip).replace(/\n/g, '\r\n');
    if (!U.exists(mod) || fs.readFileSync(mod, 'utf8') !== want) { fs.writeFileSync(mod, want, 'utf8'); res[W.key] = 'écrit'; } else res[W.key] = 'ok';
  }
  res.main = cmrtFile(acRoot, 'CMRT-Complete-HUD.lua', (t, nl) => {
    // tour de formation : le meme retrait que dans notre appli (tour.lua), pose avant les modules du HUD ; sans lui, le HUD compte un tour de trop
    const tour = path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'tour.lua');
    if (U.exists(tour)) {
      const code = fs.readFileSync(tour, 'utf8').replace(/\r?\n/g, nl);
      t = rep2(t, /(\nTime *= *0[^\r\n]*\r?\n)/, (m, a) => a + 'pcall(function() -- ' + CMRT_VER + ' : tour de formation' + nl + code + 'end)' + nl
        + 'function F1E_FEUX(sim) local v = tonumber(ac.load(\'gabyStrat.feux\') or \'\'); F1E_FEUX_NOUS = v ~= nil; return v or sim.timeToSessionStart end' + nl);
      if (!t) return null;
    }
    for (const W of F1E_WINDOWS) {
      t = rep2(t, /(    penalty     = "CMRT Penalty",\r?\n)/, '$1' + '    ' + W.key + '      = "' + W.name + '", -- ' + CMRT_VER + nl);
      if (!t) return null;
      t = rep2(t, /(local penalty = require\('penalty\.first'\)[^\r\n]*\r?\n)/, '$1' + 'local ' + W.v + " = require('" + W.dir + ".first') -- " + CMRT_VER + ' : ' + W.what + nl);
      if (!t) return null;
      t = rep2(t, /(function penaltyHide\(dt\)[^\r\n]*\r?\n)/, '$1' + [
        'function ' + W.fn + 'Main(dt) runGC("ign") call_protected_function(' + W.v + '.main) runGC("2 main ' + W.key + '") end',
        'function ' + W.fn + 'Show(dt) call_protected_function(' + W.v + '.on_open) end',
        'function ' + W.fn + 'Hide(dt) call_protected_function(' + W.v + '.on_close) end', ''].join(nl));
      if (!t) return null;
    }
    return t;
  });
  // les fenetres sont ajoutees juste apres « CMRT Penalty » (meme style de fenetre), dans les 3 versions du manifeste
  const addWins = (t, nl) => {
    const m = t.match(/\[WINDOW_\.\.\.\]\r?\nNAME = CMRT Penalty\r?\n(?:[A-Z_]+ = [^\r\n]*\r?\n)+/);
    if (!m) return null;
    let extra = '';
    for (const W of F1E_WINDOWS) {
      if (t.includes('NAME = ' + W.name + '\n') || t.includes('NAME = ' + W.name + '\r\n')) continue;
      extra += nl + '; ' + CMRT_VER + ' : ' + W.what + nl + m[0].replace('CMRT Penalty', W.name).replace('penaltyMain', W.fn + 'Main').replace('penaltyShow', W.fn + 'Show').replace('penaltyHide', W.fn + 'Hide').replace(/SIZE = [^\r\n]*/, 'SIZE = ' + W.size).replace(', FIXED_SIZE', '');
    }
    return extra ? t.replace(m[0], () => m[0] + extra) : t;
  };
  res.windows = CMRT_INI.map(f => {
    const file = path.join(base, f);
    if (!U.exists(file)) return 'absent';
    P.iniRestaurer(file);
    const cur = fs.readFileSync(file, 'utf8');
    const nl = cur.includes('\r\n') ? '\r\n' : '\n', w = addWins(dragyDeRetour(file, cur), nl), out = w && dragyALaFin(w, nl);
    if (!out) return 'introuvable';
    if (out === cur) return 'ok';
    fs.writeFileSync(file, out, 'utf8');
    return 'modifié';
  });
  return res;
}
function rep2(txt, re, by) { return re.test(txt) ? txt.replace(re, by) : null; }


// ---- Manifestes regles seulement pendant une partie du launcher (remis comme avant a la fermeture du jeu)
const CMRT_INI = ['manifest.ini', 'auto_resize.ini', 'manual_resize.ini'];
const DRAGY = /\[WINDOW_\.\.\.\]\r?\nNAME = CMRT Dragy\r?\n(?:[A-Z_]+ = [^\r\n]*\r?\n)+/;
// les anciennes versions retiraient Dragy pour de bon : on le remet depuis la sauvegarde
function dragyDeRetour(file, txt) {
  const trace = /; F1E_CMRT_V\d+ : CMRT Dragy retire[^\r\n]*\r?\n/, bak = file + '.bak_f1e';
  const m = trace.test(txt) && U.exists(bak) && fs.readFileSync(bak, 'utf8').match(DRAGY);
  return m ? txt.replace(trace, () => m[0]) : txt;
}
// Le jeu retient place et verrou par NUMERO de fenetre : Dragy, retire pendant une partie, decalait Pit Strategy, Penalites et Menu F1
// (chacune prenait la place et le verrou de la suivante). En dernier, son absence ne decale plus rien.
function dragyALaFin(txt, nl) {
  const m = txt.match(DRAGY);
  if (!m || !txt.slice(m.index + m[0].length).includes('[WINDOW_...]')) return txt;
  return (txt.slice(0, m.index) + txt.slice(m.index + m[0].length).replace(/^(\r?\n)+/, '')).replace(/(\r?\n)*$/, nl + nl) + m[0];
}
// Apps Nuzzi : leur petit menu d'options avant la session (fenetres « settings ») est retire : tout est regle par le launcher.
const NUZZI_MENUS = ['Nuzzis_Pit_App', 'Nuzzis_Rolling_Start_App', 'Nuzzis_Mechanical_Failure_App', 'Nuzzis_FIA_App'];
const sansMenu = t => t.replace(/(\r?\n)\[WINDOW_\.\.\.\]\r?\nID\s*=\s*(settings_setup|settings)\r?\n(?:(?!\[)[^\r\n]*(?:\r?\n|$))*/g, '$1');
function menuNuzziDeRetour(file) { // idem : les anciennes versions le retiraient pour de bon
  const bak = file + '.bak_f1e_menu';
  if (!U.exists(file) || !U.exists(bak)) return;
  const orig = fs.readFileSync(bak, 'utf8');
  if (fs.readFileSync(file, 'utf8') === sansMenu(orig)) fs.writeFileSync(file, orig, 'utf8');
  fs.unlinkSync(bak);
}
const nuzziInis = acRoot => NUZZI_MENUS.map(a => path.join(acRoot, 'apps', 'lua', a, 'manifest.ini'));
const cmrtInis = acRoot => CMRT_INI.map(f => path.join(acRoot, 'apps', 'lua', 'CMRT-Complete-HUD', f));
const essai = (quoi, f) => { try { return f(); } catch (e) { console.error(quoi, e.message); return 'erreur ' + e.message; } };

// Fichiers Lua corriges par le launcher : version corrigee dans une partie AC Paddock, version d'origine partout ailleurs
const PARTAGES = ['Nuzzis_FIA_App/Nuzzis_FIA_App.lua', 'Nuzzis_FIA_DRS_App/Nuzzis_FIA_DRS_App.lua', 'Nuzzis_AI_Battery_Control_App/Nuzzis_AI_Battery_Control_App.lua']
  .concat(['CMRT-Complete-HUD.lua', 'pit/first.lua', 'common/audio_queue.lua', 'common/settings.lua', 'leaderboard/first.lua', 'flags/first.lua', 'drs/first.lua', 'penalty/first.lua', 'settings/first.lua', 'common/players.lua', 'limits/first.lua', 'fullscreen/first.lua'].map(f => 'CMRT-Complete-HUD/' + f));
function separerApps(acRoot) {
  const res = {};
  for (const rel of PARTAGES) {
    const file = path.join(acRoot, 'apps', 'lua', ...rel.split('/'));
    // la fenetre « CMRT Menu F1 » reste declaree dans le HUD : vide hors du launcher
    const o = rel.endsWith('/CMRT-Complete-HUD.lua') ? { origine: F1E_WINDOWS.map(W => ['Main', 'Show', 'Hide'].map(x => 'function ' + W.fn + x + '() end').join(' ')) } : null;
    res[rel] = essai(rel, () => P.separer(file, o));
  }
  return res;
}

// Debut d'une partie du launcher ; o : { track, car, online }
let suivi = null;
function debutPartie(acRoot, o) {
  separerApps(acRoot);
  if (!essai('Partie', () => P.ouvrir(acRoot, o))) return;
  for (const f of nuzziInis(acRoot)) essai('Menu Nuzzi', () => { menuNuzziDeRetour(f); P.iniPartie(f, sansMenu); });
  for (const f of cmrtInis(acRoot)) essai('Fenetres CMRT', () => P.iniPartie(f, t => t.replace(DRAGY, '')));
  suivre(acRoot);
}
// le jeu ferme = partie finie : une course lancee ensuite depuis Content Manager ne doit plus rien trouver du launcher
function suivre(acRoot) {
  if (suivi) clearInterval(suivi);
  const Game = require('./game');
  let vu = 0;
  suivi = setInterval(() => {
    if (Game.isAcRunning()) vu++;
    else if (vu >= 4) finPartie(acRoot); // 4 releves de suite : pas la fin de la course d'avant
    else vu = 0;
  }, 5000);
  suivi.unref();
}
function finPartie(acRoot) {
  if (suivi) { clearInterval(suivi); suivi = null; }
  clearLauncherState(acRoot);
  for (const f of nuzziInis(acRoot).concat(cmrtInis(acRoot))) essai('Manifeste', () => P.iniRestaurer(f));
  essai('Circuits', () => rendreCircuits(acRoot));
}
// Au demarrage du launcher : range une partie finie sans lui, et separe les fichiers corriges par une ancienne version.
// Jeu encore ouvert : on ne touche a rien, on attend seulement qu'il se ferme.
function demarrage(acRoot) {
  if (require('./game').isAcRunning()) return suivre(acRoot);
  finPartie(acRoot);
  for (const f of nuzziInis(acRoot)) essai('Menu Nuzzi', () => menuNuzziDeRetour(f));
  for (const f of cmrtInis(acRoot)) essai('Fenetres CMRT', () => {
    if (!U.exists(f)) return;
    const t = fs.readFileSync(f, 'utf8'), x = dragyDeRetour(f, t);
    if (x !== t) fs.writeFileSync(f, x, 'utf8');
  });
  return separerApps(acRoot);
}

// Correctif DRS (app Nuzzi) : en course, le DRS restait ouvert depuis les qualifs jusqu'au tour d'activation, et le sprint
// etait traite comme une seance libre (DRS partout). On le coupe explicitement tant que la regle ne l'autorise pas.
function patchDrsApp(acRoot) {
  const file = path.join(acRoot, 'apps', 'lua', 'Nuzzis_FIA_DRS_App', 'Nuzzis_FIA_DRS_App.lua');
  if (!U.exists(file)) return { ok: false, reason: 'absent' };
  let txt = P.lire(file);
  if (txt.includes('F1E_FIX')) { const r = drsFix2(file, txt); const r3 = drsFix3(file); return { ok: r.ok && r3.ok, changed: !!(r.changed || r3.changed), reason: r.reason || r3.reason }; }
  const crlf = txt.includes('\r\n');
  let t = txt.replace(/\r\n/g, '\n');
  const cond = 'ac.getSessionName(ac.getSim().currentSessionIndex) == "Quick Race" or ac.getSessionName(ac.getSim().currentSessionIndex) == "Race"';
  const n0 = t.split(cond).length - 1;
  if (n0 < 1) return { ok: false, reason: 'structure inconnue' };
  t = t.split(cond).join('IsRaceSession()');
  const elseOld = '    else\n      WriteExternalCommsFile("FIA_DRS=DISABLED")\n    end\n\n\n  else -- All other session types';
  if (!t.includes(elseOld)) return { ok: false, reason: 'structure inconnue (else)' };
  t = t.replace(elseOld, '    else\n      WriteExternalCommsFile("FIA_DRS=DISABLED")\n      DisableAllDrs() -- F1E_FIX : DRS ferme tant que la regle ne l\'autorise pas\n    end\n\n\n  else -- All other session types');
  // sous safety car / VSC : DRS ferme
  t = t.replace('    if minNumRaceLapsCompleted == true and CheckTrackIsDry() == true then', '    if minNumRaceLapsCompleted == true and CheckTrackIsDry() == true and not F1ESafetyActive() then');
  t += '\n\n-- F1E_FIX\nfunction IsRaceSession()\n  local ok, s = pcall(ac.getSession, ac.getSim().currentSessionIndex)\n  if ok and s ~= nil and s.type == ac.SessionType.Race then return true end\n  local n = ac.getSessionName(ac.getSim().currentSessionIndex)\n  return n == "Quick Race" or n == "Race" or n == "Sprint"\nend\n\nfunction F1ESafetyActive()\n  local f = io.open(ac.getFolder(ac.FolderID.ACAppsLua) .. "/Nuzzis_FIA_App/ExternalCommunications.txt", "r")\n  if f == nil then return false end\n  local x = f:read("*a") or ""\n  f:close()\n  return x:find("SC ACTIVE", 1, true) ~= nil or x:find("SC ENDING", 1, true) ~= nil or x:find("VSC", 1, true) ~= nil\nend\n';
  const bak = file + '.bak_f1e';
  if (!U.exists(bak)) fs.writeFileSync(bak, txt, 'utf8');
  P.ecrire(file, crlf ? t.replace(/\n/g, '\r\n') : t);
  const r2 = drsFix2(file, P.lire(file));
  const r3 = drsFix3(file);
  return { ok: r2.ok && r3.ok, changed: true, reason: r2.reason || r3.reason };
}
// DRS (3e passe) : ferme aussi quand la VSC vient de la direction de course du launcher (sprint, endurance, course perso)
function drsFix3(file) {
  const txt = P.lire(file);
  if (txt.includes('F1E_FIX3')) return { ok: true, changed: false };
  const head = 'function F1ESafetyActive()';
  if (!txt.includes(head)) return { ok: false, reason: 'structure inconnue (safety)' };
  const nl = txt.includes('\r\n') ? '\r\n' : '\n';
  P.ecrire(file, txt.replace(head, () => head + nl + '  if ac.load and (tonumber(ac.load("gabyStrat.dcVsc") or 0) or 0) > 0 then return true end -- F1E_FIX3'));
  return { ok: true, changed: true };
}

// DRS (2e passe) : verification au point de detection a chaque instant (et non une fois par seconde : DRS en retard),
// voitures aux stands ignorees (DRS sans personne devant), retardataires compris (1 s calculee sur la piste, plus 40 m)
function drsFix2(file, txt) {
  if (txt.includes('F1E_FIX2')) return { ok: true, changed: false };
  const crlf = txt.includes('\r\n');
  let t = txt.replace(/\r\n/g, '\n');
  const re = /if logicTimer > 1 then/;
  if (!re.test(t)) return { ok: false, reason: 'structure inconnue (minuteur)' };
  t = t.replace(re, 'if logicTimer > 0.1 then -- F1E_FIX2 : 10 fois par seconde');
  t += `

-- F1E_FIX2 : ecart en secondes de la voiture a (derriere) sur la voiture b (devant) ; nil si b n'est pas juste devant en piste
function F1EGapBehind(a, b)
  local ca, cb = ac.getCar(a), ac.getCar(b)
  if ca == nil or cb == nil then return nil end
  if cb.isInPitlane or cb.isInPit then return nil end
  if ca.lapCount == cb.lapCount then
    local ok, g = pcall(ac.getGapBetweenCars, a, b)
    if ok and g ~= nil and g > 0 then return g end
  end
  local d = cb.splinePosition - ca.splinePosition
  if d < 0 then d = d + 1 end
  if d <= 0 or d > 0.05 then return nil end
  local len = ac.getSim().trackLengthM
  if len == nil or len < 1000 then len = 5000 end
  local v = math.max(ca.speedKmh, 80) / 3.6
  return d * len / v
end

function CheckIndividualDriversAreInRangeOfAnotherDriver()
  for driverA = 0, ac.getSim().carsCount - 1, 1 do
    local inRange = false
    for driverB = 0, ac.getSim().carsCount - 1, 1 do
      if driverB ~= driverA then
        local g = F1EGapBehind(driverA, driverB)
        if g ~= nil and g < 1 then inRange = true break end
      end
    end
    driversInRangeOfOtherCar[driverA] = inRange
  end
end
`;
  P.ecrire(file, crlf ? t.replace(/\n/g, '\r\n') : t);
  return { ok: true, changed: true };
}

// Correctif safety car (app Nuzzi FIA) : la sortie etait relancee a chaque image (duree tiree au hasard 1 a 2 tours en plus),
// et toutes les voitures roulaient a la meme vitesse (pas de regroupement). Maintenant : 1 tour de plus que celui de la sortie,
// et chaque voiture ralentit progressivement en approchant de la safety car (rampe selon la distance derriere elle).
// Drapeau rouge (appli Strategie IA) : la direction de course de Nuzzi sort la voiture de securite (ou la VSC)
function patchFiaRed(acRoot) {
  const file = path.join(acRoot, 'apps', 'lua', 'Nuzzis_FIA_App', 'Nuzzis_FIA_App.lua');
  if (!U.exists(file)) return { ok: false, reason: 'absent' };
  const txt = P.lire(file);
  if (txt.includes('F1E_RED')) return { ok: true, changed: false };
  const nl = txt.includes('\r\n') ? '\r\n' : '\n';
  const head = 'function ManageTriggeringVscAndSafetyCars(dt)';
  if (!txt.includes(head)) return { ok: false, reason: 'structure inconnue' };
  const add = [head,
    '  -- F1E_RED : drapeau rouge demande par l\'appli Strategie IA -> voiture de securite, sinon VSC',
    '  if ac.load and tonumber(ac.load("gabyStrat.redReq") or 0) == 1 then',
    '    ac.store("gabyStrat.redReq", 0)',
    '    if vscActive == false and safetyCarState == "Inactive" and ac.getSim().isSessionStarted == true then',
    '      if safetyCarEnabled == true and ac.getCar(safetyCarDriverNum) and ac.getCar(safetyCarDriverNum).isInPitlane == true and ac.getCar(safetyCarDriverNum).speedKmh <= 1 then',
    '        safetyCarState = "Active"',
    '      elseif virtualSafetyCarEnabled == true then',
    '        vscActive = true',
    '      end',
    '    end',
    '  end'].join(nl);
  P.ecrire(file, txt.replace(head, add));
  return { ok: true, changed: true };
}

// Direction de course (Gaby_Strategie_IA/direction.lua) : c'est elle qui decide des VSC. Sans ce correctif, Nuzzi en sort une des
// qu'une voiture passe 7,5 s sous 16 km/h, et met la voiture a la retraite. Il ne fait plus qu'appliquer la VSC demandee (vitesse, drapeau,
// pilote bride). Hors d'une partie AC Paddock (gabyStrat.dc absent ou 0), l'appli garde son fonctionnement d'origine.
function patchFiaDirection(acRoot) {
  const file = path.join(acRoot, 'apps', 'lua', 'Nuzzis_FIA_App', 'Nuzzis_FIA_App.lua');
  if (!U.exists(file)) return { ok: false, reason: 'absent' };
  const txt = P.lire(file);
  if (txt.includes('F1E_DC')) return { ok: true, changed: false };
  const nl = txt.includes('\r\n') ? '\r\n' : '\n';
  const head = 'function ManageTriggeringVscAndSafetyCars(dt)';
  const needs = ['local VscSpeedLimit', 'local minVscDuration', 'local vscActiveTimer', 'local vscActive', 'local additionalTime', 'local vscDuration', 'function SetGreenFlagConditions()', 'function PollMechanicalFailureAppForAnyRetirement('];
  if (!txt.includes(head) || needs.some(x => !txt.includes(x))) return { ok: false, reason: 'structure inconnue (direction)' };
  const add = [head,
    '  -- F1E_DC : partie AC Paddock -> la direction de course (Gaby_Strategie_IA) decide, cette appli execute',
    '  if ac.load and tonumber(ac.load("gabyStrat.dc") or 0) == 1 then',
    '    ac.store("gabyStrat.dcAck", ((tonumber(ac.load("gabyStrat.dcAck") or 0) or 0) + 1) % 1000000)',
    '    local want = tonumber(ac.load("gabyStrat.dcVsc") or 0) or 0',
    '    if ac.getSim().isSessionStarted == true then PollMechanicalFailureAppForAnyRetirement(dt) end -- panne : abandon, sans VSC automatique',
    '    if want > 0 then',
    '      local lim = tonumber(ac.load("gabyStrat.dcLimit") or 0) or 0',
    '      if lim > 0 then VscSpeedLimit = lim end',
    '      vscActive = true',
    '      -- duree tenue par la direction de course : loin de la fin (1) ou dans les dernieres secondes (2)',
    '      additionalTime = want == 2 and 5 or 1000',
    '      vscDuration = minVscDuration + additionalTime',
    '      vscActiveTimer = want == 2 and minVscDuration or 1',
    '    elseif vscActive == true then',
    '      SetGreenFlagConditions()',
    '    end',
    '    if vscActive == false and safetyCarState == "Inactive" then WriteExternalCommunications("No Incidents") end',
    '    return',
    '  end'].join(nl);
  const bak = file + '.bak_f1e';
  if (!U.exists(bak)) fs.writeFileSync(bak, txt, 'utf8');
  P.ecrire(file, txt.replace(head, () => add));
  return { ok: true, changed: true };
}

function patchFiaApp(acRoot) {
  const file = path.join(acRoot, 'apps', 'lua', 'Nuzzis_FIA_App', 'Nuzzis_FIA_App.lua');
  if (!U.exists(file)) return { ok: false, reason: 'absent' };
  const txt = P.lire(file);
  if (txt.includes('F1E_SC')) return { ok: true, changed: false };
  const crlf = txt.includes('\r\n');
  let t = txt.replace(/\r\n/g, '\n');
  const relOld = '    local chanceValue = math.random(100)\n    if chanceValue >= 70 then\n      safetyCarPitLap = ac.getSim().leaderLapCount + 2\n    else\n      safetyCarPitLap = ac.getSim().leaderLapCount + 1\n    end\n';
  if (!t.includes(relOld)) return { ok: false, reason: 'structure inconnue (sortie)' };
  t = t.replace(relOld, '    if safetyCarPitLap == nil then -- F1E_SC : une seule fois, pas a chaque image\n      safetyCarPitLap = ac.getSim().leaderLapCount + 1\n    end\n');
  const spOld = '          local speedLimit = 1000\n          if IsCloseBehindSafetyCar(i) == true then\n            speedLimit = (safetyCarSpeedLimit - 10)\n          else\n            speedLimit = (safetyCarSpeedLimit * 1.5)\n          end\n';
  if (!t.includes(spOld)) return { ok: false, reason: 'structure inconnue (vitesse)' };
  t = t.replace(spOld, '          local speedLimit = F1EPackSpeedLimit(i)\n');
  t += `

-- F1E_SC : vitesse max d'une voiture derriere la safety car, selon la distance qui l'en separe
function F1EPackSpeedLimit(carI)
  local base = safetyCarSpeedLimit
  local sc = ac.getCar(safetyCarDriverNum)
  local car = ac.getCar(carI)
  if sc == nil or car == nil or sc.isInPitlane == true then return base * 1.5 end
  local L = ac.getSim().trackLengthM or 5000
  local d = ((sc.splinePosition - car.splinePosition) % 1) * L -- metres derriere la safety car
  if d > L - 600 then return base - 15 end -- juste devant elle : on attend qu'elle revienne
  if d < 40 then return base - 15 end
  if d >= 300 then return base * 1.8 end
  local t = (d - 40) / 260
  return (base - 15) + t * (base * 1.8 - (base - 15))
end
`;
  const bak = file + '.bak_f1e_sc';
  if (!U.exists(bak)) fs.writeFileSync(bak, txt, 'utf8');
  P.ecrire(file, crlf ? t.replace(/\n/g, '\r\n') : t);
  return { ok: true, changed: true };
}

// Reglages de l'appli Strategie IA (anti-glisse) : lus par l'appli au debut de chaque session
// Niveau d'appui aerodynamique typique d'un circuit (pour les reglages automatiques des essais libres)
const DOWNFORCE = {
  low: ['monza', 'spa', 'baku', 'jeddah', 'lasvegas', 'montreal', 'sochi', 'austria', 'hockenheim', 'indianapolis', 'valencia', 'miami'],
  high: ['monaco', 'singapore', 'hungaroring', 'mexico', 'zandvoort', 'barcelona', 'imola', 'suzuka', 'losail', 'mugello', 'sepang', 'magnycours', 'cota'],
};
function downforceOf(circuitId) {
  const c = String(circuitId || '').replace(/^(europe|germany)_/, '');
  if (DOWNFORCE.low.some(x => c.startsWith(x))) return 'low';
  if (DOWNFORCE.high.some(x => c.startsWith(x))) return 'high';
  return 'med';
}
const classLetters = list => { const ids = [...new Set(list || [])]; return (list || []).map(c => String.fromCharCode(65 + ids.indexOf(c))).join(''); };
function writeAiConfig(acRoot, o) {
  const dir = path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA');
  if (!U.exists(dir)) return false;
  const cl = x => String(x || '').replace(/[;=\r\n]/g, ' ').trim();
  const txt = ['; Ecrit par AC F1 Edition avant chaque course', 'PLAYER=' + String(o.player || '').replace(/[;=\r\n]/g, ' ').trim(), 'ASSIST=' + Math.max(0, Math.min(2, o.assist | 0)), 'STABILITY=' + (o.stability === false ? 0 : 1),
    'CALM_AGGRESSION=' + (o.calmAggression != null ? o.calmAggression : 0.25), 'FUEL_RACE=' + (o.fuelRace > 0 ? o.fuelRace : 0), 'PENALTIES=' + (o.penalties ? 1 : 0), 'MATE=' + (o.mate != null && o.mate >= 0 ? o.mate : -1), 'MPGHOST=' + (o.mpGhost > 0 ? o.mpGhost : -1), 'PUFAIL=' + (o.puFail ? o.puFail.frac : -1), 'PUKIND=' + (o.puFail ? o.puFail.kind : ''), 'BASEMULT=' + (o.baseMult > 0 ? o.baseMult : 1), 'RACEMULT=' + (o.raceMult > 0 ? o.raceMult : 1), 'RADIO=' + (o.radio != null ? o.radio : 2), 'LAPS=' + (o.laps > 0 ? o.laps : 0), 'VOICE=' + (o.voice === false ? 0 : 1), 'ENG_AI=' + (o.engAi === 'off' ? 0 : o.engAi === 'local' ? 2 : 1), 'ENG_PORT=' + (o.enginePort || 8726), 'VOICE_VOL=' + (o.voiceVol != null ? o.voiceVol : 80), 'STATUS=' + (o.status || 0), 'DRSLAP=' + (o.drsLap != null ? o.drsLap : 0), 'WEAR=' + (o.wear > 0 ? o.wear : 1), 'VSC=' + (o.vsc ? 1 : 0), 'DC_ONLY=' + (o.dcOnly ? 1 : 0), 'SETUP=' + (o.setup === false ? 0 : 1), 'DOWNFORCE=' + (o.downforce || 'med'), 'PARCFERME=' + (o.parcFerme ? 1 : 0), 'SPRINT=' + (o.sprint ? 1 : 0), 'TYRERULE=' + (o.tyreRule === false ? 0 : 1), 'GPLAPS=' + (o.gpLaps > 0 ? o.gpLaps : 0), 'REDFLAG=' + (o.redFlag ? 1 : 0), 'TRACKKEY=' + String(o.trackKey || '').replace(/[^\w.-]/g, '_'),
    // partie lancee : l'appli verifie que la session en jeu est bien celle-ci (circuit, voiture, heure) avant d'appliquer quoi que ce soit
    // ingenieur : ravitaillement autorise, nombre de places qui marquent, classe de chaque voiture (une lettre par voiture)
    // endurance : depart lance et changement de pilote (depart.lua, relais.lua)
    'ROLLING=' + (o.endu && o.endu.rolling ? 1 : 0), 'RELAY=' + ((o.endu || {}).relay || 0), 'COPILOT=' + ((o.endu || {}).copilot || ''),
    'COPILOT_NAT=' + ((o.endu || {}).copilotNat || ''), 'PLAYER_NAT=' + ((o.endu || {}).playerNat || ''),
    // qualifications en trois phases : duree de chacune (minutes), vide = une seule seance
    'QSTAGES=' + (o.quali || []).join(','),
    // pneus secs autorises a ce Grand Prix (F1), du plus dur au plus tendre ; vide = tous
    'GOMMES=' + (o.gommes || []).join(','),
    'REFUEL=' + (o.refuel ? 1 : 0), 'PTS=' + (o.pts > 0 ? o.pts : 10), 'CLS=' + classLetters(o.classes),
    // trace des tours : coequipier (pour comparer, sans aucune consigne en course) ; contre-la-montre : l'appli note les tours et rien d'autre
    'TMATE=' + (o.teammate > 0 ? o.teammate : -1), 'TRACE_ONLY=' + (o.traceOnly ? 1 : 0),
    // imprevus de course (vivant.js) : probleme a gerer, niveau des mecaniciens, tour de formation
    'PEPIN=' + (o.pepin ? o.pepin.kind : ''), 'PEPIN_AT=' + (o.pepin ? o.pepin.at : 0), 'PEPIN_FATAL=' + (o.pepin && o.pepin.fatal ? 1 : 0),
    'STANDS=' + (o.stands != null ? Math.round(o.stands) : -1), 'FORMATION=' + (o.formation ? 1 : 0), 'JUMP=' + (o.jumpStart != null ? +o.jumpStart : 2), // JUMP : depart anticipe, 0 = pas de penalite, sinon drive-through
    // pilotage des IA (ia.js, combat.lua) ; rancune : voitures qui en veulent au joueur
    ...(o.traceOnly ? [] : require('./ia').ini(o.rancune)),
    'CUTSCENE=' + (o.cutscene ? 1 : 0), 'FINAL=' + (o.final ? 1 : 0), 'MUSIQUE=' + (o.final && o.musiqueFin && o.musiqueVol ? o.musiqueFin : ''), 'MUSIQUE_VOL=' + (o.musiqueVol || 0), // cinematique de fin (arrivee.lua), bouton pour finir, classement final puis retour au launcher (terminer.lua, final.lua)
    'GARAGE=' + (o.garage === false ? 0 : 1), // menu d'avant la piste, assis dans la voiture (garage.lua) ; 0 = menu d'Assetto Corsa
    'PRESENTATION=' + (o.presentation ? 1 : 0), // essais ou qualifs avant la course : la presentation se joue entre les deux (garage.lua, grilleenjeu.js)
    'RETOURS=' + ([-1, 1, 3, 5].includes(+o.retours) ? +o.retours : 0), // retours en arriere par course (retour.lua) : -1 = sans limite, 0 = aucun
    'DEGATS=' + ([1, 2, 3].includes(+o.degats) ? +o.degats : 0), // crevaisons et roues arrachees (degats.lua) : 1 leger, 2 realiste, 3 severe, 0 = coupe
    'FORMES=' + require('./touches').formesIni(), // dessin de chaque bouton du volant (symboles.lua)
    'MODE=' + cl(o.mode || 'quick'), 'CAREER=' + (o.career ? 1 : 0), 'CAT=' + cl(o.cat || ''), 'TRACK=' + cl(o.track), 'CAR=' + cl(o.car), 'STAMP=' + Math.floor(Date.now() / 1000), 'ONLINE=0', ''].join('\r\n');
  fs.writeFileSync(path.join(dir, 'f1e_ia.ini'), txt, 'utf8');
  // grille (couleurs du classement CMRT) et plan meteo de la partie d'avant : ceux de celle-ci, s'il y en a, sont ecrits apres
  for (const f of ['f1e_race.json', 'f1e_grid.ini', 'f1e_meteo.ini']) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* absent */ } }
  debutPartie(acRoot, o);
  return true;
}

// Objectifs affiches en jeu (fenetre « Objectifs ») : O=type|texte|parametre|detail
// Controleur meteo « f1e_meteo » (pluie qui arrive / piste qui seche) : copie dans extension\weather-controllers
function ensureWeatherController(acRoot, srcDir) {
  try {
    const dst = path.join(acRoot, 'extension', 'weather-controllers', 'f1e_meteo');
    if (!fs.existsSync(path.join(acRoot, 'extension'))) return false;
    fs.mkdirSync(dst, { recursive: true });
    for (const f of ['manifest.ini', 'controller.lua']) {
      const src = fs.readFileSync(path.join(srcDir, f));
      const cur = fs.existsSync(path.join(dst, f)) ? fs.readFileSync(path.join(dst, f)) : null;
      if (!cur || !cur.equals(src)) fs.writeFileSync(path.join(dst, f), src);
    }
    return true;
  } catch (e) { console.error('Controleur meteo', e.message); return false; }
}
// Plan meteo lu par le controleur et par l'appli Strategie IA (ACTIVE=0 : meteo fixe)
function writeWeatherPlan(acRoot, plan, key) {
  const lines = ['; Ecrit par AC F1 Edition : meteo de la course (AT = fraction de course)', '[PLAN]'];
  if (!plan) lines.push('ACTIVE=0');
  else {
    lines.push('ACTIVE=1', 'KEY=' + String(key || '').replace(/[^\w.-]/g, '_'), 'BASE=' + plan.base, 'LAPS=' + plan.laps, 'PHASES=' + plan.phases.length);
    plan.phases.forEach((ph, k) => lines.push('', '[PHASE_' + k + ']', 'AT=' + ph.at, 'TYPE=' + ph.type, 'WET=' + ph.wet));
  }
  fs.writeFileSync(path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'f1e_meteo.ini'), lines.join('\r\n') + '\r\n');
}

// Session qui ne vient pas d'une partie du launcher (multijoueur en ligne, contre-la-montre) : plus aucun reglage de carriere
// ne doit trainer pour les applis en jeu (objectifs, panne decidee, parc ferme, coequipier...)
// o : partie du launcher quand meme (contre-la-montre, multi) : le HUD et les applis gardent leur version corrigee
function clearLauncherState(acRoot, o) {
  const dir = path.join(acRoot || '', 'apps', 'lua', 'Gaby_Strategie_IA');
  for (const f of ['f1e_ia.ini', 'f1e_objectifs.ini', 'f1e_partie.ini', 'f1e_grid.ini']) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* absent */ } }
  if (o) debutPartie(acRoot, o);
}

function writeObjectives(acRoot, title, list) {
  const dir = path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA');
  if (!U.exists(dir)) return false;
  const clean = x => String(x == null ? '' : x).replace(/[|\r\n]/g, ' ');
  const lines = ['TITLE=' + clean(title)].concat(list.map(o => 'O=' + [o.kind, o.text, o.a, o.b].map(clean).join('|')));
  fs.writeFileSync(path.join(dir, 'f1e_objectifs.ini'), lines.join('\r\n'), 'utf8');
  return true;
}

// Grille de la course pour les widgets en jeu (classement F1, coequipier) : couleur et ecurie de chaque voiture
function writeGrid(acRoot, entries, year) {
  const dir = path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA');
  if (!U.exists(dir)) return false;
  const lines = ['; Ecrit par AC F1 Edition : couleur et ecurie de chaque voiture (index = CAR_n)'];
  if (year) lines.push('YEAR=' + (+year)); // annee de la saison : couleurs des pneus de l'epoque dans le classement CMRT
  entries.forEach((e, i) => {
    const abbr = String(e.name || '').split(' ').pop().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
    lines.push('C' + i + '=' + String(e.color || '#888888').replace(/[^#0-9a-fA-F]/g, '') + '|' + abbr + '|' + String(e.teamName || '').replace(/[|\r\n]/g, ' ') + '|' + (e.teamId || '') + '|' + (e.isPlayer ? 1 : 0));
  });
  fs.writeFileSync(path.join(dir, 'f1e_grid.ini'), lines.join('\r\n'), 'utf8');
  return true;
}

let _speech, _speechRun = false;
// reconnaissance vocale francaise installee ? PowerShell met plusieurs secondes a repondre sur un disque lent :
// on demande en arriere-plan (le premier diagnostic dit « inconnu », le suivant a la vraie reponse)
function speechCheck() {
  if (process.platform !== 'win32') return null;
  if (_speech !== undefined) return _speech;
  if (!_speechRun) {
    _speechRun = true;
    try {
      require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "Add-Type -AssemblyName System.Speech; ([System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.Name -like 'fr*' }).Count"],
        { encoding: 'utf8', timeout: 20000, windowsHide: true }, (e, out) => { _speech = e ? null : (parseInt(String(out).trim(), 10) > 0); });
    } catch (e) { _speech = null; }
  }
  return null;
}
function diagnose(acRoot, docsAc) {
  const has = p => U.exists(path.join(acRoot, p));
  const items = [
    { id: 'csp', label: 'Custom Shader Patch', ok: has('extension') && has('dwrite.dll'), tip: 'Indispensable (pluie, nuit, apps Lua).' },
    { id: 'pure', label: 'Pure (météo / lumière)', ok: has('extension/weather/pure') || has('extension/weather-controllers/pureCtrl'), tip: 'Météo réaliste et courses de nuit.' },
    { id: 'strat', label: 'Appli en jeu d\'AC Paddock', ok: has('apps/lua/Gaby_Strategie_IA'), tip: 'Les IA choisissent leurs pneus et leurs arrêts, et restent stables.' },
    { id: 'nuzzi_fia', label: 'Nuzzi FIA (SC / VSC / drapeaux bleus)', ok: has('apps/lua/Nuzzis_FIA_App'), tip: 'Voiture de sécurité, VSC, drapeaux.' },
    { id: 'nuzzi_drs', label: 'Nuzzi DRS / aéro active', ok: has('apps/lua/Nuzzis_FIA_DRS_App'), tip: 'DRS à partir du bon tour, désactivé sous SC.' },
    { id: 'nuzzi_pit', label: 'Nuzzi Pit (arrêts IA)', ok: has('apps/lua/Nuzzis_Pit_App'), tip: 'Arrêts aux stands des IA.' },
    { id: 'nuzzi_quali', label: 'Nuzzi Quali', ok: has('apps/lua/Nuzzis_Quali_App'), tip: 'Tours lancés des IA en qualif.' },
    { id: 'hud', label: 'HUD F1 (CMRT)', ok: has('apps/lua/CMRT-Complete-HUD'), tip: 'Affichage façon TV F1.' },
    has('apps/python/ac_sf1000') && { id: 'sf1000', label: 'Volant SF1000 (télémétrie)', ok: has('apps/python/ac_sf1000'), tip: 'Écran du volant Thrustmaster.' },
  ].filter(Boolean);
  // voix de l'ingenieur et micro (reconnaissance vocale Windows en francais)
  let vver = 0;
  try { const m = fs.readFileSync(path.join(acRoot, 'apps/lua/Gaby_Strategie_IA/voice/index.ini'), 'utf8').match(/^VERSION=(\d+)/m); vver = m ? +m[1] : 0; } catch (e) { /* */ }
  items.push({ id: 'voice', label: 'Voix de l\'ingénieur', ok: vver > 0,
    tip: 'Enregistrée toute seule sur ton PC, launcher ouvert et jeu fermé (quelques minutes la première fois).' });
  const sp = speechCheck();
  items.push({ id: 'mic', label: 'Micro de l\'ingénieur (reconnaissance vocale)', ok: has('apps/lua/Gaby_Strategie_IA/mic.ps1') && sp !== false, warn: sp == null,
    tip: sp === false ? 'Aucune reconnaissance vocale Windows en français : Paramètres Windows > Heure et langue > Voix > ajouter le français (reconnaissance vocale).' : 'Fenêtre « Ingenieur radio (voix) » dans le jeu.' });
  const raceOut = path.join(docsAc, 'out', 'race_out.json');
  return { items, docsOk: U.exists(path.join(docsAc, 'cfg')), raceOut: U.exists(raceOut) };
}

// Autorise les apps Lua (Nuzzi Pit, Strategie IA) a piloter la physique sur ce circuit :
// meme modification que le bouton « Enable Track Physics » de Nuzzi, faite automatiquement avant la course.
function surfacesFile(acRoot, track, layout) {
  const base = path.join(acRoot, 'content', 'tracks', track);
  const cands = layout ? [path.join(base, layout, 'data', 'surfaces.ini'), path.join(base, 'data', 'surfaces.ini')] : [path.join(base, 'data', 'surfaces.ini')];
  return cands.find(f => U.exists(f)) || null;
}
function trackPhysicsState(acRoot, track, layout) {
  const f = surfacesFile(acRoot, track, layout);
  if (!f) return { ok: false, reason: U.exists(path.join(acRoot, 'content', 'tracks', track, layout || '', 'data.acd')) || U.exists(path.join(acRoot, 'content', 'tracks', track, 'data.acd')) ? 'données du circuit chiffrées (data.acd)' : 'surfaces.ini introuvable' };
  return etatPhysique(f, fs.readFileSync(f, 'utf8'));
}
const BAK = '.bak_f1e';
function etatPhysique(f, txt) {
  const allow = /^\s*\[_SCRIPTING_PHYSICS\][^\[]*^\s*ALLOW_APPS\s*=\s*1/im.test(txt);
  const ext = /^\s*\[SURFACE_0\][^\[]*^\s*WAV_PITCH\s*=\s*extended-0/im.test(txt);
  return { ok: true, file: f, txt, enabled: allow && ext, allow, ext };
}
function ensureTrackPhysics(acRoot, track, layout) {
  const st = trackPhysicsState(acRoot, track, layout);
  if (!st.ok) return st;
  if (st.enabled) return { ok: true, changed: false };
  const bak = st.file + BAK;
  // l'original de ce jour, octet pour octet : un circuit mis a jour depuis la derniere fois a un nouvel original
  fs.copyFileSync(st.file, bak);
  fs.writeFileSync(st.file, avecPhysique(st), 'utf8');
  return { ok: true, changed: true, file: st.file };
}
function avecPhysique(st) {
  const nl = /\r\n/.test(st.txt) ? '\r\n' : '\n';
  let txt = st.txt;
  if (!st.ext) {
    const m = txt.match(/^(\s*\[SURFACE_0\][^\[]*)/im);
    if (m) {
      const sec = m[1];
      const nsec = /^\s*WAV_PITCH\s*=.*$/im.test(sec) ? sec.replace(/^(\s*WAV_PITCH\s*=).*$/im, '$1extended-0') : sec.replace(/(\[SURFACE_0\][^\r\n]*\r?\n)/i, '$1WAV_PITCH=extended-0' + nl);
      txt = txt.replace(sec, nsec);
    }
  }
  if (!st.allow) {
    if (/^\s*\[_SCRIPTING_PHYSICS\]/im.test(txt)) txt = txt.replace(/^(\s*\[_SCRIPTING_PHYSICS\][^\r\n]*\r?\n)/im, '$1ALLOW_APPS=1' + nl);
    else txt = txt.replace(/\s*$/, '') + nl + nl + '[_SCRIPTING_PHYSICS]' + nl + 'ALLOW_APPS=1' + nl;
  }
  return txt;
}
// Partie finie : le circuit d'origine revient. Un serveur en ligne compare ce fichier et refuse une version modifiee.
// Un fichier change depuis par autre chose que le launcher n'est jamais touche.
function rendreCircuits(acRoot) {
  const base = path.join(acRoot, 'content', 'tracks'), dossiers = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(x => !x.isFile()).map(x => path.join(d, x.name)); } catch (e) { return []; } };
  let n = 0;
  for (const t of dossiers(base)) for (const d of [t].concat(dossiers(t))) {
    const f = path.join(d, 'data', 'surfaces.ini'), bak = f + BAK;
    if (!U.exists(bak) || !U.exists(f)) continue;
    essai('Circuit ' + path.basename(t), () => {
      const o = etatPhysique(f, fs.readFileSync(bak, 'utf8'));
      if (o.enabled || avecPhysique(o) !== fs.readFileSync(f, 'utf8')) return;
      fs.copyFileSync(bak, f); fs.rmSync(bak); n++;
    });
  }
  return n;
}

// Aides et realisme (degats, usure, essence…) : fichier cfg\assists.ini lu par le jeu au lancement
const ASSIST_KEYS = ['DAMAGE', 'VISUALDAMAGE', 'TYRE_WEAR', 'FUEL_RATE', 'TYRE_BLANKETS', 'SLIPSTREAM', 'ABS', 'TRACTION_CONTROL', 'STABILITY_CONTROL', 'AUTO_CLUTCH', 'AUTO_SHIFTER', 'AUTO_BLIP', 'AUTO_BRAKE', 'IDEAL_LINE'];
function readAssists(docsAc) {
  const ini = U.readIni(path.join(docsAc, 'cfg', 'assists.ini')) || {};
  const a = ini.ASSISTS || {};
  const out = {};
  for (const k of ASSIST_KEYS) if (a[k] != null && a[k] !== '') out[k] = +a[k];
  return out;
}
function writeAssists(docsAc, values) {
  if (!values) return { ok: false, reason: 'aucun réglage' };
  const f = path.join(docsAc, 'cfg', 'assists.ini');
  const txt = U.exists(f) ? fs.readFileSync(f, 'utf8') : '[ASSISTS]\r\n';
  const nl = /\r\n/.test(txt) ? '\r\n' : '\n';
  let out = txt;
  if (!/^\s*\[ASSISTS\]/im.test(out)) out = '[ASSISTS]' + nl + out;
  for (const k of ASSIST_KEYS) {
    if (values[k] == null || isNaN(+values[k])) continue;
    const v = String(Math.round(+values[k]));
    const re = new RegExp('^(\\s*' + k + '\\s*=).*$', 'im');
    if (re.test(out)) out = out.replace(re, '$1' + v);
    else out = out.replace(/^(\s*\[ASSISTS\][^\r\n]*\r?\n)/im, '$1' + k + '=' + v + nl);
  }
  if (out === txt) return { ok: true, changed: false };
  const bak = f + '.bak_f1e';
  if (U.exists(f) && !U.exists(bak)) fs.writeFileSync(bak, txt, 'utf8');
  fs.writeFileSync(f, out, 'utf8');
  return { ok: true, changed: true };
}

// Content Manager reecrit cfg\assists.ini avec SES propres aides juste avant de lancer le jeu : nos reglages
// (degats, usure, essence, ABS…) etaient donc ecrases. On les remet des que CM a fini, pendant tout le chargement.
let ENFORCE = null;
function enforceAssists(docsAc, values, ms) {
  if (!values) return;
  if (ENFORCE) { clearInterval(ENFORCE.t); ENFORCE = null; }
  const end = Date.now() + (ms || 180000);
  const t = setInterval(() => {
    try {
      if (Date.now() > end) { clearInterval(t); if (ENFORCE && ENFORCE.t === t) ENFORCE = null; return; }
      const cur = readAssists(docsAc);
      for (const k of ASSIST_KEYS) {
        if (values[k] != null && !isNaN(+values[k]) && cur[k] !== Math.round(+values[k])) { writeAssists(docsAc, values); break; }
      }
    } catch (e) { /* ignore */ }
  }, 100);
  if (t.unref) t.unref();
  ENFORCE = { t };
}

module.exports = { rendreCircuits, clearLauncherState, ensureWeatherController, writeWeatherPlan, writeObjectives, downforceOf, debutPartie, finPartie, demarrage, writeGrid, patchCmrt, enforceAssists, readAssists, writeAssists, ASSIST_KEYS, applyF1Rules, writeAiConfig, diagnose, patchVar, ensureTrackPhysics, trackPhysicsState };
