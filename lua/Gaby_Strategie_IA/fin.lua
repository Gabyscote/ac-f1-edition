-- Fin de course : quand Assetto Corsa ouvre son menu de resultats, nos scenes le remplacent (terminer.lua, final.lua, tableau.lua).
-- M.own : la fin est a nous. Le menu du jeu revient si une scene se bloque, ou avec Echap.
-- Gabriel Roger & Claude, 2026
local M = { own = false, t = 0, still = 0 }
local C = { frozen = 1.5, max = 150, view = 2 } -- s immobile avant de considerer que tu ne roules plus ; s immobile au plus avant de rendre le menu
M.config = C
local cfg, seen, last = nil, 0, nil
local cam, camT = nil, { t = 0 } -- ta vue, et depuis combien de temps elle n'a pas change

function M.configure(c)
  cfg = c and tonumber(c.FINAL or 0) == 1 and c or nil
  M.own, M.t, M.still, seen, last = false, 0, 0, 0, nil
end
-- derniere seance du week-end : sinon le jeu doit passer a la suivante
function M.last(sim) return (sim.currentSessionIndex or 0) >= (sim.sessionsCount or 1) - 1 end
function M.results(sim) return sim.isLookingAtSessionResults == true end
-- un menu du jeu est ouvert et ce n'est pas a nous de le remplacer
function M.menu(sim) return not M.own and (sim.isInMainMenu or sim.isLookingAtSessionResults) or false end
-- le jeu a fini la course et ta voiture ne roule plus : on enchaine
function M.over() return M.own and M.still >= C.frozen end
-- une scene attend ton choix ou se deroule : le delai avant de rendre le menu ne court pas
function M.hold() M.still = math.min(M.still, C.frozen) end
function M.release(why)
  if M.own then ac.log('[F1E fin] menu du jeu rendu : ' .. why) end
  M.own, cfg = false, nil
end

-- le jeu passe a une camera qui tourne quand il ouvre ses resultats : tu roules encore, on remet ta vue (un changement plus tard est le tien)
local function view(dt, sim)
  if tonumber(ac.load('gabyStrat.scene')) == 1 then return end
  local now = sim.cameraMode
  if not M.own then
    if now == camT.mode then camT.t = camT.t + dt else camT.mode, camT.t = now, 0 end
    if camT.t > 0.5 then cam = now end
  elseif M.t < C.view and cam and now ~= cam then ac.setCurrentCamera(cam) end
end

function M.update(dt, sim)
  local ses = ac.getSession(sim.currentSessionIndex)
  if not cfg or sim.isVRMode or not ses or ses.type ~= ac.SessionType.Race or not M.last(sim) then M.own = false return end
  pcall(view, dt, sim)
  if not M.results(sim) then
    if M.own and M.t > 0 then M.own, M.t, M.still, seen = false, 0, 0, 0 end -- course recommencee
    if sim.isSessionStarted and not sim.isPaused then seen = seen + dt end
    return
  end
  if not M.own then
    if seen < 5 then return end
    M.own, M.t, M.still, last = true, 0, 0, nil
    ac.log('[F1E fin] resultats du jeu remplaces')
  end
  M.t = M.t + dt
  local p = ac.getCar(0).position
  M.still = last and (p - last):length() < 0.5 * dt and M.still + dt or 0
  last = vec3(p.x, p.y, p.z)
  if ac.isKeyDown(27) and M.t > 0.5 then return M.release('Echap') end
  if M.still > C.max then M.release('trop long') end
end
return M
