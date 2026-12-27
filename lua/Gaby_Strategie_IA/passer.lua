-- « Maintiens un bouton pour passer » : volant, manette (A), Espace ou Entree. Commun a la scene d'arrivee et au resume TV.
-- Il faut garder l'appui (hold, en s) : une palette de vitesse ne suffit pas, et un bouton deja enfonce au debut (levier en H) ne compte pas.
-- Gabriel Roger & Claude, 2026
return function(hold)
  local stuck, first, held = {}, true, 0
  local function pressed()
    local yes = ac.isKeyDown(32) or ac.isKeyDown(13)
    for g = 0, 7 do yes = yes or ac.isGamepadButtonPressed(g, ac.GamepadButton.A) end
    for j = 0, ac.getJoystickCount() - 1 do
      for b = 0, ac.getJoystickButtonsCount(j) - 1 do
        local id = j * 1000 + b
        if not ac.isJoystickButtonPressed(j, b) then stuck[id] = nil
        elseif first then stuck[id] = true
        elseif not stuck[id] then yes = true end
      end
    end
    return yes
  end
  return function(dt)
    local ok, p = pcall(pressed)
    first = false
    held = ok and p and held + dt or 0
    return held >= hold
  end
end
