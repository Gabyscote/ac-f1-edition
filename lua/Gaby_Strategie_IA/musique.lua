-- Musique de fin de course du joueur (MUSIQUE et MUSIQUE_VOL de f1e_ia.ini, fichier garde sur son PC) : de la cinematique au retour au launcher.
-- Gabriel Roger & Claude, 2026
local M = {}
local C = { fade = 1.5 } -- s : fondu d'entree et de sortie
local file, vol, player, level, want = nil, 0, nil, 0, false

function M.configure(c)
  M.stop()
  file = c and type(c.MUSIQUE) == 'string' and c.MUSIQUE ~= '' and c.MUSIQUE or nil
  vol = math.max(0, math.min(1, (c and tonumber(c.MUSIQUE_VOL) or 0) / 100))
end
function M.stop()
  if player then pcall(function() player:pause() end) end
  player, level, want = nil, 0, false
end
-- on : une scene de fin est a l'ecran
function M.update(dt, on)
  if not file or vol == 0 then return end
  if on and not player then
    local ok, p = pcall(function()
      local x = ui.MediaPlayer()
      x:setSource(file):setAutoPlay(true):setLooping(true)
      x:setVolume(0)
      return x
    end)
    if not ok then ac.log('[F1E musique] ' .. tostring(p)) file = nil return end
    player = p
    ac.log('[F1E musique] fin de course')
  end
  if not player then return end
  level = math.max(0, math.min(1, level + (on and dt or -dt) / C.fade))
  pcall(function() player:setVolume(level * vol) end)
  if not on and level == 0 then M.stop() end
end
return M
