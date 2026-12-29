-- « Maintiens un bouton pour passer » : volant, manette (A), Espace ou Entree. Commun a la fin de course et au resume TV.
-- Il faut garder l'appui (hold, en s) : une palette de vitesse ne suffit pas, et un bouton deja enfonce au debut (levier en H) ne compte pas.
-- Rend une fonction (dt, skip) : skip = une palette est tenue, son bouton ne compte pas. Elle repond : appui termine ?, part de l'appui (0 a 1).
-- Gabriel Roger & Claude, 2026
return function(hold)
  local stuck, first, held, keys = {}, true, 0, false
  local function pressed(skip)
    local yes = ac.isKeyDown(32) or ac.isKeyDown(13)
    for g = 0, 7 do yes = yes or ac.isGamepadButtonPressed(g, ac.GamepadButton.A) end
    if first then keys = yes elseif not yes then keys = false end
    yes = yes and not keys
    for j = 0, ac.getJoystickCount() - 1 do
      for b = 0, ac.getJoystickButtonsCount(j) - 1 do
        local id = j * 1000 + b
        if not ac.isJoystickButtonPressed(j, b) then stuck[id] = nil
        elseif first or skip then stuck[id] = true
        elseif not stuck[id] then yes = true end
      end
    end
    return yes
  end
  return function(dt, skip)
    local ok, p = pcall(pressed, skip)
    first = false
    held = ok and p and held + dt or 0
    return held >= hold, math.min(1, held / hold)
  end
end
